import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'

export function syncStartupShortcut(enabled: boolean) {
  if (process.platform !== 'win32') return
  const directory = join(process.env.APPDATA!, 'Microsoft/Windows/Start Menu/Programs/Startup')
  const link = join(directory, 'WorkPilot.lnk')
  const legacy = join(directory, 'AI Task Board.lnk')
  if (existsSync(legacy)) unlinkSync(legacy)
  if (!enabled) {
    if (existsSync(link)) unlinkSync(link)
    return
  }
  mkdirSync(directory, { recursive: true })
  const target = process.execPath.replaceAll("'", "''")
  const shortcut = link.replaceAll("'", "''")
  const script = `$shell=New-Object -ComObject WScript.Shell; $s=$shell.CreateShortcut('${shortcut}'); $s.TargetPath='${target}'; $s.WorkingDirectory='${dirname(target).replaceAll("'", "''")}'; $s.Save()`
  execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { windowsHide: true })
}
