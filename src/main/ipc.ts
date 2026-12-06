import { app, BrowserWindow, clipboard, dialog, ipcMain } from 'electron'
import type { Settings } from '../shared/types.ts'
import type { ConnectorHub } from './connectors/index.ts'
import type { BoardWindow } from './window.ts'
import { openTask } from './open-target.ts'
import { installKimiCodeHooks } from './kimi-hooks.ts'
import type { AiService } from './ai-service.ts'
import type { AiSummaryService } from './ai-summary.ts'
import type { NotesStore } from './notes-store.ts'
import type { NotesBackup } from './notes-backup.ts'
import type { HandoffService } from './handoff.ts'
import type { TodoSyncService } from './todo-sync.ts'

export type IpcContext = {
  hub: ConnectorHub
  board: BoardWindow
  getSettings: () => Settings
  updateSettings: (patch: Partial<Settings>) => Settings
  installHooks: () => { ok: boolean; message: string }
  ai: AiService
  aiSummary: AiSummaryService
  notesStore: NotesStore
  notesBackup: NotesBackup
  handoff: HandoffService
  todos: TodoSyncService
}

export function registerIpc(context: IpcContext) {
  const { hub, board, getSettings, updateSettings, ai, aiSummary, notesStore, notesBackup, handoff, todos } = context
  ipcMain.handle('snapshot:get', () => hub.getSnapshot())
  ipcMain.handle('app:get-info', () => ({ version: app.getVersion() }))
  ipcMain.handle('snapshot:refresh', () => hub.refresh())
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:update', (event, patch: Partial<Settings>) => {
    const allowed: Partial<Settings> = {}
    for (const key of ['opacity', 'alwaysOnTop', 'clickThrough', 'autoStart', 'theme', 'customColor', 'kimiCodeOpenTarget', 'kimiCodeHome', 'workbuddyDb', 'kimiWorkStatusFile', 'dshHome', 'codexHome', 'platformMonitoring', 'todoSplit', 'todoSide'] as const) {
      if (key in patch) Object.assign(allowed, { [key]: patch[key] })
    }
    return updateSettings(allowed)
  })
  ipcMain.handle('task:rename', async (event, key: string, title: string) => {
    if (typeof title !== 'string' || !title.trim() || title.length > 200) return { ok: false, message: '标题不能为空且不能超过 200 字。' }
    if (key.startsWith('kimi-work:') || key.startsWith('deepseek-harness:') || key.startsWith('antigravity:')) {
      updateSettings({ aliases: { ...getSettings().aliases, [key]: title.trim() } })
      return { ok: true, message: 'Work Pilot 别名已更新，不会影响原平台会话标题。' }
    }
    await hub.renameTask(key, title.trim())
    return { ok: true, message: '已在 Work Pilot 和原平台同步重命名。' }
  })
  ipcMain.handle('task:archive', async (event, key: string, archived: boolean) => {
    await hub.setArchived(key, archived)
    return { ok: true, message: archived ? '已在原平台归档。' : '已在原平台恢复。' }
  })
  ipcMain.handle('task:toggle-focus', (event, key: string) => {
    const focused = { ...getSettings().focused }
    if (focused[key]) delete focused[key]
    else focused[key] = true
    return updateSettings({ focused })
  })
  ipcMain.handle('task:acknowledge', async (event, key: string, handled: boolean) => {
    const task = hub.getTask(key)
    if (!task) return { ok: false, message: '任务已不存在，请刷新后重试。' }
    const dismissed = { ...getSettings().dismissed }
    if (handled) dismissed[key] = task.updatedAt
    else delete dismissed[key]
    updateSettings({ dismissed })
    await hub.emit()
    return { ok: true, message: handled ? '已确认当前问题，后续出现新变化会重新提醒。' : '已恢复当前问题的提醒。' }
  })
  ipcMain.handle('task:cancel-background', async (event, key: string, taskId: string) => {
    await hub.cancelBackgroundTask(key, taskId)
    return { ok: true, message: '已终止指定的后台任务。' }
  })
  ipcMain.handle('ai:state', (event, provider?: string) => ai.getState(provider))
  ipcMain.handle('ai:connect', (event, provider: string, apiKey: string, baseUrl?: string) => ai.connect(provider, apiKey, baseUrl))
  ipcMain.handle('ai:select-model', (event, provider: string, model: string, baseUrl?: string) => ai.selectModel(provider, model, baseUrl))
  ipcMain.handle('task:ai-summarize', (event, key: string) => aiSummary.summarize(key))
  ipcMain.handle('task:progress', (event, key: string) => aiSummary.getProgress(key))
  ipcMain.on('task:show-progress', (event, key: string) => {
    if (hub.getTask(key)) board.openProgress(key)
  })
  ipcMain.on('progress:close', event => BrowserWindow.fromWebContents(event.sender)?.close())
  ipcMain.handle('notes:get', (event, key: string) => ({
    notes: notesStore.list(key), activeId: notesStore.activeId(key), nasPath: getSettings().nasPath || ''
  }))
  ipcMain.handle('notes:create', (event, key: string, title?: string) => notesStore.create(key, title))
  ipcMain.handle('notes:save', (event, key: string, note: Parameters<NotesStore['saveContent']>[1]) => notesStore.saveContent(key, note))
  ipcMain.handle('notes:rename', (event, key: string, id: string, title: string) => notesStore.rename(key, id, title))
  ipcMain.handle('notes:delete', async (event, key: string, id: string) => {
    await notesStore.delete(key, id)
    return { ok: true }
  })
  ipcMain.handle('notes:activate', (event, key: string, id: string) => notesStore.activate(key, id))
  ipcMain.handle('notes:import-image', async (event, key: string, id: string) => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }]
    })
    if (result.canceled || !result.filePaths[0]) return { ok: false, markdown: '', message: '未选择图片。' }
    return { ok: true, markdown: notesStore.importImage(key, id, result.filePaths[0]), message: '图片已保存到笔记目录。' }
  })
  ipcMain.handle('notes:paste-image', async (event, key: string, id: string) => {
    const items = await clipboard.read()
    for (const item of items) {
      const type = item.types.find(type => /^image\/(png|jpeg|gif|webp|bmp)$/i.test(type))
      if (!type) continue
      const blob = await item.getType(type)
      if (!('arrayBuffer' in blob)) continue
      const extension = type.toLowerCase() === 'image/jpeg' ? 'jpg' : type.slice(type.indexOf('/') + 1).toLowerCase()
      const markdown = notesStore.importImageContent(key, id, Buffer.from(await blob.arrayBuffer()), extension)
      return { ok: true, markdown, message: '剪贴板图片已保存到笔记目录。' }
    }
    return { ok: false, markdown: '', message: '剪贴板中没有图片。' }
  })
  ipcMain.handle('notes:share', (event, key: string, id: string) => notesStore.share(key, id))
  ipcMain.handle('notes:backup', async (event, nasPath: string) => {
    updateSettings({ nasPath })
    return notesBackup.backup(nasPath)
  })
  ipcMain.on('notes:show', (event, key: string) => {
    if (hub.getTask(key)) board.openNotes(key)
  })
  ipcMain.on('notes:close', event => BrowserWindow.fromWebContents(event.sender)?.close())
  ipcMain.handle('todos:get', () => todos.getSnapshot())
  ipcMain.handle('todos:refresh', () => todos.refresh())
  ipcMain.handle('todos:create', (event, title: string) => todos.create(title))
  ipcMain.handle('todos:update', (event, key: string, title: string) => todos.update(key, title))
  ipcMain.handle('todos:finish', (event, key: string) => todos.finish(key))
  ipcMain.handle('todos:delete', (event, key: string) => todos.delete(key))
  ipcMain.handle('todos:reorder', (event, keys: string[]) => todos.reorder(keys))
  ipcMain.handle('task:handoff', async (event, key: string, target: Parameters<HandoffService['createHandoff']>[1]) => {
    if (!hub.getTask(key)) return { ok: false, message: '任务已不存在，请刷新后重试。', resume: false }
    return handoff.createHandoff(key, target)
  })
  ipcMain.handle('task:open', async (event, key: string) => {
    const task = hub.getTask(key)
    if (!task) return { ok: false, message: '任务已不存在，请刷新后重试。' }
    return openTask(task, getSettings().kimiCodeOpenTarget)
  })
  ipcMain.handle('kimi:install-hooks', () => context.installHooks())
  ipcMain.handle('window:toggle-click-through', () => board.toggleClickThrough())
  ipcMain.on('window:dock', () => board.dockToNearestEdge())
  ipcMain.on('window:hide', () => board.hide())
}

export function hookInstaller(hub: ConnectorHub, reporterPath: string, connectionPath: string) {
  return () => installKimiCodeHooks(hub.kimiCode.home, reporterPath, connectionPath)
}
