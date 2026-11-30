import type { Light, TaskItem } from '../../shared/types.ts'

export function changedAlertLights(previous: ReadonlyMap<string, Light>, tasks: Pick<TaskItem, 'key' | 'light'>[]) {
  return tasks.flatMap(task => {
    const before = previous.get(task.key)
    return before === 'yellow' && task.light !== 'yellow' ? [task.light] : []
  })
}

type PendingAlert = { light: Exclude<Light, 'yellow'>; timer: ReturnType<typeof setTimeout> }

export class StatusAlertScheduler<T extends Pick<TaskItem, 'key' | 'light' | 'stale'> = Pick<TaskItem, 'key' | 'light' | 'stale'>> {
  private previous = new Map<string, Light>()
  private latest = new Map<string, Light>()
  private pending = new Map<string, PendingAlert>()

  constructor(private readonly play: (light: 'red' | 'green', task: T) => void, private readonly greenDelay = 8000, private readonly redDelay = 2000) {}

  update(tasks: T[]) {
    this.latest = new Map(tasks.map(task => [task.key, task.light]))
    for (const [key, alert] of this.pending) {
      if (this.latest.get(key) !== alert.light) {
        clearTimeout(alert.timer)
        this.pending.delete(key)
      }
    }
    for (const task of tasks) {
      if (this.previous.get(task.key) !== 'yellow' || task.light === 'yellow' || (task.light === 'green' && task.stale) || this.pending.has(task.key)) continue
      const light = task.light
      const timer = setTimeout(() => {
        this.pending.delete(task.key)
        if (this.latest.get(task.key) === light) this.play(light, task)
      }, light === 'green' ? this.greenDelay : this.redDelay)
      this.pending.set(task.key, { light, timer })
    }
    this.previous = new Map(tasks.map(task => [task.key, task.light]))
  }

  clear() {
    for (const alert of this.pending.values()) clearTimeout(alert.timer)
    this.pending.clear()
  }
}
