export type Platform = 'kimi-code' | 'workbuddy' | 'kimi-work' | 'deepseek-harness' | 'chatgpt-codex' | 'antigravity'
export const supportsNativeResume = (platform: Platform) => ['kimi-code', 'workbuddy', 'chatgpt-codex', 'antigravity'].includes(platform)
export type Light = 'red' | 'yellow' | 'green'
export type ThemeName = 'midnight' | 'yellow' | 'mint' | 'sky' | 'lavender' | 'rose' | 'custom'

export type BackgroundTask = { id: string; kind: string; description: string; status: string; command?: string }
export type ProgressEntry = { id: string; timestamp: number | null; summary: string; result?: string; files: string[] }
export type ProgressDay = { date: string | null; overview: string; completed: string[]; pending: string[]; suggestions: string[]; status: 'completed' | 'in-progress' | 'blocked'; files: string[] }
export type TaskProgress = { entries: ProgressEntry[]; days?: ProgressDay[]; notice?: string; ai?: { provider: string; model: string; generatedAt: number } }
export type ConversationTurn = { id: string; timestamp: number | null; user: string; assistant: string; files: string[] }
export type AiProvider = { id: string; name: string; kind: 'openai' | 'anthropic' | 'gemini'; baseUrl: string; docsUrl?: string }
export type AiModel = { id: string; name: string }
export type AiState = { provider: string; model: string; baseUrl?: string; hasKey: boolean; keyHint?: string; providers: AiProvider[]; models: AiModel[] }

export type TaskItem = {
  key: string
  nativeId: string
  platform: Platform
  title: string
  cwd?: string
  light: Light
  reason: string
  updatedAt: number
  archived: boolean
  unread: boolean
  stale: boolean
  focused?: boolean
  mainTurnActive?: boolean
  backgroundTasks?: BackgroundTask[]
  heartbeat?: boolean
  acknowledged?: boolean
  interrupted?: boolean
  url?: string
}

export type ConnectorHealth = { platform: Platform; connected: boolean; detail: string; stale: boolean }
export type WindowBounds = { x: number; y: number; width: number; height: number }
export type DockEdge = 'left' | 'right' | 'top' | 'bottom' | null
export type DockState = { collapsed: boolean; edge: DockEdge }

export type Settings = {
  opacity: number
  alwaysOnTop: boolean
  clickThrough: boolean
  autoStart: boolean
  bounds?: WindowBounds
  dockEdge: DockEdge
  theme: ThemeName
  customColor?: string
  focused: Record<string, boolean>
  kimiCodeOpenTarget: 'desktop' | 'cli'
  kimiCodeHome?: string
  workbuddyDb?: string
  kimiWorkStatusFile?: string
  dshHome?: string
  codexHome?: string
  platformMonitoring: Record<Platform, boolean>
  aliases: Record<string, string>
  archived: Record<string, boolean>
  overrides: Record<string, Light>
  dismissed: Record<string, number>
  aiProvider: string
  aiModel: string
  aiBaseUrl?: string
  nasPath?: string
  todoSplit: number
  todoSide: 'left' | 'right'
}

export type NoteFormat = 'markdown' | 'text'
export type NoteItem = { id: string; title: string; format: NoteFormat; content: string; fontSize: number; fontColor: string; createdAt: number; updatedAt: number; assetBase?: string }
export type NotesState = { notes: NoteItem[]; activeId?: string; nasPath: string }
export type NoteShare = { ok: boolean; message: string; path?: string; link?: string; shareText?: string }
export type BackupResult = { ok: boolean; message: string; copied: number }
export type BoardSnapshot = { tasks: TaskItem[]; health: ConnectorHealth[]; updatedAt: number }
export type AppInfo = { version: string }
export type TodoStatus = 'proceed' | 'finished'
export type TodoSyncStatus = 'synced' | 'pending' | 'error' | 'conflict'
export type TodoDeadline = { type: 'date' | 'datetime'; value: string }
export type TodoItem = {
  key: string
  remoteId?: string
  title: string
  description: string
  status: TodoStatus
  readonly: boolean
  source: 'wecom' | 'workpilot'
  updatedAt: number
  remoteUpdatedAt: number
  deadline?: TodoDeadline
  creatorName?: string
  order: number
  syncStatus: TodoSyncStatus
  pendingOperation?: 'create' | 'update' | 'finish' | 'delete'
  pendingTitle?: string
  error?: string
  deleted?: boolean
}
export type TodoSnapshot = {
  items: TodoItem[]
  sync: { status: 'synced' | 'pending' | 'error'; message: string; updatedAt: number }
}

