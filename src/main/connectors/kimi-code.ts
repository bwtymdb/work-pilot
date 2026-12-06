import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { HEARTBEAT_TIMEOUT_MS, mapNativeStatus, reconcileHeartbeat } from '../../shared/status.ts'
import type { ConnectorHealth, TaskItem } from '../../shared/types.ts'
import { KimiCodeApi } from './kimi-code-api.ts'
import { readWireStatus } from './kimi-code-wire.ts'
import { isOwnBoardCommand } from './board-process.ts'
import { parseConversation, parseKimiCodeProgress } from '../progress.ts'
import { isDesktopKimiLock, NestedCliDetector } from '../nested-cli.ts'

type IndexEntry = { sessionId: string; sessionDir: string; workDir?: string }
type HookPayload = {
  hook_event_name?: string
  session_id?: string
  sessionId?: string
  session_title?: string
  cwd?: string
  kind?: string
  task_kind?: string
}

export class KimiCodeConnector {
  readonly platform = 'kimi-code' as const
  private readonly api: KimiCodeApi
  private history = new Map<string, TaskItem>()
  private live = new Map<string, TaskItem>()
  private wire = new Map<string, TaskItem>()
  private apiTasks = new Map<string, TaskItem>()
  private apiAvailable = false
  private timer?: NodeJS.Timeout
  private refreshing = false
  private readonly desktopEvidence = new Map<string, boolean>()
  private readonly wireEvidence = new Map<string, { path: string; size: number; mtimeMs: number; result: boolean }>()
  private readonly sessionDirs = new Map<string, string>()
  private health: ConnectorHealth = { platform: 'kimi-code', connected: false, detail: '尚未连接', stale: false }

  constructor(readonly home: string, private readonly notify: () => void, private readonly nested = new NestedCliDetector()) {
    this.api = new KimiCodeApi(home)
  }

  private isDesktop(id: string, sessionDir?: string) {
    const key = `kimi-code:${id}`
    if (sessionDir) this.sessionDirs.set(id, sessionDir)
    if (this.nested.store.has(key)) {
      this.desktopEvidence.delete(id)
      this.wireEvidence.delete(id)
      return false
    }
    const lockPath = join(this.home, 'locks', 'sessions', `${id}.lock`)
    if (existsSync(lockPath)) {
      const result = isDesktopKimiLock(lockPath, key, this.nested.store)
      if (result) this.desktopEvidence.set(id, true)
      else this.desktopEvidence.delete(id)
      return result
    }
    if (this.desktopEvidence.get(id) === true) return true
    const resolvedDir = sessionDir || this.sessionDirs.get(id)
    if (!resolvedDir) return false
    const wirePath = join(resolvedDir, 'agents', 'main', 'wire.jsonl')
    try {
      const stat = statSync(wirePath)
      const cached = this.wireEvidence.get(id)
      if (cached && cached.path === wirePath && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) {
        return cached.result
      }
      const result = isDesktopKimiLock(lockPath, key, this.nested.store, wirePath)
      this.wireEvidence.set(id, { path: wirePath, size: stat.size, mtimeMs: stat.mtimeMs, result })
      if (result) this.desktopEvidence.set(id, true)
      return result
    } catch {
      return false
    }
  }

  async start() {
    await this.refresh()
    this.timer = setInterval(() => void this.refresh(), 2000)
  }

