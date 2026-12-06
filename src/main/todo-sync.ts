import type { TodoItem, TodoSnapshot } from '../shared/types.ts'
import type { TodoStore } from './todo-store.ts'
import type { WecomTodoApi, WecomTodoRemote } from './wecom-todo-client.ts'

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export class TodoSyncService {
  private queue: Promise<unknown> = Promise.resolve()
  private timer?: NodeJS.Timeout

  constructor(
    private readonly store: TodoStore,
    private readonly api: WecomTodoApi,
    private readonly notify: () => void,
    private readonly options: { pollInterval?: number } = {}
  ) {}

  async start() {
    await this.refresh()
    await this.recoverPending()
    const interval = this.options.pollInterval ?? 30_000
    if (interval > 0) this.timer = setInterval(() => void this.refresh(), interval)
  }

  async stop() {
    clearInterval(this.timer)
    await this.queue
  }

  getSnapshot() { return this.store.snapshot() }

  refresh() { return this.run(() => this.refreshNow()) }

  create(title: string) {
    return this.run(async () => {
      const clean = title.trim()
      if (!clean) throw new Error('待办内容不能为空')
      const local = this.store.createLocal(clean)
      this.notify()
      try {
        const remote = await this.api.create(clean)
        this.store.markSynced(local.key, remote)
        await this.refreshNow()
        return this.store.get(local.key)!
      } catch (error) {
        this.store.markError(local.key, errorMessage(error))
        this.notify()
        throw error
      }
    })
  }

  update(key: string, title: string) {
    return this.run(async () => {
      const item = this.writable(key)
      const clean = title.trim()
      if (!clean) throw new Error('待办内容不能为空')
      if (!item.remoteId) throw new Error('这条待办尚未同步成功，不能修改')
      this.store.markPending(key, 'update', clean)
      this.notify()
      try {
        await this.api.update(item.remoteId, clean)
        this.store.markSynced(key)
        await this.refreshNow()
        return this.store.get(key)!
      } catch (error) {
        this.store.markError(key, errorMessage(error))
        this.notify()
        throw error
      }
    })
  }

  finish(key: string) {
    return this.run(async () => {
      const item = this.writable(key)
      if (item.status === 'finished') return item
      if (!item.remoteId) throw new Error('这条待办尚未同步成功，不能完成')
      item.status = 'finished'
      this.store.markPending(key, 'finish')
      this.notify()
      try {
        await this.api.finish(item.remoteId)
        this.store.markSynced(key)
        await this.refreshNow()
        return this.store.get(key)!
      } catch (error) {
        this.store.markError(key, errorMessage(error))
        this.notify()
        throw error
      }
    })
  }

  delete(key: string) {
    return this.run(async () => {
      const item = this.writable(key)
      if (!item.remoteId) throw new Error('这条待办尚未同步成功，不能删除')
      item.deleted = true
      this.store.markPending(key, 'delete')
      this.notify()
      try {
        await this.api.delete(item.remoteId)
        this.store.remove(key)
        await this.refreshNow()
        return { ok: true }
      } catch (error) {
        this.store.markError(key, errorMessage(error))
        this.notify()
        throw error
      }
    })
  }

  reorder(keys: string[]) {
    return this.run(async () => {
      this.store.reorder(keys)
      this.notify()
      return this.store.snapshot()
    })
  }

  recoverPending() {
    return this.run(async () => {
      await this.refreshNow()
      for (const item of this.store.snapshot().items.filter(item => item.pendingOperation)) {
        try {
          if (item.pendingOperation === 'create') {
            const remote = await this.findCreated(item)
            this.store.markSynced(item.key, remote)
          } else if (item.pendingOperation === 'update' && item.remoteId) {
            await this.api.update(item.remoteId, item.pendingTitle || item.title)
            this.store.markSynced(item.key)
          } else if (item.pendingOperation === 'finish' && item.remoteId) {
            await this.api.finish(item.remoteId)
            this.store.markSynced(item.key)
          } else if (item.pendingOperation === 'delete') {
            if (item.remoteId && (await this.api.list()).some(remote => remote.remoteId === item.remoteId)) await this.api.delete(item.remoteId)
            this.store.remove(item.key)
            continue
          }
          this.notify()
        } catch (error) {
          this.store.markError(item.key, errorMessage(error))
          this.notify()
        }
      }
      await this.refreshNow()
      return this.store.snapshot()
    })
  }

  private async findCreated(item: TodoItem): Promise<WecomTodoRemote> {
    const matches = (await this.api.list()).filter(remote => remote.title === item.title)
    const recent = matches.find(remote => Math.abs(remote.updatedAt - item.updatedAt) <= 5 * 60_000)
    if (recent) return recent
    if (matches.length === 1) return matches[0]
    return this.api.create(item.title)
  }

  private writable(key: string) {
    const item = this.store.get(key)
    if (!item) throw new Error('待办不存在，请刷新后重试')
    if (item.readonly) throw new Error('这是企业微信只读待办，请在企业微信中修改')
    return item
  }

  private async refreshNow(): Promise<TodoSnapshot> {
    try {
      this.store.mergeRemote(await this.api.list())
    } catch (error) {
      this.store.setError(errorMessage(error))
    }
    this.notify()
    return this.store.snapshot()
  }

  private run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.catch(() => undefined).then(operation)
    this.queue = result.catch(() => undefined)
    return result
  }
}