export type BoardApi = {
  getSnapshot: () => Promise<BoardSnapshot>
  getAppInfo: () => Promise<AppInfo>
  getSettings: () => Promise<Settings>
  onSnapshot: (callback: (snapshot: BoardSnapshot) => void) => () => void
  onSettings: (callback: (settings: Settings) => void) => () => void
  onDockState: (callback: (state: DockState) => void) => () => void
  refresh: () => Promise<BoardSnapshot>
  updateSettings: (patch: Partial<Settings>) => Promise<Settings>
  renameTask: (key: string, title: string) => Promise<{ ok: boolean; message: string }>
  archiveTask: (key: string, archived: boolean) => Promise<{ ok: boolean; message: string }>
  toggleFocus: (key: string) => Promise<Settings>
  cancelBackgroundTask: (key: string, taskId: string) => Promise<{ ok: boolean; message: string }>
  openTask: (key: string) => Promise<{ ok: boolean; message: string }>
  acknowledgeTask: (key: string, handled: boolean) => Promise<{ ok: boolean; message: string }>
  getProgress: (key: string) => Promise<TaskProgress>
  getAiState: (provider?: string) => Promise<AiState>
  connectAi: (provider: string, apiKey: string, baseUrl?: string) => Promise<AiState>
  selectAiModel: (provider: string, model: string, baseUrl?: string) => Promise<AiState>
  summarizeProgress: (key: string) => Promise<TaskProgress>
  showProgress: (key: string) => void
  closeProgress: () => void
  installKimiHooks: () => Promise<{ ok: boolean; message: string }>
  toggleClickThrough: () => Promise<Settings>
  dockWindow: () => void
  hideWindow: () => void
  getNotes: (key: string) => Promise<NotesState>
  createNote: (key: string, title?: string) => Promise<NoteItem>
  saveNote: (key: string, note: NoteItem) => Promise<NoteItem>
  renameNote: (key: string, id: string, title: string) => Promise<NoteItem>
  deleteNote: (key: string, id: string) => Promise<{ ok: boolean }>
  activateNote: (key: string, id: string) => Promise<void>
  importNoteImage: (key: string, id: string) => Promise<{ ok: boolean; markdown: string; message: string }>
  pasteNoteImage: (key: string, id: string) => Promise<{ ok: boolean; markdown: string; message: string }>
  shareNote: (key: string, id: string) => Promise<NoteShare>
  backupNotes: (nasPath: string) => Promise<BackupResult>
  showNotes: (key: string) => void
  closeNotes: () => void
  getTodos: () => Promise<TodoSnapshot>
  onTodos: (callback: (snapshot: TodoSnapshot) => void) => () => void
  createTodo: (title: string) => Promise<TodoItem>
  updateTodo: (key: string, title: string) => Promise<TodoItem>
  finishTodo: (key: string) => Promise<TodoItem>
  deleteTodo: (key: string) => Promise<{ ok: boolean }>
  reorderTodos: (keys: string[]) => Promise<TodoSnapshot>
  refreshTodos: () => Promise<TodoSnapshot>
  handoffTask: (key: string, target: Platform) => Promise<{ ok: boolean; message: string; path?: string; link?: string; resume: boolean }>
}

declare global {
  interface Window { board: BoardApi }
}
