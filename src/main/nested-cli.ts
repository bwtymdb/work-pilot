import { execFile } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, normalize } from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const agentProcessNames = new Set([
  'agy.exe', 'antigravity.exe', 'chatgpt.exe', 'codex.exe', 'kimi code.exe', 'kimi.exe', 'workbuddy.exe'
])

export type ProcessInfo = {
  pid: number
  parentPid: number
  name: string
  createdAt: number
  commandLine: string
}

export type CodexSessionMetadata = {
  id: string
  cwd?: string
  timestamp?: string
  source?: unknown
}

type KimiLock = {
  pid?: number
  startedAt?: number
  clientIdentity?: string
}

export class NestedSessionStore {
  private readonly keys = new Set<string>()

  constructor(private readonly filePath?: string) {
    if (!filePath || !existsSync(filePath)) return
    try {
      const saved = JSON.parse(readFileSync(filePath, 'utf8'))
      if (Array.isArray(saved.keys)) for (const key of saved.keys) {
        if (typeof key === 'string') this.keys.add(key)
      }
    } catch { /* A damaged cache must not hide sessions or stop the connectors. */ }
  }

  has(key: string) { return this.keys.has(key) }

  add(key: string) {
    if (this.keys.has(key)) return
    this.keys.add(key)
    if (!this.filePath) return
    mkdirSync(dirname(this.filePath), { recursive: true })
    const temp = `${this.filePath}.${process.pid}.tmp`
    writeFileSync(temp, JSON.stringify({ version: 1, keys: [...this.keys] }, null, 2), 'utf8')
    renameSync(temp, this.filePath)
  }
}

function processTime(value: unknown) {
  if (typeof value !== 'string') return 0
  const match = /^\/Date\((-?\d+)\)\/$/.exec(value)
  return match ? Number(match[1]) : Date.parse(value) || 0
}

async function readWindowsProcesses(): Promise<ProcessInfo[]> {
  if (process.platform !== 'win32') return []
  try {
    const script = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CreationDate,CommandLine | ConvertTo-Json -Depth 3 -Compress'
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8', windowsHide: true, timeout: 8000, maxBuffer: 32 * 1024 * 1024
    })
    const parsed = JSON.parse(stdout)
    const rows = Array.isArray(parsed) ? parsed : [parsed]
    return rows.flatMap(row => {
      const pid = Number(row?.ProcessId)
      if (!Number.isInteger(pid) || pid <= 0) return []
      return [{
        pid,
        parentPid: Number(row.ParentProcessId) || 0,
        name: String(row.Name || ''),
        createdAt: processTime(row.CreationDate),
        commandLine: String(row.CommandLine || '')
      }]
    })
  } catch {
    return []
  }
}

export function hasAgentAncestor(pid: number, processes: ProcessInfo[]) {
  const byPid = new Map(processes.map(item => [item.pid, item]))
  const visited = new Set<number>()
  let current = byPid.get(pid)
  while (current && current.parentPid > 0 && !visited.has(current.parentPid)) {
    visited.add(current.parentPid)
    const parent = byPid.get(current.parentPid)
    if (!parent) return false
    if (agentProcessNames.has(parent.name.toLowerCase())) return true
    current = parent
  }
  return false
}

function normalizedDirectory(value: string) {
  return normalize(value.trim().replace(/^"|"$/g, '')).replace(/[\\/]+$/, '').toLowerCase()
}

export function codexProcessDirectory(commandLine: string) {
  const match = /(?:^|\s)(?:-C|--cd)\s+(?:"([^"]+)"|(\S+))/i.exec(commandLine)
  return match?.[1] || match?.[2] || ''
}

