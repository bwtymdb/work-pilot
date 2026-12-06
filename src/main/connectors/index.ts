import { dirname, join } from 'node:path'
import { compareTasks, reconcileHeartbeat } from '../../shared/status.ts'
import type { BoardSnapshot, ConnectorHealth, Settings, TaskItem } from '../../shared/types.ts'
import { KimiCodeConnector } from './kimi-code.ts'
import { KimiWorkConnector } from './kimi-work.ts'
import { WorkBuddyConnector } from './workbuddy.ts'
import { DeepSeekHarnessConnector } from './deepseek-harness.ts'
import { CodexConnector } from './codex.ts'
import { AntigravityConnector } from './antigravity.ts'
import { StatusAlertScheduler } from '../../renderer/src/status-transitions.ts'
import { playNativeStatusSound } from '../sound.ts'
import { NestedCliDetector, NestedSessionStore } from '../nested-cli.ts'

type Connector = {
  start: () => Promise<void>
  refresh: () => Promise<void>
  stop: () => Promise<void>
  getTasks: () => TaskItem[]
  getHealth: () => ConnectorHealth
}

export class ConnectorHub {
  readonly kimiCode: KimiCodeConnector
  readonly workBuddy: WorkBuddyConnector
  readonly kimiWork: KimiWorkConnector
  readonly deepSeekHarness: DeepSeekHarnessConnector
  readonly codex: CodexConnector
  readonly antigravity: AntigravityConnector
  private readonly connectors: Connector[]
  private readonly started = new Set<Connector>()
  private syncQueue: Promise<void> = Promise.resolve()
  private readonly listeners = new Set<(snapshot: BoardSnapshot) => void>()
  private notifyTimer?: NodeJS.Timeout
  private heartbeatTimer?: NodeJS.Timeout
  private lastSnapshot: BoardSnapshot = { tasks: [], health: [], updatedAt: Date.now() }
  private readonly alerts: StatusAlertScheduler<TaskItem>

  constructor(private readonly getSettings: () => Settings, backupDirectory: string, onAlert?: (light: 'red' | 'green', task: TaskItem) => void, overrides: Partial<Record<import('../../shared/types.ts').Platform, Connector>> = {}, nestedSessionPath = join(dirname(backupDirectory), 'nested-sessions.json')) {
    this.alerts = new StatusAlertScheduler<TaskItem>((light, task) => {
      if (light === 'green' && task.interrupted) return
      playNativeStatusSound(light)
      onAlert?.(light, task)
    })
    const settings = getSettings()
    const home = settings.kimiCodeHome || `${process.env.USERPROFILE}/.kimi-code`
    const workbuddyDb = settings.workbuddyDb || `${process.env.USERPROFILE}/.workbuddy/workbuddy.db`
    const workFile = settings.kimiWorkStatusFile || `${process.env.APPDATA}/kimi-desktop/kimi-agent/conversation-statuses.json`
    const dshHome = settings.dshHome || process.env.DSH_HOME || `${process.env.USERPROFILE}/.dsh`
    const nested = new NestedCliDetector(new NestedSessionStore(nestedSessionPath))
    this.kimiCode = (overrides['kimi-code'] || new KimiCodeConnector(home, () => this.scheduleNotify(), nested)) as KimiCodeConnector
    this.workBuddy = (overrides.workbuddy || new WorkBuddyConnector(workbuddyDb, () => this.scheduleNotify(), backupDirectory)) as WorkBuddyConnector
    this.kimiWork = (overrides['kimi-work'] || new KimiWorkConnector(workFile, () => this.scheduleNotify())) as KimiWorkConnector
    this.deepSeekHarness = (overrides['deepseek-harness'] || new DeepSeekHarnessConnector(dshHome, () => this.scheduleNotify())) as DeepSeekHarnessConnector
    this.codex = (overrides['chatgpt-codex'] || new CodexConnector(settings.codexHome || `${process.env.USERPROFILE}/.codex`, () => this.scheduleNotify(), nested)) as CodexConnector
    this.antigravity = (overrides.antigravity || new AntigravityConnector(`${process.env.USERPROFILE}/.gemini/antigravity`, () => this.scheduleNotify())) as AntigravityConnector
    this.connectors = [this.kimiCode, this.workBuddy, this.kimiWork, this.deepSeekHarness, this.codex, this.antigravity]
  }

  async start() {
    await this.syncPlatforms()
    this.heartbeatTimer = setInterval(() => this.scheduleNotify(), 15_000)
    await this.emit()
  }

  syncPlatforms() {
    this.syncQueue = this.syncQueue.then(async () => {
      for (const connector of this.connectors) {
        const enabled = this.isEnabled(connector)
        try {
          if (enabled && !this.started.has(connector)) {
            await connector.start()
            this.started.add(connector)
          } else if (!enabled && this.started.has(connector)) {
            await connector.stop()
            this.started.delete(connector)
          }
        } catch (error) {
          console.error('Platform monitoring toggle failed:', error)
        }
      }
    })
    return this.syncQueue
  }

