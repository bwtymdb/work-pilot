import Database from 'better-sqlite3'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ConnectorHealth, Light, TaskItem } from '../../shared/types.ts'

type Row = {
  conversation_id: string
  title: string
  last_modified_time: string
  workspace_uris: string
  status: string
  source: string
  parent_conversation_id: string
  nesting_depth: number
  not_fully_idle: number
  killed: number
}

function workspace(value: string) {
  try {
    const first = JSON.parse(value || '[]')[0]
    return typeof first === 'string' && first.startsWith('file:') ? fileURLToPath(first) : undefined
  } catch { return undefined }
}

function state(row: Row): { light: Light; reason: string } {
  const status = row.status.toUpperCase()
  if (row.killed || /FAILED|ERROR|WAIT|INPUT|APPROVAL|REVIEW/.test(status)) return { light: 'red', reason: '需要确认或检查' }
  if (row.not_fully_idle || /RUNNING|CANCELLING/.test(status)) return { light: 'yellow', reason: '进行中' }
  if (status === 'CASCADE_RUN_STATUS_IDLE') return { light: 'green', reason: '本轮完成 / 空闲' }
  return { light: 'red', reason: '状态待核对' }
}

export class AntigravityConnector {
  readonly platform = 'antigravity' as const
  private db?: Database.Database
  private tasks: TaskItem[] = []
  private health: ConnectorHealth = { platform: 'antigravity', connected: false, detail: '尚未连接', stale: false }
  private timer?: NodeJS.Timeout

  constructor(private readonly home: string, private readonly notify: () => void) {}

  async start() {
    await this.refresh()
    this.timer = setInterval(() => void this.refresh(), 3000)
  }

  async refresh() {
    try {
      if (!this.db) this.db = new Database(join(this.home, 'conversation_summaries.db'), { readonly: true, fileMustExist: true })
      const rows = this.db.prepare(`SELECT conversation_id, title, last_modified_time, workspace_uris, status, source,
        parent_conversation_id, nesting_depth, not_fully_idle, killed FROM conversation_summaries`).all() as Row[]
      this.tasks = rows.filter(row => !row.source && !row.parent_conversation_id && row.nesting_depth === 0).map(row => ({
        key: `antigravity:${row.conversation_id}`, nativeId: row.conversation_id, platform: 'antigravity',
        title: row.title.trim() || '未命名 Antigravity 会话', cwd: workspace(row.workspace_uris),
        ...state(row), updatedAt: Date.parse(row.last_modified_time) || 0,
        archived: false, unread: false, stale: false
      }))
      this.health = { platform: 'antigravity', connected: true, detail: `Antigravity 桌面会话 · ${this.tasks.length} 个 · 已排除 CLI 和嵌套会话`, stale: false }
    } catch (error) {
      this.health = { platform: 'antigravity', connected: false, detail: `读取失败：${error instanceof Error ? error.message : String(error)}`, stale: true }
    }
    this.notify()
  }

  getTasks() { return [...this.tasks] }
  getHealth() { return this.health }

  async stop() {
    clearInterval(this.timer)
    this.db?.close()
    this.db = undefined
  }
}
