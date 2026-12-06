import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { ConnectorHealth, ConversationTurn, Light, TaskItem } from '../../shared/types.ts'
import { parseConversation, parseKimiCodeProgress, summarizeProgress } from '../progress.ts'
import { isDesktopCodexSession, NestedCliDetector } from '../nested-cli.ts'

type Payload = {
  id?: string
  cwd?: string
  type?: string
  role?: string
  status?: string
  source?: unknown
  timestamp?: string
  content?: unknown
  turn_id?: string
  error?: { codex_error_info?: unknown }
}
type RecordValue = { type?: string; timestamp?: string; payload?: Payload }
type IndexEntry = { id: string; thread_name?: string; updated_at?: string }

function text(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.flatMap(item => item && typeof item === 'object' && ['text', 'input_text', 'output_text'].includes(String(item.type)) && typeof item.text === 'string' ? [item.text] : []).join('\n')
}

function timestamp(record: RecordValue, fallback: number) {
  return record.timestamp ? Date.parse(record.timestamp) || fallback : 0
}

export class CodexConnector {
  readonly platform = 'chatgpt-codex' as const
  private tasks: TaskItem[] = []
  private conversations = new Map<string, ConversationTurn[]>()
  private paths = new Map<string, string>()
  private health: ConnectorHealth = { platform: 'chatgpt-codex', connected: false, detail: '尚未连接', stale: false }
  private timer?: NodeJS.Timeout

  constructor(private readonly home: string, private readonly notify: () => void, private readonly nested = new NestedCliDetector()) {}

  async start() {
    await this.refresh()
    this.timer = setInterval(() => void this.refresh(), 3000)
  }

