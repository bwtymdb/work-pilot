import { BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import type { DockEdge, Settings, TaskItem, WindowBounds } from '../shared/types.ts'


export class BoardWindow {
  readonly win: BrowserWindow
  private settings: Settings
  private applyingBounds = false
  private expandedBounds?: WindowBounds
  private hoverExpanded = false
  private outsideSince = 0
  private saveTimer?: NodeJS.Timeout
  private dockTimer?: NodeJS.Timeout
  private dockTasks: TaskItem[] = []
  private progressWindows = new Map<string, BrowserWindow>()
  private notesWindows = new Map<string, BrowserWindow>()

  constructor(settings: Settings, private readonly saveSettings: (patch: Partial<Settings>) => Settings, private readonly onSettings: (settings: Settings) => void) {
    this.settings = settings
    this.expandedBounds = settings.bounds
    this.win = new BrowserWindow({
      width: settings.bounds?.width ?? 960,
      height: settings.bounds?.height ?? 640,
      x: settings.bounds?.x,
      y: settings.bounds?.y,
      minWidth: 680,
      minHeight: 360,
      resizable: true,
      maximizable: false,
      frame: false,
      roundedCorners: false,
      hasShadow: false,
      show: false,
      opacity: settings.opacity,
      alwaysOnTop: settings.alwaysOnTop,
      transparent: true,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: join(__dirname, '../preload/index.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })
    this.win.setAlwaysOnTop(settings.alwaysOnTop, 'screen-saver')
    this.setClickThrough(settings.clickThrough)
    this.ensureVisible()
    this.win.once('ready-to-show', () => {
      if (this.settings.dockEdge) this.collapseToEdge()
      else this.win.show()
      this.broadcastDockState()
    })
    this.win.webContents.on('did-finish-load', () => this.broadcastDockState())
    this.win.on('moved', () => {
      if (this.applyingBounds) return
      this.scheduleSave()
      this.dockToNearestEdge()
    })
    this.win.on('resize', () => this.scheduleSave())
    this.dockTimer = setInterval(() => this.trackDockHover(), 120)
    if (process.env.ELECTRON_RENDERER_URL) this.win.loadURL(process.env.ELECTRON_RENDERER_URL)
    else this.win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  update(patch: Partial<Settings>) {
    this.settings = this.saveSettings(patch)
    if (patch.opacity !== undefined) this.win.setOpacity(this.settings.opacity)
    if (patch.alwaysOnTop !== undefined) this.win.setAlwaysOnTop(this.settings.alwaysOnTop, 'screen-saver')
    if (patch.clickThrough !== undefined) this.setClickThrough(this.settings.clickThrough)
    this.onSettings(this.settings)
    this.broadcastDockState()
    return this.settings
  }

  updateDockTasks(tasks: TaskItem[]) {
    this.dockTasks = tasks.filter(task => task.focused && !task.archived)
    if (this.isCollapsed()) this.collapseToEdge()
  }

  setClickThrough(enabled: boolean) {
    this.win.setIgnoreMouseEvents(enabled, { forward: enabled })
  }

  toggleClickThrough() { return this.update({ clickThrough: !this.settings.clickThrough }) }
  show() {
    if (this.settings.dockEdge && this.expandedBounds) {
      this.hoverExpanded = true
      this.win.setMinimumSize(340, 360)
      this.win.setBounds(this.expandedBounds)
      this.broadcastDockState()
    }
    this.win.show()
    this.win.focus()
  }
  hide() { this.win.hide() }
  openProgress(key: string) {
    const existing = this.progressWindows.get(key)
    if (existing && !existing.isDestroyed()) { existing.show(); existing.focus(); return }
    const win = new BrowserWindow({
      parent: this.win, modal: true, title: '任务进展', width: 760, height: 800,
      minWidth: 480, minHeight: 400, resizable: true, maximizable: true,
      autoHideMenuBar: true, show: false, backgroundColor: '#111820',
      webPreferences: {
        preload: join(__dirname, '../preload/index.cjs'), contextIsolation: true,
        nodeIntegration: false, sandbox: true
      }
    })
    this.progressWindows.set(key, win)
    win.on('closed', () => this.progressWindows.delete(key))
    win.once('ready-to-show', () => win.show())
    if (process.env.ELECTRON_RENDERER_URL) {
      const url = new URL(process.env.ELECTRON_RENDERER_URL)
      url.searchParams.set('progress', key)
      void win.loadURL(url.toString())
    } else void win.loadFile(join(__dirname, '../renderer/index.html'), { query: { progress: key } })
  }
  openNotes(key: string) {
    const existing = this.notesWindows.get(key)
    if (existing && !existing.isDestroyed()) { existing.show(); existing.focus(); return }
    const win = new BrowserWindow({
      parent: this.win, modal: false, title: '对话笔记', width: 1100, height: 760,
      minWidth: 640, minHeight: 450, resizable: true, maximizable: true,
      autoHideMenuBar: true, show: false, backgroundColor: '#111820',
      webPreferences: {
        preload: join(__dirname, '../preload/index.cjs'), contextIsolation: true,
        nodeIntegration: false, sandbox: true
      }
    })
    this.notesWindows.set(key, win)
    win.on('closed', () => this.notesWindows.delete(key))
    win.once('ready-to-show', () => win.show())
    if (process.env.ELECTRON_RENDERER_URL) {
      const url = new URL(process.env.ELECTRON_RENDERER_URL)
      url.searchParams.set('notes', key)
      void win.loadURL(url.toString())
    } else void win.loadFile(join(__dirname, '../renderer/index.html'), { query: { notes: key } })
  }
  broadcast(channel: string, payload: unknown) {
    if (!this.win.isDestroyed()) this.win.webContents.send(channel, payload)
  }
  broadcastAll(channel: string, payload: unknown) {
    const windows = [this.win, ...this.progressWindows.values(), ...this.notesWindows.values()]
    for (const win of windows) if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }

  private isCollapsed() { return Boolean(this.settings.dockEdge && !this.hoverExpanded) }

  private broadcastDockState() {
    this.broadcast('dock:state', { collapsed: this.isCollapsed(), edge: this.settings.dockEdge })
  }

  private scheduleSave() {
    if (this.applyingBounds || this.settings.dockEdge) return
    clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      if (this.settings.dockEdge) return
      this.expandedBounds = this.win.getBounds()
      this.settings = this.saveSettings({ bounds: this.expandedBounds })
    }, 250)
  }

  dockToNearestEdge() {
    const point = screen.getCursorScreenPoint()
    const area = screen.getDisplayNearestPoint(point).workArea
    const threshold = 24
    let edge: DockEdge = null
    if (Math.abs(point.x - area.x) <= threshold) edge = 'left'
    else if (Math.abs(point.x - area.x - area.width) <= threshold) edge = 'right'
    else if (Math.abs(point.y - area.y) <= threshold) edge = 'top'
    else if (Math.abs(point.y - area.y - area.height) <= threshold) edge = 'bottom'
    if (edge) this.dock(edge)
    else if (this.settings.dockEdge) {
      this.hoverExpanded = false
      this.update({ dockEdge: null })
    }
  }

  private dock(edge: Exclude<DockEdge, null>) {
    if (this.applyingBounds) return
    clearTimeout(this.saveTimer)
    if (this.win.isMaximized()) this.win.unmaximize()
    const normal = this.win.getNormalBounds()
    const area = screen.getDisplayMatching(normal).workArea
    this.expandedBounds = normal.width >= area.width * 0.9 && normal.height >= area.height * 0.9
      ? { x: area.x + area.width - 440, y: area.y + 60, width: 420, height: Math.min(640, area.height - 120) }
      : normal
    this.settings = this.saveSettings({ dockEdge: edge, bounds: this.expandedBounds })
    this.hoverExpanded = false
    this.collapseToEdge()
    this.broadcastDockState()
  }

  private collapseToEdge() {
    const edge = this.settings.dockEdge
    if (!edge || !this.expandedBounds) return
    const area = screen.getDisplayMatching(this.expandedBounds).workArea
    const count = this.dockTasks.length
    const rows = Math.max(1, Math.min(count, 8))
    const width = 184
    const height = Math.min(34 + rows * 26 + (count > 8 ? 24 : 8), Math.floor(area.height * 0.65))
    const centerX = this.expandedBounds.x + this.expandedBounds.width / 2
    const centerY = this.expandedBounds.y + this.expandedBounds.height / 2
    const x = edge === 'left' ? area.x : edge === 'right' ? area.x + area.width - width
      : Math.max(area.x, Math.min(centerX - width / 2, area.x + area.width - width))
    const y = edge === 'top' ? area.y : edge === 'bottom' ? area.y + area.height - height
      : Math.max(area.y, Math.min(centerY - height / 2, area.y + area.height - height))
    this.applyingBounds = true
    this.win.setMinimumSize(120, 60)
    this.win.setBounds({ x, y, width, height })
    this.applyingBounds = false
  }

  private trackDockHover() {
    if (!this.settings.dockEdge || this.win.isDestroyed()) return
    const point = screen.getCursorScreenPoint()
    const bounds = this.win.getBounds()
    const near = point.x >= bounds.x - 8 && point.x <= bounds.x + bounds.width + 8
      && point.y >= bounds.y - 8 && point.y <= bounds.y + bounds.height + 8
    if (near && !this.hoverExpanded) {
      this.hoverExpanded = true
      this.applyingBounds = true
      this.win.setMinimumSize(340, 360)
      if (this.expandedBounds) this.win.setBounds(this.expandedBounds)
      this.applyingBounds = false
      this.broadcastDockState()
    }
    if (this.hoverExpanded && !near) {
      if (!this.outsideSince) this.outsideSince = Date.now()
      if (Date.now() - this.outsideSince > 800) {
        this.hoverExpanded = false
        this.outsideSince = 0
        this.collapseToEdge()
        this.broadcastDockState()
      }
    } else this.outsideSince = 0
  }

  private ensureVisible() {
    const bounds = this.win.getBounds()
    const area = screen.getDisplayMatching(bounds).workArea
    if (bounds.x < area.x || bounds.y < area.y || bounds.x >= area.x + area.width || bounds.y >= area.y + area.height) {
      this.win.center()
    }
  }

  async destroy() {
    clearTimeout(this.saveTimer)
    clearInterval(this.dockTimer)
    if (!this.win.isDestroyed()) this.win.destroy()
  }
}