  private isEnabled(connector: Connector) {
    return this.getSettings().platformMonitoring?.[connector.getHealth().platform] !== false
  }

  private activeConnectors() {
    return this.connectors.filter(connector => this.isEnabled(connector))
  }

  subscribe(listener: (snapshot: BoardSnapshot) => void) {
    this.listeners.add(listener)
    listener(this.lastSnapshot)
    return () => { this.listeners.delete(listener) }
  }

  async refresh() {
    await Promise.allSettled(this.activeConnectors().map(connector => connector.refresh()))
    return this.emit()
  }

  async emit(): Promise<BoardSnapshot> {
    const settings = this.getSettings()
    const tasks = this.activeConnectors().flatMap(connector => connector.getTasks())
      .map(task => ({
        ...task,
        title: ['kimi-work', 'deepseek-harness', 'antigravity'].includes(task.platform) ? settings.aliases[task.key]?.trim() || task.title : task.title,
        focused: Boolean(settings.focused[task.key])
      }))
      .map(task => reconcileHeartbeat(task, Date.now()))
      .map(task => {
        const handledAt = settings.dismissed[task.key]
        return task.light === 'red' && handledAt && handledAt >= task.updatedAt
          ? { ...task, light: 'green' as const, reason: '已人工确认 / 空闲', acknowledged: true }
          : task
      })
      .sort(compareTasks)
    this.alerts.update(tasks)
    this.lastSnapshot = {
      tasks,
      health: this.connectors.map(connector => this.isEnabled(connector)
        ? connector.getHealth()
        : { platform: connector.getHealth().platform, connected: false, detail: '监控已关闭', stale: false }),
      updatedAt: Date.now()
    }
    for (const listener of this.listeners) listener(this.lastSnapshot)
    return this.lastSnapshot
  }

  async renameTask(key: string, title: string) {
    if (key.startsWith('kimi-code:')) await this.kimiCode.rename(key.slice(10), title)
    else if (key.startsWith('workbuddy:')) await this.workBuddy.rename(key.slice(10), title)
    else if (key.startsWith('kimi-work:') || key.startsWith('deepseek-harness:') || key.startsWith('antigravity:')) return
    else throw new Error('该平台不支持重命名')
  }

  async setArchived(key: string, archived: boolean) {
    if (key.startsWith('kimi-code:')) await this.kimiCode.setArchived(key.slice(10), archived)
    else if (key.startsWith('workbuddy:')) await this.workBuddy.setArchived(key.slice(10), archived)
    else throw new Error('该平台不支持归档')
  }

  async cancelBackgroundTask(key: string, taskId: string) {
    if (!key.startsWith('kimi-code:')) throw new Error('只有 Kimi Code 支持终止后台任务')
    await this.kimiCode.cancelBackgroundTask(key.slice(10), taskId)
  }

  getProgress(key: string) {
    if (!this.getTask(key)) throw new Error('任务已不存在，请刷新后重试')
    if (key.startsWith('kimi-code:')) return this.kimiCode.getProgress(key.slice(10))
    if (key.startsWith('workbuddy:')) return this.workBuddy.getProgress(key.slice(10))
    if (key.startsWith('kimi-work:')) return this.kimiWork.getProgress(key.slice(10))
    if (key.startsWith('deepseek-harness:')) return this.deepSeekHarness.getProgress(key.slice(17))
    if (key.startsWith('chatgpt-codex:')) return this.codex.getProgress(key.slice(14))
    if (key.startsWith('antigravity:')) return { entries: [], notice: 'Antigravity 暂不提供进展日志。' }
    throw new Error('该平台不支持进展日志')
  }

  getConversation(key: string) {
    if (!this.getTask(key)) throw new Error('任务已不存在，请刷新后重试')
    if (key.startsWith('kimi-code:')) return this.kimiCode.getConversation(key.slice(10))
    if (key.startsWith('workbuddy:')) return this.workBuddy.getConversation(key.slice(10))
    if (key.startsWith('kimi-work:')) return this.kimiWork.getConversation(key.slice(10))
    if (key.startsWith('deepseek-harness:')) return this.deepSeekHarness.getConversation(key.slice(17))
    if (key.startsWith('chatgpt-codex:')) return this.codex.getConversation(key.slice(14))
    if (key.startsWith('antigravity:')) return []
    throw new Error('该平台不支持会话进展分析')
  }

  getSnapshot() { return this.lastSnapshot }
  getTask(key: string) { return this.lastSnapshot.tasks.find(task => task.key === key) }

  private scheduleNotify() {
    clearTimeout(this.notifyTimer)
    this.notifyTimer = setTimeout(() => void this.emit(), 100)
  }

  async stop() {
    clearTimeout(this.notifyTimer)
    clearInterval(this.heartbeatTimer)
    this.alerts.clear()
    await this.syncQueue
    await Promise.allSettled([...this.started].map(connector => connector.stop()))
    this.started.clear()
  }
}
