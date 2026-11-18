import { compareTasks, reconcileHeartbeat } from '../../shared/status.ts'
import type { BoardSnapshot, ConnectorHealth, Settings, TaskItem } from '../../shared/types.ts'
import { KimiCodeConnector } from './kimi-code.ts'
import { KimiWorkConnector } from './kimi-work.ts'
import { WorkBuddyConnector } from './workbuddy.ts'
import { DeepSeekHarnessConnector } from './deepseek-harness.ts'
import { StatusAlertScheduler } from '../../renderer/src/status-transitions.ts'
import { playNativeStatusSound } from '../sound.ts'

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
  private readonly connectors: Connector[]
  private readonly listeners = new Set<(snapshot: BoardSnapshot) => void>()
  private notifyTimer?: NodeJS.Timeout
  private heartbeatTimer?: NodeJS.Timeout
  private lastSnapshot: BoardSnapshot = { tasks: [], health: [], updatedAt: Date.now() }
  private readonly alerts = new StatusAlertScheduler(playNativeStatusSound)

  constructor(private readonly getSettings: () => Settings, backupDirectory: string) {
    const settings = getSettings()
    const home = settings.kimiCodeHome || `${process.env.USERPROFILE}/.kimi-code`
    const workbuddyDb = settings.workbuddyDb || `${process.env.USERPROFILE}/.workbuddy/workbuddy.db`
    const workFile = settings.kimiWorkStatusFile || `${process.env.APPDATA}/kimi-desktop/kimi-agent/conversation-statuses.json`
    const dshHome = settings.dshHome || process.env.DSH_HOME || `${process.env.USERPROFILE}/.dsh`
    this.kimiCode = new KimiCodeConnector(home, () => this.scheduleNotify())
    this.workBuddy = new WorkBuddyConnector(workbuddyDb, () => this.scheduleNotify(), backupDirectory)
    this.kimiWork = new KimiWorkConnector(workFile, () => this.scheduleNotify())
    this.deepSeekHarness = new DeepSeekHarnessConnector(dshHome, () => this.scheduleNotify())
    this.connectors = [this.kimiCode, this.workBuddy, this.kimiWork, this.deepSeekHarness]
  }

  async start() {
    await Promise.allSettled(this.connectors.map(connector => connector.start()))
    this.heartbeatTimer = setInterval(() => this.scheduleNotify(), 15_000)
    await this.emit()
  }

  subscribe(listener: (snapshot: BoardSnapshot) => void) {
    this.listeners.add(listener)
    listener(this.lastSnapshot)
    return () => { this.listeners.delete(listener) }
  }

  async refresh() {
    await Promise.allSettled(this.connectors.map(connector => connector.refresh()))
    return this.emit()
  }

  async emit(): Promise<BoardSnapshot> {
    const settings = this.getSettings()
    const tasks = this.connectors.flatMap(connector => connector.getTasks())
      .map(task => ({
        ...task,
        title: ['kimi-work', 'deepseek-harness'].includes(task.platform) ? settings.aliases[task.key]?.trim() || task.title : task.title,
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
      health: this.connectors.map(connector => connector.getHealth()),
      updatedAt: Date.now()
    }
    for (const listener of this.listeners) listener(this.lastSnapshot)
    return this.lastSnapshot
  }

  async renameTask(key: string, title: string) {
    if (key.startsWith('kimi-code:')) await this.kimiCode.rename(key.slice(10), title)
    else if (key.startsWith('workbuddy:')) await this.workBuddy.rename(key.slice(10), title)
    else if (key.startsWith('kimi-work:') || key.startsWith('deepseek-harness:')) return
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
    throw new Error('该平台不支持进展日志')
  }

  getConversation(key: string) {
    if (!this.getTask(key)) throw new Error('任务已不存在，请刷新后重试')
    if (key.startsWith('kimi-code:')) return this.kimiCode.getConversation(key.slice(10))
    if (key.startsWith('workbuddy:')) return this.workBuddy.getConversation(key.slice(10))
    if (key.startsWith('kimi-work:')) return this.kimiWork.getConversation(key.slice(10))
    if (key.startsWith('deepseek-harness:')) return this.deepSeekHarness.getConversation(key.slice(17))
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
    await Promise.allSettled(this.connectors.map(connector => connector.stop()))
  }
}
