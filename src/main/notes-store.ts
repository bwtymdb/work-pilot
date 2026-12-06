import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import type { NoteItem, NoteShare } from '../shared/types.ts'

const { shell } = createRequire(import.meta.url)('electron') as typeof import('electron')

const defaultFontColor = '#000000'
const legacyFontColor = '#e8eef2'
type NoteMeta = Omit<NoteItem, 'content' | 'assetBase'> & { fontColorVersion?: 1 }

export class NotesStore {
  constructor(private readonly root: string, private readonly trash: (path: string) => Promise<void> = path => shell.trashItem(path)) {}

  private taskDir(taskKey: string) {
    return join(this.root, createHash('sha256').update(taskKey).digest('hex').slice(0, 20))
  }

  private noteDir(taskKey: string, id: string) {
    if (!/^[\w-]+$/.test(id)) throw new Error('笔记 ID 无效')
    return join(this.taskDir(taskKey), id)
  }

  private metaPath(taskKey: string, id: string) { return join(this.noteDir(taskKey, id), 'meta.json') }
  private contentPath(taskKey: string, id: string, format: NoteItem['format']) { return join(this.noteDir(taskKey, id), format === 'markdown' ? 'note.md' : 'note.txt') }

  private writeAtomic(path: string, content: string) {
    mkdirSync(dirname(path), { recursive: true })
    const temp = `${path}.${process.pid}.tmp`
    writeFileSync(temp, content, 'utf8')
    renameSync(temp, path)
  }

  private read(taskKey: string, id: string): NoteItem {
    const { fontColorVersion, ...meta } = JSON.parse(readFileSync(this.metaPath(taskKey, id), 'utf8')) as NoteMeta
    const file = this.contentPath(taskKey, id, meta.format)
    const fontColor = !fontColorVersion && meta.fontColor?.toLowerCase() === legacyFontColor ? defaultFontColor : meta.fontColor
    return {
      ...meta,
      fontColor: fontColor || defaultFontColor,
      content: existsSync(file) ? readFileSync(file, 'utf8') : '',
      assetBase: pathToFileURL(`${this.noteDir(taskKey, id)}/`).href
    }
  }

  private save(taskKey: string, note: NoteItem) {
    const { content, assetBase, ...meta } = note
    this.writeAtomic(this.metaPath(taskKey, note.id), JSON.stringify({ ...meta, fontColorVersion: 1 }, null, 2))
    this.writeAtomic(this.contentPath(taskKey, note.id, note.format), content)
    return this.read(taskKey, note.id)
  }

  list(taskKey: string) {
    const directory = this.taskDir(taskKey)
    if (!existsSync(directory)) return []
    return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
      if (!entry.isDirectory() || !existsSync(this.metaPath(taskKey, entry.name))) return []
      try { return [this.read(taskKey, entry.name)] } catch { return [] }
    }).sort((a, b) => a.createdAt - b.createdAt)
  }

  create(taskKey: string, title = '未命名笔记') {
    const id = randomUUID()
    const now = Date.now()
    return this.save(taskKey, {
      id, title: title.trim() || '未命名笔记', format: 'markdown', content: `# ${title.trim() || '未命名笔记'}\n\n`,
      fontSize: 15, fontColor: defaultFontColor, createdAt: now, updatedAt: now
    })
  }

  saveContent(taskKey: string, note: NoteItem) {
    if (!note.title.trim()) throw new Error('笔记标题不能为空')
    return this.save(taskKey, { ...note, title: note.title.trim(), updatedAt: Date.now() })
  }

  rename(taskKey: string, id: string, title: string) {
    if (!title.trim() || title.length > 100) throw new Error('标题不能为空且不能超过 100 字')
    const note = this.read(taskKey, id)
    let content = note.content
    if (note.format === 'markdown') {
      const lines = content.split(/\r?\n/)
      if (/^#\s+/.test(lines[0])) lines[0] = `# ${title.trim()}`
      else lines.unshift(`# ${title.trim()}`, '')
      content = lines.join('\n')
    }
    return this.save(taskKey, { ...note, title: title.trim(), content, updatedAt: Date.now() })
  }

  async delete(taskKey: string, id: string) {
    await this.trash(this.noteDir(taskKey, id))
    const statePath = join(this.taskDir(taskKey), 'task.json')
    if (existsSync(statePath)) {
      const state = JSON.parse(readFileSync(statePath, 'utf8'))
      if (state.activeId === id) this.writeAtomic(statePath, JSON.stringify({ taskKey, activeId: null }))
    }
  }

  activate(taskKey: string, id: string) {
    this.writeAtomic(join(this.taskDir(taskKey), 'task.json'), JSON.stringify({ taskKey, activeId: id }))
  }

  activeId(taskKey: string) {
    const statePath = join(this.taskDir(taskKey), 'task.json')
    if (!existsSync(statePath)) return undefined
    try {
      const id = JSON.parse(readFileSync(statePath, 'utf8')).activeId
      return typeof id === 'string' && existsSync(this.metaPath(taskKey, id)) ? id : undefined
    } catch { return undefined }
  }

  importImage(taskKey: string, id: string, source: string) {
    if (!/\.(png|jpe?g|gif|webp|bmp)$/i.test(source)) throw new Error('仅支持 PNG、JPG、GIF、WebP 或 BMP 图片')
    const assets = join(this.noteDir(taskKey, id), 'assets')
    mkdirSync(assets, { recursive: true })
    const original = basename(source)
    const name = existsSync(join(assets, original)) ? `${Date.now()}-${original}` : original
    copyFileSync(source, join(assets, name))
    return `![${name}](assets/${name})`
  }

  importImageContent(taskKey: string, id: string, content: Buffer, extension: string) {
    if (!['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(extension.toLowerCase())) throw new Error('仅支持 PNG、JPG、GIF、WebP 或 BMP 图片')
    const assets = join(this.noteDir(taskKey, id), 'assets')
    mkdirSync(assets, { recursive: true })
    const name = `paste-${Date.now()}-${randomUUID().slice(0, 8)}.${extension.toLowerCase()}`
    writeFileSync(join(assets, name), content)
    return `![${name}](assets/${name})`
  }

  share(taskKey: string, id: string): NoteShare {
    const note = this.read(taskKey, id)
    const directory = this.noteDir(taskKey, id)
    const contentFile = this.contentPath(taskKey, id, note.format)
    const assets = join(directory, 'assets')
    const assetFiles = existsSync(assets) ? readdirSync(assets).map(name => `assets/${name}`) : []
    const link = pathToFileURL(contentFile).href
    this.writeAtomic(join(directory, 'manifest.json'), JSON.stringify({ title: note.title, format: note.format, file: basename(contentFile), assets: assetFiles }, null, 2))
    return {
      ok: true, path: contentFile, link,
      shareText: `${note.title}\n链接：${link}`,
      message: '已复制文件路径和链接，AI 可从该文件继续读取相对目录中的图片。'
    }
  }
}
