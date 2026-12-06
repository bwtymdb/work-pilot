import { createRequire } from 'node:module'
import type { Platform, TaskItem } from '../shared/types.ts'

const { Notification } = createRequire(import.meta.url)('electron') as typeof import('electron')

type NotificationOptions = { title: string; body: string }
type NotificationLike = { show: () => void; on: (event: 'click', listener: () => void) => unknown }
type OpenTask = (task: TaskItem) => Promise<{ ok: boolean; message: string }>

const platformNames: Record<Platform, string> = {
  'kimi-code': 'Kimi Code',
  workbuddy: 'WorkBuddy',
  'kimi-work': 'Kimi Work',
  'deepseek-harness': 'DeepSeek Harness',
  'chatgpt-codex': 'ChatGPT Codex',
  antigravity: 'Antigravity'
}

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export class StatusNotificationService {
  constructor(
    private readonly openTask: OpenTask,
    private readonly showBoard: () => void,
    private readonly factory: (options: NotificationOptions) => NotificationLike = options => new Notification(options)
  ) {}

  show(task: TaskItem, light: 'red' | 'green') {
    try {
      const title = light === 'green' ? '任务完成' : '需要人工介入'
      const reason = light === 'green' ? '本轮已完成' : task.reason
      const notification = this.factory({ title, body: `${task.title}\n${platformNames[task.platform]} · ${reason}` })
      notification.on('click', () => {
        void this.openTask(task)
          .then(result => { if (!result.ok) this.reportError('无法打开任务', result.message) })
          .catch(error => this.reportError('无法打开任务', message(error)))
      })
      notification.show()
    } catch (error) {
      this.reportError('通知显示失败', message(error))
    }
  }

  private reportError(title: string, body: string) {
    try {
      this.showBoard()
      this.factory({ title, body }).show()
    } catch (error) {
      console.error('Status notification failed:', error)
    }
  }
}
