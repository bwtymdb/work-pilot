import { execFile } from 'node:child_process'
import type { TodoDeadline, TodoStatus } from '../shared/types.ts'

export type WecomTodoRemote = {
  remoteId: string
  title: string
  description: string
  status: TodoStatus
  updatedAt: number
  deadline?: TodoDeadline
  creatorName?: string
}

export interface WecomTodoApi {
  list(): Promise<WecomTodoRemote[]>
  create(title: string): Promise<WecomTodoRemote>
  update(remoteId: string, title: string): Promise<void>
  finish(remoteId: string): Promise<void>
  delete(remoteId: string): Promise<void>
}

type RawTodo = {
  todo_id?: string
  title?: string
  description?: string
  status?: string
  deadline?: TodoDeadline | null
  creator?: { user_name?: string }
  create_time?: string
  update_time?: string
}

type RawPage = { items?: RawTodo[] }
type ResultItem = { success?: boolean; todo_id?: string; title?: string; errmsg?: string }

function time(value?: string) {
  if (!value) return 0
  const parsed = Date.parse(value.replace(' ', 'T'))
  return Number.isFinite(parsed) ? parsed : 0
}

function normalize(item: RawTodo): WecomTodoRemote {
  if (!item.todo_id || !item.title) throw new Error('企业微信返回的待办缺少必要字段')
  return {
    remoteId: item.todo_id,
    title: item.title,
    description: item.description || '',
    status: item.status === 'finished' ? 'finished' : 'proceed',
    updatedAt: time(item.update_time) || time(item.create_time) || Date.now(),
    deadline: item.deadline?.value ? item.deadline : undefined,
    creatorName: item.creator?.user_name
  }
}

export class WecomTodoClient implements WecomTodoApi {
  constructor(private readonly command = process.env.WECOM_CLI_COMMAND || (process.platform === 'win32' ? process.env.ComSpec || 'cmd.exe' : 'wecom-cli')) {}

  private async run(args: string[]) {
    const testPrefix = process.env.WECOM_CLI_SCRIPT ? [process.env.WECOM_CLI_SCRIPT] : []
    const commandArgs = process.env.WECOM_CLI_COMMAND
      ? [...testPrefix, ...args]
      : process.platform === 'win32' ? ['/d', '/s', '/c', 'wecom-cli', ...testPrefix, ...args] : [...testPrefix, ...args]
    const result = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
      execFile(this.command, commandArgs, { encoding: 'utf8', timeout: 90_000, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
        if (error) reject(new Error(stderr.trim() || stdout.trim() || error.message))
        else resolve({ stdout, stderr })
      })
    })
    return result.stdout
  }

  private pages(output: string) {
    const trimmed = output.trim()
    try { return [JSON.parse(trimmed) as RawPage] } catch { /* NDJSON pages use one JSON object per line. */ }
    return trimmed.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line) as RawPage)
  }

  async list() {
    const output = await this.run(['todo', 'list', '--json', JSON.stringify({ status_filter: ['proceed', 'finished'], limit: 20 }), '--page-count', '100'])
    const items = this.pages(output).flatMap(page => page.items || []).map(normalize)
    return [...new Map(items.map(item => [item.remoteId, item])).values()]
  }

  async create(title: string) {
    const output = await this.run(['todo', 'create', '--json', JSON.stringify({ items: [{ title }] })])
    const item = this.pages(output).flatMap(page => page.items as unknown as ResultItem[] || [])[0]
    if (!item?.success || !item.todo_id) throw new Error(item?.errmsg || '企业微信未确认待办创建成功')
    return normalize({ todo_id: item.todo_id, title: item.title || title, status: 'proceed', update_time: new Date().toISOString() })
  }

  private async result(method: 'update' | 'finish' | 'delete', item: Record<string, unknown>) {
    const output = await this.run(['todo', method, '--json', JSON.stringify({ items: [item] })])
    const result = this.pages(output).flatMap(page => page.items as unknown as ResultItem[] || [])[0]
    if (!result?.success) throw new Error(result?.errmsg || `企业微信未确认${method}操作成功`)
  }

  async update(remoteId: string, title: string) {
    await this.result('update', { todo_id: remoteId, title })
  }

  async finish(remoteId: string) {
    await this.result('finish', { todo_id: remoteId, finished_all: false })
  }

  async delete(remoteId: string) {
    await this.result('delete', { todo_id: remoteId })
  }
}