export function codexResumeId(commandLine: string) {
  const match = /(?:^|\s)resume\s+"?([a-zA-Z0-9-]+)"?/i.exec(commandLine)
  return match?.[1] || ''
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function hasComposerEntry(value: unknown): boolean {
  if (typeof value === 'string') return value === 'kimi_code_composer'
  if (Array.isArray(value)) return value.some(hasComposerEntry)
  const record = asRecord(value)
  if (!record) return false
  return 'kimi_code_composer' in record
    || record.type === 'kimi_code_composer'
    || record.kind === 'kimi_code_composer'
    || record.name === 'kimi_code_composer'
}

function containerHasComposerMetadata(container: Record<string, unknown> | undefined): boolean {
  if (!container) return false
  if (hasComposerEntry(container.clientMetadata) || hasComposerEntry(container.client_metadata)) return true
  const origin = asRecord(container.origin)
  if (origin && (
    'kimi_code_composer' in origin
    || origin.source === 'kimi_code_composer'
    || origin.client === 'kimi_code_composer'
    || hasComposerEntry(origin.clientMetadata)
    || hasComposerEntry(origin.client_metadata)
  )) return true
  const metadata = asRecord(container.metadata)
  if (metadata && (
    'kimi_code_composer' in metadata
    || hasComposerEntry(metadata.clientMetadata)
    || hasComposerEntry(metadata.client_metadata)
  )) return true
  return false
}

function recordHasComposerMetadata(record: unknown): boolean {
  const root = asRecord(record)
  if (!root) return false
  const event = asRecord(root.event)
  const payload = asRecord(root.payload)
  const containers = [
    root,
    event,
    payload,
    asRecord(root.message),
    asRecord(root.metadata),
    asRecord(event?.payload),
    asRecord(event?.message),
    asRecord(payload?.event)
  ]
  return containers.some(containerHasComposerMetadata)
}

function lineHasComposerMetadata(line: string): boolean {
  if (!line.includes('kimi_code_composer')) return false
  try {
    return recordHasComposerMetadata(JSON.parse(line))
  } catch {
    return false
  }
}

function hasDesktopWireEvidence(wirePath: string): boolean {
  let fd: number | undefined
  try {
    fd = openSync(wirePath, 'r')
    const buffer = Buffer.allocUnsafe(64 * 1024)
    const decoder = new StringDecoder('utf8')
    let carry = ''
    while (true) {
      const bytesRead = readSync(fd, buffer, 0, buffer.length, null)
      if (bytesRead === 0) break
      carry += decoder.write(buffer.subarray(0, bytesRead))
      const lines = carry.split(/\r?\n/)
      carry = lines.pop() ?? ''
      for (const line of lines) {
        if (lineHasComposerMetadata(line)) return true
      }
    }
    carry += decoder.end()
    return Boolean(carry && lineHasComposerMetadata(carry))
  } catch {
    return false
  } finally {
    if (fd !== undefined) {
      try { closeSync(fd) } catch { /* ignore */ }
    }
  }
}

export function isDesktopKimiLock(lockPath: string, key: string, store = new NestedSessionStore(), wirePath?: string) {
  if (store.has(key)) return false
  if (existsSync(lockPath)) {
    try {
      const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as KimiLock
      if (lock.clientIdentity === 'kimi_code_desktop') return true
      if (lock.clientIdentity === 'kimi_code_cli') store.add(key)
      return false
    } catch { return false }
  }
  if (wirePath && existsSync(wirePath)) return hasDesktopWireEvidence(wirePath)
  return false
}

export function isDesktopCodexSession(metadata: CodexSessionMetadata, store = new NestedSessionStore()) {
  const key = `chatgpt-codex:${metadata.id}`
  if (store.has(key)) return false
  if (metadata.source === 'vscode') return true
  if (metadata.source !== undefined) store.add(key)
  return false
}

export class NestedCliDetector {
  private snapshot?: { at: number; value: Promise<ProcessInfo[]> }

  constructor(
    readonly store = new NestedSessionStore(),
    private readonly processProvider: () => Promise<ProcessInfo[]> = readWindowsProcesses
  ) {}

  private processes() {
    const now = Date.now()
    if (!this.snapshot || now - this.snapshot.at > 2000) {
      this.snapshot = { at: now, value: this.processProvider() }
    }
    return this.snapshot.value
  }

  async detectKimi(lockPath: string, key: string) {
    if (this.store.has(key)) return true
    if (!existsSync(lockPath)) return false
    try {
      const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as KimiLock
      if (lock.clientIdentity !== 'kimi_code_cli' || !lock.pid) return false
      const processes = await this.processes()
      const cli = processes.find(item => item.pid === lock.pid)
      if (!cli) return false
      if (lock.startedAt && cli.createdAt && Math.abs(lock.startedAt - cli.createdAt) > 5000) return false
      if (!hasAgentAncestor(cli.pid, processes)) return false
      this.store.add(key)
      return true
    } catch {
      return false
    }
  }

  async detectCodex(metadata: CodexSessionMetadata) {
    const key = `chatgpt-codex:${metadata.id}`
    if (this.store.has(key)) return true
    if (metadata.source !== 'cli' && metadata.source !== 'exec') return false
    const processes = await this.processes()
    const candidates = processes.filter(item => item.name.toLowerCase() === 'codex.exe' && hasAgentAncestor(item.pid, processes))
    if (!candidates.length) return false

    const resumed = candidates.filter(item => codexResumeId(item.commandLine) === metadata.id)
    const directory = metadata.cwd ? normalizedDirectory(metadata.cwd) : ''
    const sessionTime = Date.parse(metadata.timestamp || '')
    const startedWithSession = (item: ProcessInfo) => {
      if (!sessionTime || !item.createdAt) return false
      const delta = sessionTime - item.createdAt
      return delta >= -5000 && delta <= 10 * 60_000
    }
    const inDirectory = directory
      ? candidates.filter(item => startedWithSession(item) && codexProcessDirectory(item.commandLine) && normalizedDirectory(codexProcessDirectory(item.commandLine)) === directory)
      : []
    const unscoped = candidates.filter(item => !codexProcessDirectory(item.commandLine) && startedWithSession(item))
    const matched = resumed.length === 1 || (resumed.length === 0 && inDirectory.length === 1)
      || (resumed.length === 0 && inDirectory.length === 0 && candidates.length === 1 && unscoped.length === 1)
    if (!matched) return false
    this.store.add(key)
    return true
  }
}
