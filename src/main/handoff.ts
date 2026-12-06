import { createRequire } from 'node:module'
const { clipboard, shell } = createRequire(import.meta.url)('electron') as typeof import('electron')
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { supportsNativeResume } from '../shared/types.ts'
import type { Platform, TaskItem } from '../shared/types.ts'
import type { NotesStore } from './notes-store.ts'
import { codexNewTaskUrl, spawnTerminal, validateTerminalCommand } from './codex-open.ts'

type HandoffHub = { getTask: (key: string) => TaskItem | undefined; getConversation: (key: string) => { user: string; assistant: string }[] }
type Launch = (target: Platform, path: string, cwd?: string) => Promise<{ ok: boolean; message: string }>

function sanitize(text: string) {
  return text
    .replace(/\b(Authorization\s*:\s*Bearer)\s+[^\s]+/gi, '$1 <已脱敏>')
    .replace(/\b(password|passwd|api[_ -]?key|secret[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret)\s*[:=]\s*(?:"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|[^\s,;]+)/gi, '$1=<已脱敏>')
    .replace(/(?:sk|pk)-[a-z0-9_-]{8,}|gh[opusr]_[a-z0-9]{16,}|AKID[a-z0-9]{12,}|AKIA[0-9A-Z]{16}|eyJ[a-z0-9_-]{16,}\.[a-z0-9_-]{16,}\.[a-z0-9_-]{8,}/gi, '<已脱敏>')
}

async function launch(target: Platform, path: string, cwd?: string): Promise<{ ok: boolean; message: string }> {
  if (target === 'chatgpt-codex') {
    await shell.openExternal(codexNewTaskUrl(path))
    return { ok: true, message: '已在 ChatGPT 桌面端的 Codex 中填入交接提示词，请确认后发送。' }
  }
  if (target === 'kimi-code') {
    const prompt = `请读取并接手以下交接文件：${path}`
    const validationError = validateTerminalCommand('kimi', cwd)
    if (validationError) return { ok: false, message: validationError }
    await spawnTerminal(`kimi "${prompt}"`, cwd)
  } else if (target === 'workbuddy') await shell.openExternal('workbuddy://')
  else if (target === 'deepseek-harness') await shell.openExternal('dsh://open')
  else if (target === 'antigravity') {
    const executable = join(process.env.LOCALAPPDATA || '', 'Programs', 'Antigravity', 'Antigravity.exe')
    if (!existsSync(executable)) return { ok: false, message: '未找到 Antigravity 安装路径。' }
    const error = await shell.openPath(executable)
    if (error) return { ok: false, message: error }
  } else {
    const executable = join(process.env.LOCALAPPDATA || '', 'Programs', 'Kimi', 'Kimi.exe')
    if (!existsSync(executable)) return { ok: false, message: '未找到 Kimi Work 安装路径。' }
    const error = await shell.openPath(executable)
    if (error) return { ok: false, message: error }
  }
  return { ok: true, message: '目标平台已打开。' }
}

export class HandoffService {
  private readonly pending = new Set<string>()

  constructor(
    private readonly hub: HandoffHub,
    private readonly root: string,
    private readonly notes: NotesStore,
    private readonly launchHandoff: Launch = launch,
    private readonly resumeTask: (task: TaskItem) => Promise<{ ok: boolean; message: string }> = async task => (await import('./open-target.ts')).openTask(task),
    private readonly copy: (text: string) => void = text => clipboard.writeText(text)
  ) {}

  async createHandoff(key: string, target: Platform) {
    const pendingKey = `${key}:${target}`
    if (this.pending.has(pendingKey)) return { ok: false, message: '这个目标任务正在交接，请稍候。', resume: false }
    this.pending.add(pendingKey)
    try {
      const task = this.hub.getTask(key)
      if (!task) return { ok: false, message: '任务已不存在，请刷新后重试。', resume: false }
      const samePlatform = target === task.platform
      if (samePlatform && supportsNativeResume(target)) {
        const result = await this.resumeTask(task)
        return { ...result, resume: true }
      }
      const directory = join(this.root, createHash('sha256').update(pendingKey).digest('hex').slice(0, 20))
      mkdirSync(directory, { recursive: true })
      const path = join(directory, 'handoff.md')
      const link = pathToFileURL(path).href
      const conversation = this.hub.getConversation(key).slice(-8)
      const notes = this.notes.list(key).map(note => {
        const noteDirectory = join(directory, 'notes', note.id)
        mkdirSync(noteDirectory, { recursive: true })
        const notePath = join(noteDirectory, note.format === 'markdown' ? 'note.md' : 'note.txt')
        writeFileSync(notePath, sanitize(note.content), 'utf8')
        if (note.assetBase) {
          const assets = join(fileURLToPath(note.assetBase), 'assets')
          if (existsSync(assets)) cpSync(assets, join(noteDirectory, 'assets'), { recursive: true })
        }
        return `- ${sanitize(note.title)}：${pathToFileURL(notePath).href}`
      }).join('\n') || '- 暂无对话笔记'
      const history = conversation.map(turn => `## 用户要求\n${sanitize(turn.user)}\n\n## 最终结果\n${sanitize(turn.assistant || '尚无最终回复')}`).join('\n\n')
      const mode = samePlatform
        ? '当前平台不支持直达原会话。已准备上下文文件，打开平台后请手动继续。'
        : '这是跨平台交接，不是原对话的无感续接。请基于以下内容继续工作，不要重复已完成事项。'
      const pending = task.light === 'green' && !task.interrupted ? '当前轮次已完成，请先验证结果。' : task.reason
      const content = sanitize(`# ${task.title}\n\n- 来源平台：${task.platform}\n- 目标平台：${target}\n- 项目目录：${task.cwd || '未记录'}\n- 当前状态：${task.reason}\n\n${mode}\n确认源 Agent 已停止前不得修改项目文件。\n\n${history}\n\n## 当前待处理\n${pending}\n\n## 对话笔记\n${notes}\n`)
      writeFileSync(path, content, 'utf8')
      this.copy(content)
      if (task.light === 'yellow') {
        return { ok: true, path, link, resume: false, message: '已生成交接文件并复制内容；源任务仍在运行，为避免两个 Agent 同时修改文件，未启动目标平台。请先在原平台结束任务，再重新点击交接。' }
      }
      try {
        const result = await this.launchHandoff(target, path, task.cwd)
        if (!result.ok) return { ok: false, path, link, resume: false, message: `已生成交接文件并复制内容，但目标平台未启动：${result.message}` }
        return { ...result, path, link, resume: false, message: `已生成交接文件；${samePlatform ? '平台已打开，请手动继续原会话。' : '跨平台开始的是带上下文的新任务，原对话未修改。'}${result.message}` }
      } catch (error) {
        return { ok: false, path, link, resume: false, message: `已生成交接文件并复制内容，但目标平台未启动：${error instanceof Error ? error.message : String(error)}` }
      }
    } finally {
      this.pending.delete(pendingKey)
    }
  }
}
