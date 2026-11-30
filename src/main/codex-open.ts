import { spawn, spawnSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'

const { shell } = createRequire(import.meta.url)('electron') as typeof import('electron')
type Opener = (url: string) => Promise<unknown> | unknown

export function validateTerminalCommand(command: string, cwd?: string) {
  if (cwd && (!existsSync(cwd) || !statSync(cwd).isDirectory())) return '项目目录不存在或不可访问。'
  const result = spawnSync('where.exe', [command], { stdio: 'ignore', windowsHide: true })
  if (result.error || result.status !== 0) return `未找到 ${command === 'codex' ? 'Codex CLI' : 'Kimi Code CLI'}，请先安装并配置 ${command} 命令。`
}

function launch(command: string, args: string[], cwd?: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { cwd, detached: true, stdio: 'ignore', windowsHide: true })
    child.once('error', reject)
    child.once('spawn', () => { child.unref(); resolve() })
  })
}

export async function spawnTerminal(commandLine: string, cwd?: string) {
  await launch('cmd.exe', ['/c', 'start', '', 'cmd.exe', '/k', commandLine], cwd)
}

export function codexNewTaskUrl(path: string) {
  const prompt = `请读取并接手以下交接文件：${path}`
  return `codex://threads/new?prompt=${encodeURIComponent(prompt)}&mode=work`
}

export async function openCodexSession(nativeId: string, _cwd?: string, open: Opener = url => shell.openExternal(url)) {
  if (!/^[a-zA-Z0-9-]+$/.test(nativeId)) return { ok: false, message: 'Codex 会话 ID 无效。' }
  try {
    await open(`codex://threads/${encodeURIComponent(nativeId)}`)
    return { ok: true, message: '已在 ChatGPT 桌面端的 Codex 中打开原任务。' }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) }
  }
}
