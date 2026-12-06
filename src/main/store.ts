import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Settings } from '../shared/types.ts'
import { normalizeHexColor } from '../shared/theme.ts'

export const defaultSettings: Settings = {
  opacity: 0.9,
  alwaysOnTop: true,
  clickThrough: false,
  autoStart: false,
  dockEdge: null,
  theme: 'midnight',
  focused: {},
  kimiCodeOpenTarget: 'desktop',
  platformMonitoring: {
    'kimi-code': true,
    workbuddy: true,
    'kimi-work': true,
    'deepseek-harness': true,
    'chatgpt-codex': true,
    antigravity: true
  },
  todoSplit: 50,
  todoSide: 'left',
  aliases: {},
  archived: {},
  overrides: {},
  dismissed: {},
  aiProvider: 'moonshot',
  aiModel: '',
  nasPath: ''
}

export class LocalStore {
  private settings: Settings = { ...defaultSettings }

  constructor(private readonly filePath: string) {}

  load() {
    if (existsSync(this.filePath)) {
      try {
        const saved = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<Settings>
        this.settings = this.normalize({ ...defaultSettings, ...saved })
      } catch {
        copyFileSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`)
        this.settings = { ...defaultSettings }
      }
    }
    return this.settings
  }

  update(patch: Partial<Settings>) {
    this.settings = this.normalize({ ...this.settings, ...patch })
    this.save()
    return this.settings
  }

  private normalize(settings: Settings): Settings {
    const themeNames = ['midnight', 'yellow', 'mint', 'sky', 'lavender', 'rose', 'custom']
    const requestedTheme = themeNames.includes(settings.theme) ? settings.theme : 'midnight'
    const customColor = settings.customColor === undefined ? '#8fb5cc' : normalizeHexColor(settings.customColor)
    const theme = requestedTheme === 'custom' && settings.customColor !== undefined && !customColor ? 'midnight' : requestedTheme
    return {
      ...settings,
      opacity: Math.min(1, Math.max(0.3, Number(settings.opacity) || 0.9)),
      theme,
      customColor,
      focused: settings.focused ?? {},
      kimiCodeOpenTarget: settings.kimiCodeOpenTarget || 'desktop',
      platformMonitoring: { ...defaultSettings.platformMonitoring, ...(settings.platformMonitoring ?? {}) },
      todoSplit: Math.max(25, Math.min(75, Number(settings.todoSplit) || 50)),
      todoSide: settings.todoSide === 'right' ? 'right' : 'left',
      aliases: settings.aliases ?? {},
      archived: settings.archived ?? {},
      overrides: settings.overrides ?? {},
      dismissed: settings.dismissed ?? {}
    }
  }

  private save() {
    mkdirSync(dirname(this.filePath), { recursive: true })
    const temp = join(dirname(this.filePath), `settings-${process.pid}.tmp`)
    writeFileSync(temp, JSON.stringify(this.settings, null, 2), 'utf8')
    renameSync(temp, this.filePath)
  }
}