  async refresh() {
    if (this.refreshing) return
    this.refreshing = true
    try {
      const entries = readFileSync(join(this.home, 'session_index.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean)
        .flatMap(line => { try { return [JSON.parse(line) as IndexEntry] } catch { return [] } })
      const next = new Map<string, TaskItem>()
      for (const entry of entries) {
        if (!entry.sessionId || !entry.sessionDir) continue
        if (!this.isDesktop(entry.sessionId, entry.sessionDir)) continue
        const statePath = join(entry.sessionDir, 'state.json')
        if (!existsSync(statePath)) continue
        try {
          const state = JSON.parse(readFileSync(statePath, 'utf8'))
          next.set(entry.sessionId, {
            key: `kimi-code:${entry.sessionId}`, nativeId: entry.sessionId, platform: 'kimi-code',
            title: state.title || '未命名 Kimi Code 会话', cwd: state.cwd || entry.workDir,
            light: 'green', reason: '历史 / 空闲', updatedAt: Number(state.updatedAt) || Date.now(),
            archived: Boolean(state.archived), unread: false, stale: false, focused: false
          })
        } catch { /* Keep the previous valid snapshot for a file being replaced. */ }
      }
      this.history = next
      try {
        const sessions = (await this.api.listSessions()).filter(task => this.isDesktop(task.nativeId))
        await Promise.all(sessions.filter(task => task.reason === '后台任务进行中').map(async task => {
          task.backgroundTasks = (await this.api.listTasks(task.nativeId)).filter(item => !isOwnBoardCommand(item.command))
          if (!task.mainTurnActive && task.backgroundTasks.length === 0) {
            task.light = 'green'
            task.reason = '本轮完成 / 空闲'
          }
        }))
        this.apiTasks = new Map(sessions.map(task => [task.key, task]))
        this.apiAvailable = true
      } catch {
        this.apiAvailable = false
      }
      const nextWire = new Map<string, TaskItem>()
      for (const entry of entries) {
        if (!entry.sessionId || !entry.sessionDir) continue
        const key = `kimi-code:${entry.sessionId}`
        if (!this.isDesktop(entry.sessionId, entry.sessionDir)) continue
        const liveTask = this.live.get(key)
        if (!existsSync(join(this.home, 'locks', 'sessions', `${entry.sessionId}.lock`)) && (!liveTask || liveTask.light === 'green')) continue
        const status = readWireStatus(join(entry.sessionDir, 'agents', 'main', 'wire.jsonl'))
        const base = this.history.get(entry.sessionId)
        if (status && base) nextWire.set(key, { ...base, ...status, stale: false })
      }
      this.wire = nextWire
      this.health = {
        platform: 'kimi-code', connected: true,
        detail: `${this.apiAvailable ? '官方实时状态' : '本地事件回放'} + Hooks · ${next.size} 个会话`,
        stale: !this.apiAvailable
      }
    } catch (error) {
      this.health = { platform: 'kimi-code', connected: false, detail: `读取失败：${error instanceof Error ? error.message : String(error)}`, stale: true }
    } finally {
      this.refreshing = false
    }
    this.notify()
  }

  ingest(payload: HookPayload) {
    const id = payload.session_id || payload.sessionId
    const event = payload.hook_event_name
    if (!id || !event) return
    const key = `kimi-code:${id}`
    if (!this.isDesktop(id)) return
    const previous = this.live.get(key) || this.history.get(id)
    const base: TaskItem = previous || {
      key, nativeId: id, platform: 'kimi-code', title: payload.session_title || '未命名 Kimi Code 会话',
      cwd: payload.cwd, light: 'green', reason: '空闲', updatedAt: Date.now(), archived: false, unread: false, stale: false, focused: false
    }
    let next = { ...base, title: payload.session_title || base.title, cwd: payload.cwd || base.cwd, stale: false }
    if (event === 'SessionHeartbeat') {
      const apiTask = this.apiAvailable ? this.apiTasks.get(key) : undefined
      const explicitApiIdle = apiTask?.mainTurnActive === false && apiTask.light === 'green'
      if (next.light !== 'green' && !explicitApiIdle) next.updatedAt = Date.now()
      this.live.set(key, next)
      this.notify()
      return
    }
    if (event === 'PermissionRequest' || (event === 'TaskStarted' && (payload.kind === 'question' || payload.task_kind === 'question'))) {
      next = { ...next, ...mapNativeStatus('kimi-code', 'pending'), updatedAt: Date.now() }
    } else if (event === 'StopFailure') {
      next = { ...next, ...mapNativeStatus('kimi-code', 'failed'), updatedAt: Date.now() }
    } else if (event === 'Stop' || event === 'Interrupt' || (event === 'SessionEnd' && next.light !== 'red')) {
      next = { ...next, ...mapNativeStatus('kimi-code', 'completed'), updatedAt: Date.now(), heartbeat: false }
    } else if (['TurnStarted', 'UserPromptSubmit', 'TaskStarted', 'PermissionResult'].includes(event)) {
      next = { ...next, ...mapNativeStatus('kimi-code', 'working'), updatedAt: Date.now(), heartbeat: true }
    }
    this.live.set(key, next)
    this.notify()
  }

  getProgress(id: string) {
    const entries = readFileSync(join(this.home, 'session_index.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean)
      .flatMap(line => { try { return [JSON.parse(line) as IndexEntry] } catch { return [] } })
    const entry = entries.find(item => item.sessionId === id)
    const file = entry && join(entry.sessionDir, 'agents', 'main', 'wire.jsonl')
    if (!file || !existsSync(file)) return { entries: [], notice: '这个会话没有可读取的本地进展记录。' }
    const records = readFileSync(file, 'utf8').split(/\r?\n/).flatMap(line => {
      try { return [JSON.parse(line) as Record<string, unknown>] } catch { return [] }
    })
    return parseKimiCodeProgress(records)
  }

  getConversation(id: string) {
    const entries = readFileSync(join(this.home, 'session_index.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean)
      .flatMap(line => { try { return [JSON.parse(line) as IndexEntry] } catch { return [] } })
    const entry = entries.find(item => item.sessionId === id)
    const file = entry && join(entry.sessionDir, 'agents', 'main', 'wire.jsonl')
    if (!file || !existsSync(file)) return []
    const records = readFileSync(file, 'utf8').split(/\r?\n/).flatMap(line => {
      try { return [JSON.parse(line) as Record<string, unknown>] } catch { return [] }
    })
    return parseConversation(records, 'kimi-code')
  }

  async rename(id: string, title: string) {
    await this.api.rename(id, title)
    await this.refresh()
  }

  async setArchived(id: string, archived: boolean) {
    await this.api.setArchived(id, archived)
    await this.refresh()
  }

  async cancelBackgroundTask(id: string, taskId: string) {
    const task = await this.api.getTask(id, taskId)
    if (isOwnBoardCommand(task.command) || task.status !== 'running') throw new Error('Work Pilot 不能终止自身进程或已结束的任务')
    await this.api.cancelTask(id, taskId)
    await this.refresh()
  }

  getTasks(now = Date.now()) {
    const baseMap = new Map([...this.history.values()].map(task => [task.key, task]))
    const keys = new Set<string>([
      ...baseMap.keys(),
      ...this.wire.keys(),
      ...this.live.keys(),
      ...(this.apiAvailable ? this.apiTasks.keys() : [])
    ])
    const tasks: TaskItem[] = []
    for (const key of keys) {
      if (this.nested.store.has(key)) continue
      const base = baseMap.get(key)
      const wire = this.wire.get(key)
      const live = this.live.get(key)
      const api = this.apiAvailable ? this.apiTasks.get(key) : undefined
      const wireSupersededByLive = Boolean(wire && live && live.light === 'green' && live.updatedAt >= wire.updatedAt)
      const effectiveWire = wireSupersededByLive ? undefined : wire

      let chosen: TaskItem | undefined
      if (api) {
        chosen = { ...base, ...api }
        if (api.light === 'red') {
          // Preserve API red state.
        } else if (api.mainTurnActive === true || (api.light === 'yellow' && (api.backgroundTasks?.length ?? 0) > 0)) {
          const newerRed = [live, effectiveWire]
            .filter((item): item is TaskItem => Boolean(item && item.light === 'red' && item.updatedAt >= api.updatedAt))
            .sort((a, b) => b.updatedAt - a.updatedAt)[0]
          if (newerRed) chosen = { ...chosen, ...newerRed, mainTurnActive: api.mainTurnActive }
        } else if (api.mainTurnActive === false && api.light === 'green') {
          const liveActive = Boolean(live && live.light !== 'green' && live.updatedAt > api.updatedAt && (live.light === 'red' || now - live.updatedAt <= HEARTBEAT_TIMEOUT_MS))
          if (liveActive && live) {
            chosen = { ...chosen, ...live }
          } else if (effectiveWire && effectiveWire.light === 'red' && effectiveWire.updatedAt >= api.updatedAt) {
            chosen = { ...chosen, ...effectiveWire }
          } else if (effectiveWire?.light === 'yellow') {
            chosen = { ...chosen, interrupted: true }
          }
        } else {
          const liveActive = Boolean(live && live.light !== 'green' && (live.light === 'red' || now - live.updatedAt <= HEARTBEAT_TIMEOUT_MS))
          const useWire = Boolean(effectiveWire && (
            effectiveWire.updatedAt >= api.updatedAt
            || (api.light === 'green' && effectiveWire.light !== 'green' && effectiveWire.updatedAt >= api.updatedAt - 5000)
          ))
          if (liveActive && live && (!useWire || !effectiveWire || live.updatedAt >= effectiveWire.updatedAt)) {
            chosen = { ...chosen, ...live }
          } else if (useWire && effectiveWire) {
            chosen = { ...chosen, ...effectiveWire }
          } else if (live && live.updatedAt >= api.updatedAt) {
            chosen = { ...chosen, ...live }
          }
        }
      } else if (effectiveWire && live) {
        chosen = live.updatedAt >= effectiveWire.updatedAt
          ? { ...base, ...effectiveWire, ...live }
          : { ...base, ...live, ...effectiveWire, heartbeat: undefined }
      } else if (live) {
        chosen = { ...base, ...live }
      } else if (effectiveWire) {
        chosen = { ...base, ...effectiveWire }
      } else {
        chosen = base
      }

      if (chosen) tasks.push(reconcileHeartbeat(chosen, now))
    }
    return tasks
  }
  getHealth() { return this.health }
  async stop() { clearInterval(this.timer) }
}
