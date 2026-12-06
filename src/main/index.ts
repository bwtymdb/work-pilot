import { app, globalShortcut, Menu, nativeImage, Tray } from 'electron'
import { join } from 'node:path'
import { LocalStore } from './store.ts'
import { ConnectorHub } from './connectors/index.ts'
import { BoardWindow } from './window.ts'
import { HookEventServer } from './event-server.ts'
import { hookInstaller, registerIpc } from './ipc.ts'
import type { Settings } from '../shared/types.ts'
import { AiService } from './ai-service.ts'
import { AiSummaryService } from './ai-summary.ts'
import { NotesStore } from './notes-store.ts'
import { NotesBackup } from './notes-backup.ts'
import { HandoffService } from './handoff.ts'
import { syncStartupShortcut } from './startup-shortcut.ts'
import { StatusNotificationService } from './notifications.ts'
import { openTask } from './open-target.ts'
import { TodoStore } from './todo-store.ts'
import { TodoSyncService } from './todo-sync.ts'
import { WecomTodoClient } from './wecom-todo-client.ts'

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

let board: BoardWindow | undefined
let hub: ConnectorHub | undefined
let todos: TodoSyncService | undefined
let aiSummary: AiSummaryService | undefined
let hookServer: HookEventServer | undefined
let tray: Tray | undefined
let quitting = false

const singleInstance = app.requestSingleInstanceLock()
if (!singleInstance) app.quit()
else {
  app.on('second-instance', () => board?.show())
  app.whenReady().then(async () => {
    const store = new LocalStore(join(app.getPath('userData'), 'settings.json'))
    let settings = store.load()
    const syncAutoStart = (enabled: boolean) => {
      app.setLoginItemSettings({ openAtLogin: enabled })
      syncStartupShortcut(enabled)
    }
    syncAutoStart(settings.autoStart)
    const saveSettings = (patch: Partial<Settings>) => {
      settings = store.update(patch)
      if (patch.autoStart !== undefined) syncAutoStart(settings.autoStart)
      return settings
    }
    const notifications = new StatusNotificationService(task => openTask(task, settings.kimiCodeOpenTarget), () => board?.show())
    hub = new ConnectorHub(() => settings, join(app.getPath('userData'), 'backups'), (_light, task) => notifications.show(task, _light))
    const ai = new AiService({
      credentialPath: join(app.getPath('userData'), 'ai-credentials.json'),
      catalogPath: app.isPackaged ? join(process.resourcesPath, 'providers.json') : join(process.cwd(), 'resources', 'providers.json'),
      catalogUrl: 'https://raw.githubusercontent.com/bwtymdb/work-pilot/main/resources/providers.json',
      getSettings: () => settings, updateSettings: saveSettings
    })
    aiSummary = new AiSummaryService(ai, hub, join(app.getPath('userData'), 'ai-summaries.json'))
    const notesStore = new NotesStore(join(app.getPath('userData'), 'notes'))
    const notesBackup = new NotesBackup(join(app.getPath('userData'), 'notes'), app.getPath('userData'), () => settings)
    const handoff = new HandoffService(hub, join(app.getPath('userData'), 'handoffs'), notesStore)
    const todoStore = new TodoStore(join(app.getPath('userData'), 'wecom-todos.json'))
    todos = new TodoSyncService(todoStore, new WecomTodoClient(), () => board?.broadcastAll('todos:changed', todos!.getSnapshot()))
    hookServer = new HookEventServer(hub.kimiCode, join(app.getPath('userData'), 'hook-connection.json'))
    let hookRunning = false
    const syncKimiHook = async () => {
      const enabled = settings.platformMonitoring['kimi-code'] !== false
      if (enabled && !hookRunning) {
        await hookServer!.start()
        hookRunning = true
      } else if (!enabled && hookRunning) {
        await hookServer!.stop()
        hookRunning = false
      }
    }
    const onSettings = (next: Settings) => {
      settings = next
      board?.broadcastAll('settings:changed', next)
      void Promise.all([hub!.syncPlatforms(), syncKimiHook()])
        .then(() => hub!.emit())
        .catch(error => console.error('Settings synchronization failed:', error))
    }
    board = new BoardWindow(settings, saveSettings, onSettings)
    board.win.on('close', event => {
      if (!quitting) { event.preventDefault(); board?.hide() }
    })
    await syncKimiHook().catch(error => console.error('Hook server failed:', error instanceof Error ? error.message : error))
    registerIpc({
      hub, board, ai, aiSummary, notesStore, notesBackup, handoff, todos, getSettings: () => settings,
      updateSettings: patch => board!.update(patch),
      installHooks: hookInstaller(
        hub,
        app.isPackaged ? join(process.resourcesPath, 'hook-reporter.cjs') : join(process.cwd(), 'resources', 'hook-reporter.cjs'),
        join(app.getPath('userData'), 'hook-connection.json')
      )
    })
    hub.subscribe(snapshot => {
      board?.broadcast('snapshot:changed', snapshot)
      board?.updateDockTasks(snapshot.tasks)
    })
    await hub.start()
    await todos.start().catch(error => console.error('WeCom todo startup failed:', error instanceof Error ? error.message : error))
    aiSummary.start()

    const iconPath = app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(process.cwd(), 'resources', 'icon.png')
    tray = new Tray(nativeImage.createFromPath(iconPath))
    tray.setToolTip('Work Pilot · Ctrl+Alt+Space 切换穿透')
    tray.on('click', () => board?.show())
    const rebuildTray = () => tray?.setContextMenu(Menu.buildFromTemplate([
      { label: '打开 Work Pilot', click: () => board?.show() },
      { label: settings.clickThrough ? '关闭鼠标穿透' : '开启鼠标穿透', click: () => { board?.toggleClickThrough(); rebuildTray() } },
      { type: 'separator' },
      { label: '退出', click: () => { quitting = true; app.quit() } }
    ]))
    rebuildTray()
    board.win.on('show', rebuildTray)
    globalShortcut.register('Control+Alt+Space', () => { board?.toggleClickThrough(); rebuildTray() })
  }).catch(error => console.error('Startup failed:', error))

  app.on('activate', () => board?.show())
  app.on('window-all-closed', () => {})
  app.on('before-quit', () => {
    quitting = true
    globalShortcut.unregisterAll()
    aiSummary?.stop()
    void hookServer?.stop()
    void todos?.stop()
    void hub?.stop()
  })
  app.on('will-quit', () => tray?.destroy())
}
