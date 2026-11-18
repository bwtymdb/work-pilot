import { spawn } from 'node:child_process'
import { join } from 'node:path'
import type { Light } from '../shared/types.ts'

export function soundPlayerArguments(filePath: string) {
  const escaped = filePath.replaceAll("'", "''")
  return ['-NoProfile', '-Command', `$player = New-Object System.Media.SoundPlayer('${escaped}'); $player.PlaySync()`]
}

export function playNativeStatusSound(light: Exclude<Light, 'yellow'>) {
  const resources = process.env.ELECTRON_RENDERER_URL ? join(process.cwd(), 'resources') : process.resourcesPath
  const filePath = join(resources, light === 'green' ? 'completion.wav' : 'alert.wav')
  spawn('powershell.exe', soundPlayerArguments(filePath), { windowsHide: true, stdio: 'ignore' }).unref()
}
