import { closeSync, openSync, readSync, statSync } from 'node:fs'
import type { Light } from '../../shared/types.ts'

export type WireStatus = { light: Light; reason: string; updatedAt: number }
type WireRecord = {
  type?: string
  reason?: string
  time?: number
  timestamp?: number | string
  event?: { type?: string; reason?: string; time?: number; timestamp?: number | string }
}

function parseTimestamp(value: unknown) {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : 0
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
  }
  return 0
}

function recordTime(record: WireRecord) {
  return parseTimestamp(record.time)
    || parseTimestamp(record.timestamp)
    || parseTimestamp(record.event?.time)
    || parseTimestamp(record.event?.timestamp)
}

export function parseWireEvents(records: WireRecord[]): Omit<WireStatus, 'updatedAt'> {
  let light: Light = 'green'
  let reason = '本轮完成 / 空闲'
  for (const record of records) {
    const type = record.event?.type || record.type || ''
    if (type === 'agent.turn.started' || ['step.begin', 'tool.call', 'tool.result', 'content.part', 'llm.request'].includes(type)) {
      light = 'yellow'
      reason = '进行中'
    } else if (type === 'turn.ended' || type === 'step.end') {
      const failed = record.reason === 'failed' || record.event?.reason === 'failed'
      light = failed ? 'red' : 'green'
      reason = failed ? '执行失败，需检查' : '本轮完成 / 空闲'
    } else if (/permission\.request|interaction\.request|question\.request/i.test(type)) {
      light = 'red'
      reason = '需要确认或处理'
    } else if (/permission\.(result|response)|interaction\.(result|response)|question\.(result|response)/i.test(type)) {
      light = 'yellow'
      reason = '进行中'
    }
  }
  return { light, reason }
}

export function readWireStatus(filePath: string): WireStatus | undefined {
  try {
    const stat = statSync(filePath)
    const size = stat.size
    const length = Math.min(size, 2 * 1024 * 1024)
    const buffer = Buffer.alloc(length)
    const fd = openSync(filePath, 'r')
    try { readSync(fd, buffer, 0, length, Math.max(0, size - length)) } finally { closeSync(fd) }
    const records = buffer.toString('utf8').split(/\r?\n/).flatMap(line => {
      try { return [JSON.parse(line) as WireRecord] } catch { return [] }
    })
    if (!records.length) return undefined
    const latestEventTime = records.reduce((latest, record) => Math.max(latest, recordTime(record)), 0)
    return { ...parseWireEvents(records), updatedAt: latestEventTime || stat.mtimeMs }
  } catch {
    return undefined
  }
}
