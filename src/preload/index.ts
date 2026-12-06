import { contextBridge, ipcRenderer } from 'electron'
import type { BoardApi, BoardSnapshot, DockState, Settings, TodoSnapshot } from '../shared/types.ts'

function subscribe<T>(channel: string, callback: (value: T) => void) {
  const listener = (_event: Electron.IpcRendererEvent, value: T) => callback(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: BoardApi = {
  getSnapshot: () => ipcRenderer.invoke('snapshot:get'),
  getAppInfo: () => ipcRenderer.invoke('app:get-info'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  onSnapshot: callback => subscribe<BoardSnapshot>('snapshot:changed', callback),
  onSettings: callback => subscribe<Settings>('settings:changed', callback),
  onDockState: callback => subscribe<DockState>('dock:state', callback),
  refresh: () => ipcRenderer.invoke('snapshot:refresh'),
  updateSettings: patch => ipcRenderer.invoke('settings:update', patch),
  renameTask: (key, title) => ipcRenderer.invoke('task:rename', key, title),
  archiveTask: (key, archived) => ipcRenderer.invoke('task:archive', key, archived),
  toggleFocus: key => ipcRenderer.invoke('task:toggle-focus', key),
  cancelBackgroundTask: (key, taskId) => ipcRenderer.invoke('task:cancel-background', key, taskId),
  openTask: key => ipcRenderer.invoke('task:open', key),
  acknowledgeTask: (key, handled) => ipcRenderer.invoke('task:acknowledge', key, handled),
  getProgress: key => ipcRenderer.invoke('task:progress', key),
  getAiState: provider => ipcRenderer.invoke('ai:state', provider),
  connectAi: (provider, apiKey, baseUrl) => ipcRenderer.invoke('ai:connect', provider, apiKey, baseUrl),
  selectAiModel: (provider, model, baseUrl) => ipcRenderer.invoke('ai:select-model', provider, model, baseUrl),
  summarizeProgress: key => ipcRenderer.invoke('task:ai-summarize', key),
  showProgress: key => ipcRenderer.send('task:show-progress', key),
  closeProgress: () => ipcRenderer.send('progress:close'),
  getNotes: key => ipcRenderer.invoke('notes:get', key),
  createNote: (key, title) => ipcRenderer.invoke('notes:create', key, title),
  saveNote: (key, note) => ipcRenderer.invoke('notes:save', key, note),
  renameNote: (key, id, title) => ipcRenderer.invoke('notes:rename', key, id, title),
  deleteNote: (key, id) => ipcRenderer.invoke('notes:delete', key, id),
  activateNote: (key, id) => ipcRenderer.invoke('notes:activate', key, id),
  importNoteImage: (key, id) => ipcRenderer.invoke('notes:import-image', key, id),
  pasteNoteImage: (key, id) => ipcRenderer.invoke('notes:paste-image', key, id),
  shareNote: (key, id) => ipcRenderer.invoke('notes:share', key, id),
  backupNotes: nasPath => ipcRenderer.invoke('notes:backup', nasPath),
  showNotes: key => ipcRenderer.send('notes:show', key),
  closeNotes: () => ipcRenderer.send('notes:close'),
  getTodos: () => ipcRenderer.invoke('todos:get'),
  onTodos: callback => subscribe<TodoSnapshot>('todos:changed', callback),
  createTodo: title => ipcRenderer.invoke('todos:create', title),
  updateTodo: (key, title) => ipcRenderer.invoke('todos:update', key, title),
  finishTodo: key => ipcRenderer.invoke('todos:finish', key),
  deleteTodo: key => ipcRenderer.invoke('todos:delete', key),
  reorderTodos: keys => ipcRenderer.invoke('todos:reorder', keys),
  refreshTodos: () => ipcRenderer.invoke('todos:refresh'),
  handoffTask: (key, target) => ipcRenderer.invoke('task:handoff', key, target),
  installKimiHooks: () => ipcRenderer.invoke('kimi:install-hooks'),
  toggleClickThrough: () => ipcRenderer.invoke('window:toggle-click-through'),
  dockWindow: () => ipcRenderer.send('window:dock'),
  hideWindow: () => ipcRenderer.send('window:hide')
}

contextBridge.exposeInMainWorld('board', api)
