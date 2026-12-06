import { createRequire } from 'node:module'
const { app } = createRequire(import.meta.url)('electron') as typeof import('electron')
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { TaskItem } from '../shared/types.ts'

type ScriptResult = { code: number | null; error: string }
type Options = {
  exists?: (path: string) => boolean
  launch?: (executable: string) => void
  runScript?: (script: string, title: string) => Promise<ScriptResult>
}

async function runPowerShellTitleScript(script: string, title: string): Promise<ScriptResult> {
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Title', title], { windowsHide: true })
    let error = ''
    ps.stderr.on('data', chunk => { error += chunk.toString() })
    ps.on('error', reject)
    ps.on('close', code => resolve({ code, error: error.trim() }))
    setTimeout(() => {
      ps.kill()
      resolve({ code: 1, error: 'Antigravity 桌面端会话定位超时，请重试。' })
    }, 12_000).unref()
  })
}

export async function openAntigravitySession(task: TaskItem, options: Options = {}) {
  if (!/^[\w-]+$/.test(task.nativeId)) return { ok: false, message: 'Antigravity 会话 ID 无效。' }
  const exists = options.exists || existsSync
  const executable = join(process.env.LOCALAPPDATA || '', 'Programs', 'Antigravity', 'Antigravity.exe')
  if (!exists(executable)) return { ok: false, message: '未找到 Antigravity 安装路径。' }
  try {
    if (options.launch) options.launch(executable)
    else {
      const child = spawn(executable, [], { detached: true, stdio: 'ignore', windowsHide: true })
      child.unref()
    }
    const script = app?.isPackaged
      ? join(process.resourcesPath, 'open-antigravity-session.ps1')
      : join(process.cwd(), 'resources', 'open-antigravity-session.ps1')
    const run = options.runScript || runPowerShellTitleScript
    const result = await run(script, task.title)
    if (result.code !== 0) return { ok: false, message: result.error || '未能在 Antigravity 桌面端定位原对话。' }
    return { ok: true, message: '已在 Antigravity 桌面端打开原对话。' }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