  private readIndex() {
    const file = join(this.home, 'session_index.jsonl')
    if (!existsSync(file)) return new Map<string, IndexEntry>()
    return new Map(readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).flatMap(line => {
      try {
        const value = JSON.parse(line) as IndexEntry
        return value.id ? [[value.id, value] as const] : []
      } catch { return [] }
    }))
  }

  private readRecords(file: string) {
    const records: RecordValue[] = []
    let invalid = 0
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean)) {
      try { records.push(JSON.parse(line) as RecordValue) } catch { invalid++ }
    }
    return { records, invalid }
  }

  async refresh() {
    try {
      const root = join(this.home, 'sessions')
      const index = this.readIndex()
      const files = existsSync(root) ? (readdirSync(root, { recursive: true }) as string[]).filter(name => name.endsWith('.jsonl')) : []
      const tasks: TaskItem[] = []
      const conversations = new Map<string, ConversationTurn[]>()
      let failures = 0
      for (const name of files) {
        const file = join(root, name)
        try {
          const { records, invalid } = this.readRecords(file)
          failures += invalid
          const metadata = records.find(record => record.type === 'session_meta')?.payload
          const id = metadata?.id
          if (!id || !/^[a-zA-Z0-9-]+$/.test(id)) { failures++; continue }
          if (!isDesktopCodexSession({ id, cwd: metadata?.cwd, timestamp: metadata?.timestamp, source: metadata?.source }, this.nested.store)) continue
          const fallback = statSync(file).mtimeMs
          let light: Light = records.length ? 'yellow' : 'red'
          let reason = records.length ? '进行中' : '无法解析任务状态'
          let turnId: string | undefined
          let terminal = false
          let interrupted = false
          for (const record of records) {
            const payload = record.payload
            const type = payload?.type
            const contextMessage = payload?.role === 'user' && /^(?:#\s*AGENTS\.md instructions|<INSTRUCTIONS>|<environment_context)/i.test(text(payload.content).trim())
            if (contextMessage) continue
            if (record.type === 'event_msg' && (type === 'task_complete' || type === 'turn_aborted')) {
              if (turnId && payload?.turn_id && turnId !== payload.turn_id) continue
              terminal = true
              const errorInfo = payload?.error?.codex_error_info
              const connectionFailed = errorInfo !== null && typeof errorInfo === 'object' && 'http_connection_failed' in errorInfo
              interrupted = type === 'turn_aborted' || connectionFailed
              if (interrupted) {
                light = 'green'
                reason = connectionFailed ? '本轮因连接失败结束 / 空闲' : '本轮已中止 / 空闲'
              } else if (payload?.error) {
                light = 'red'
                reason = '执行失败，需检查'
              } else {
                light = 'green'
                reason = '本轮完成 / 空闲'
              }
              continue
            }
            if (type === 'task_started' || (type === 'message' && payload?.role === 'user')) {
              if (type === 'task_started' || terminal) turnId = payload?.turn_id
              terminal = false
              interrupted = false
              light = 'yellow'
              reason = '进行中'
              continue
            }
            if (terminal) continue
            if (!turnId && type === 'message' && payload?.role === 'assistant' && payload.status === 'completed') { light = 'green'; reason = '本轮完成 / 空闲' }
            else if (['failed', 'task_failed', 'turn_failed', 'error', 'request_error'].includes(type || '')) { light = 'red'; reason = '执行失败，需检查' }
            else if (['approval_request', 'exec_approval_request', 'request_user_input'].includes(type || '')) { light = 'red'; reason = '需要确认或处理' }
            else if (['function_call', 'custom_tool_call', 'reasoning'].includes(type || '')) { light = 'yellow'; reason = '进行中' }
          }
          const updatedAt = records.length ? records.reduce((latest, record) => Math.max(latest, timestamp(record, fallback)), 0) || fallback : fallback
          const stale = invalid > 0 || (light === 'yellow' && Date.now() - updatedAt > 90_000)
          if (invalid) { light = 'red'; reason = '记录损坏，需要核对' }
          else if (stale) { light = 'red'; reason = '状态中断，请检查原平台' }
          const conversation = parseConversation(records.filter(record => !(record.payload?.role === 'user' && /^(?:#\s*AGENTS\.md instructions|<INSTRUCTIONS>|<environment_context)/i.test(text(record.payload?.content).trim()))).map(record => ({
            type: 'context.append_message', timestamp: timestamp(record, fallback),
            message: { id: record.payload?.id, role: record.payload?.role, content: record.payload?.content }
          })), 'kimi-code')
          conversations.set(id, conversation)
          this.paths.set(id, file)
          const titleSource = conversation.find(turn => !/^(?:#\s*AGENTS|<INSTRUCTIONS>|<environment_context)/i.test(turn.user.trim()))?.user || conversation[0]?.user || '未命名 Codex 任务'
          tasks.push({
            key: `chatgpt-codex:${id}`, nativeId: id, platform: 'chatgpt-codex',
            title: index.get(id)?.thread_name || summarizeProgress(titleSource), cwd: metadata?.cwd,
            light, reason, updatedAt, archived: false, unread: false, stale, interrupted
          })
        } catch { failures++ }
      }
      this.tasks = tasks
      this.conversations = conversations
      this.health = { platform: 'chatgpt-codex', connected: true, detail: `Codex 本地任务 · ${tasks.length} 个${failures ? ` · ${failures} 条记录待核对` : ''}`, stale: failures > 0 }
    } catch (error) {
      this.health = { platform: 'chatgpt-codex', connected: false, detail: `读取失败：${error instanceof Error ? error.message : String(error)}`, stale: true }
    }
    this.notify()
  }

  getProgress(id: string) {
    const file = this.paths.get(id)
    if (!file) return { entries: [], notice: '这个 Codex 任务没有可读取的本地记录。' }
    const { records } = this.readRecords(file)
    return parseKimiCodeProgress(records.map(record => ({
      type: 'context.append_message', timestamp: timestamp(record, statSync(file).mtimeMs),
      message: { id: record.payload?.id, role: record.payload?.role, content: record.payload?.content }
    })))
  }

  getConversation(id: string) { return this.conversations.get(id) || [] }
  getTasks() { return this.tasks }
  getHealth() { return this.health }
  async stop() { clearInterval(this.timer) }
}
