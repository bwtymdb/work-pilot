import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { TodoItem, TodoSnapshot } from '../shared/types.ts'
import type { WecomTodoRemote } from './wecom-todo-client.ts'

type State = { items: TodoItem[]; sync: TodoSnapshot['sync'] }

export class TodoStore {
  private state: State

  constructor(private readonly filePath: string) {
    this.state = { items: [], sync: { status: 'pending', message: '尚未同步', updatedAt: Date.now() } }
    if (existsSync(filePath)) {
      try {
        const saved = JSON.parse(readFileSync(filePath, 'utf8')) as State
        if (Array.isArray(saved.items)) this.state = saved
      } catch {
        this.state = { items: [], sync: { status: 'error', message: '本地待办存储损坏，已停止覆盖远端数据', updatedAt: Date.now() } }
      }
    }
  }

  snapshot(): TodoSnapshot {
    return structuredClone({
      items: this.state.items
        .filter(item => !item.deleted || item.pendingOperation === 'delete')
        .sort((a, b) => a.order - b.order || a.updatedAt - b.updatedAt),
      sync: this.state.sync
    })
  }

  get(key: string) { return this.state.items.find(item => item.key === key) }

  createLocal(title: string) {
    const order = this.state.items.reduce((max, item) => Math.max(max, item.order), -1) + 1
    const item: TodoItem = {
      key: randomUUID(), title, description: '', status: 'proceed', readonly: false, source: 'workpilot',
      updatedAt: Date.now(), remoteUpdatedAt: 0, order, syncStatus: 'pending', pendingOperation: 'create'
    }
    this.state.items.push(item)
    this.state.sync = { status: 'pending', message: '正在同步到企业微信', updatedAt: Date.now() }
    this.save()
    return item
  }

  mergeRemote(remoteItems: WecomTodoRemote[]) {
    const seen = new Set<string>()
    for (const remote of remoteItems) {
      seen.add(remote.remoteId)
      const existing = this.state.items.find(item => item.remoteId === remote.remoteId)
      if (!existing) {
        const order = this.state.items.reduce((max, item) => Math.max(max, item.order), -1) + 1
        this.state.items.push({
          key: randomUUID(), remoteId: remote.remoteId, title: remote.title, description: remote.description,
          status: remote.status, readonly: true, source: 'wecom', updatedAt: remote.updatedAt,
          remoteUpdatedAt: remote.updatedAt, deadline: remote.deadline, creatorName: remote.creatorName,
          order, syncStatus: 'synced'
        })
        continue
      }
      if (existing.pendingOperation && remote.updatedAt > existing.remoteUpdatedAt) {
        existing.syncStatus = 'conflict'
        existing.error = '远端已有更新，本地待确认内容未被覆盖'
        existing.status = remote.status
        existing.deadline = remote.deadline
        continue
      }
      if (!existing.pendingOperation) existing.title = remote.title
      existing.description = remote.description
      existing.status = remote.status
      existing.remoteUpdatedAt = remote.updatedAt
      existing.updatedAt = remote.updatedAt
      existing.deadline = remote.deadline
      existing.creatorName = remote.creatorName
      if (!existing.pendingOperation) {
        existing.syncStatus = 'synced'
        existing.error = undefined
      }
    }
    this.state.items = this.state.items.filter(item => !item.remoteId || seen.has(item.remoteId) || item.pendingOperation)
    this.state.sync = this.state.items.some(item => item.syncStatus === 'conflict')
      ? { status: 'error', message: '存在需要人工处理的同步冲突', updatedAt: Date.now() }
      : this.state.items.some(item => item.pendingOperation)
        ? { status: 'pending', message: '有待确认的企业微信同步操作', updatedAt: Date.now() }
        : { status: 'synced', message: '已与企业微信同步', updatedAt: Date.now() }
    this.save()
  }

  markPending(key: string, operation: NonNullable<TodoItem['pendingOperation']>, pendingTitle?: string) {
    const item = this.require(key)
    item.pendingOperation = operation
    item.syncStatus = 'pending'
    item.error = undefined
    item.updatedAt = Date.now()
    if (pendingTitle !== undefined) {
      item.pendingTitle = pendingTitle
      item.title = pendingTitle
    }
    this.state.sync = { status: 'pending', message: '正在等待企业微信确认', updatedAt: Date.now() }
    this.save()
  }

  markSynced(key: string, remote?: WecomTodoRemote) {
    const item = this.require(key)
    if (remote) {
      item.remoteId = remote.remoteId
      item.title = remote.title
      item.description = remote.description
      item.status = remote.status
      item.remoteUpdatedAt = remote.updatedAt
      item.updatedAt = remote.updatedAt
      item.deadline = remote.deadline
      item.creatorName = remote.creatorName
      this.state.items = this.state.items.filter(other => other.key === key || other.remoteId !== item.remoteId)
    }
    item.syncStatus = 'synced'
    item.pendingOperation = undefined
    item.pendingTitle = undefined
    item.error = undefined
    item.deleted = false
    this.state.sync = { status: 'synced', message: '已与企业微信同步', updatedAt: Date.now() }
    this.save()
  }

  markError(key: string, error: string) {
    const item = this.require(key)
    item.syncStatus = 'error'
    item.error = error
    this.state.sync = { status: 'error', message: error, updatedAt: Date.now() }
    this.save()
  }

  remove(key: string) {
    this.state.items = this.state.items.filter(item => item.key !== key)
    this.state.sync = { status: 'synced', message: '已与企业微信同步', updatedAt: Date.now() }
    this.save()
  }

  reorder(keys: string[]) {
    for (const [index, key] of keys.entries()) {
      const item = this.get(key)
      if (item) item.order = index
    }
    const remainder = this.state.items.filter(item => !keys.includes(item.key))
    const nextOrder = keys.length
    remainder.forEach((item, index) => { item.order = nextOrder + index })
    this.save()
  }

  setError(message: string) {
    this.state.sync = { status: 'error', message, updatedAt: Date.now() }
    this.save()
  }

  private require(key: string) {
    const item = this.get(key)
    if (!item) throw new Error('待办不存在，请刷新后重试')
    return item
  }

  private save() {
    mkdirSync(dirname(this.filePath), { recursive: true })
    const temp = `${this.filePath}.${process.pid}.tmp`
    writeFileSync(temp, JSON.stringify(this.state, null, 2), 'utf8')
    renameSync(temp, this.filePath)
  }
}
