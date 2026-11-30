import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import Database from 'better-sqlite3'
import type { Settings } from '../shared/types.ts'

export class NotesBackup {
  constructor(private readonly notesRoot: string, private readonly userData: string, private readonly getSettings: () => Settings) {}

  private copyFile(source: string, target: string) {
    mkdirSync(dirname(target), { recursive: true })
    const temp = `${target}.${process.pid}.tmp`
    const buffer = readFileSync(source)
    writeFileSync(temp, buffer)
    renameSync(temp, target)
  }

  private copyTree(source: string, target: string, accept: (relative: string) => boolean = () => true) {
    let copied = 0
    if (!existsSync(source)) return 0
    if (!statSync(source).isDirectory()) {
      this.copyFile(source, target)
      return 1
    }
    for (const entry of readdirSync(source, { withFileTypes: true })) {
      const sourcePath = join(source, entry.name)
      const targetPath = join(target, entry.name)
      if (entry.isDirectory()) copied += this.copyTree(sourcePath, targetPath, accept)
      else if (accept(entry.name)) {
        this.copyFile(sourcePath, targetPath)
        copied++
      }
    }
    return copied
  }

  async backup(nasPath: string) {
    if (!nasPath.trim()) throw new Error('请先填写可访问的 NAS 备份目录')
    const settings = this.getSettings()
    const target = join(nasPath.trim(), 'AI任务看板')
    mkdirSync(target, { recursive: true })
    let copied = 0
    copied += this.copyTree(this.notesRoot, join(target, 'notes'))

    const kimiHome = settings.kimiCodeHome || join(process.env.USERPROFILE || '', '.kimi-code')
    copied += this.copyTree(join(kimiHome, 'sessions'), join(target, 'conversations', 'kimi-code'), name => name === 'state.json' || name === 'wire.jsonl')
    const index = join(kimiHome, 'session_index.jsonl')
    if (existsSync(index)) { this.copyFile(index, join(target, 'conversations', 'kimi-code', 'session_index.jsonl')); copied++ }

    const workbuddyDb = settings.workbuddyDb || join(process.env.USERPROFILE || '', '.workbuddy', 'workbuddy.db')
    if (existsSync(workbuddyDb)) {
      const database = new Database(workbuddyDb, { readonly: true, fileMustExist: true })
      try {
        const destination = join(target, 'conversations', 'workbuddy', 'workbuddy.db')
        mkdirSync(dirname(destination), { recursive: true })
        await database.backup(destination)
        copied++
      } finally { database.close() }
    }
    copied += this.copyTree(join(dirname(workbuddyDb), 'projects'), join(target, 'conversations', 'workbuddy', 'projects'), name => name.endsWith('.jsonl'))

    const workDirectory = dirname(settings.kimiWorkStatusFile || join(process.env.APPDATA || '', 'kimi-desktop', 'kimi-agent', 'conversation-statuses.json'))
    for (const name of ['conversation-statuses.json', 'conversation-errors.json', 'conversation-unread.json', 'file-edit-journal.json', 'goal-completions.json']) {
      const source = join(workDirectory, name)
      if (existsSync(source)) { this.copyFile(source, join(target, 'conversations', 'kimi-work', name)); copied++ }
    }

    const dshHome = settings.dshHome || process.env.DSH_HOME || join(process.env.USERPROFILE || '', '.dsh')
    copied += this.copyTree(join(dshHome, 'sessions'), join(target, 'conversations', 'deepseek-harness'), name => name.endsWith('.jsonl') || name.endsWith('.zstd'))
    const codexHome = settings.codexHome || join(process.env.USERPROFILE || '', '.codex')
    copied += this.copyTree(join(codexHome, 'sessions'), join(target, 'conversations', 'chatgpt-codex'), name => name.endsWith('.jsonl'))
    const codexIndex = join(codexHome, 'session_index.jsonl')
    if (existsSync(codexIndex)) { this.copyFile(codexIndex, join(target, 'conversations', 'chatgpt-codex', 'session_index.jsonl')); copied++ }

    const summaries = join(this.userData, 'ai-summaries.json')
    if (existsSync(summaries)) { this.copyFile(summaries, join(target, 'ai-summaries.json')); copied++ }
    this.copyFile(join(this.userData, 'settings.json'), join(target, 'settings.json'))
    copied++
    writeFileSync(join(target, 'manifest.json'), JSON.stringify({ createdAt: new Date().toISOString(), direction: 'local-to-nas', copied, credentialsExcluded: true }, null, 2))
    return { ok: true, message: `已备份到 NAS，共复制 ${copied} 个文件；未删除 NAS 上的其他文件。`, copied }
  }
}
