import { useMemo, useState } from 'react'
import type { TodoItem, TodoSnapshot } from '../../../shared/types.ts'

type Props = {
  snapshot: TodoSnapshot
  onCreate: (title: string) => Promise<TodoItem>
  onUpdate: (key: string, title: string) => Promise<TodoItem>
  onFinish: (key: string) => Promise<TodoItem>
  onDelete: (key: string) => Promise<{ ok: boolean }>
  onReorder: (keys: string[]) => Promise<TodoSnapshot>
}

export function WecomTodoPanel({ snapshot, onCreate, onUpdate, onFinish, onDelete, onReorder }: Props) {
  const [filter, setFilter] = useState<'all' | 'proceed' | 'finished'>('all')
  const [title, setTitle] = useState('')
  const [editingKey, setEditingKey] = useState<string>()
  const [editingTitle, setEditingTitle] = useState('')
  const [draggingKey, setDraggingKey] = useState<string>()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const items = useMemo(() => snapshot.items.filter(item => filter === 'all' || item.status === filter), [snapshot.items, filter])

  async function run(action: () => Promise<unknown>) {
    setBusy(true); setMessage('')
    try { await action() } catch (error) { setMessage(error instanceof Error ? error.message : String(error)) }
    finally { setBusy(false) }
  }

  async function create() {
    const clean = title.trim()
    if (!clean || busy) return
    await run(async () => { await onCreate(clean); setTitle('') })
  }

  async function saveEdit(key: string) {
    if (editingKey !== key) return
    const clean = editingTitle.trim()
    setEditingKey(undefined)
    if (!clean || busy) return
    await run(() => onUpdate(key, clean))
  }

  async function drop(targetKey: string) {
    if (!draggingKey || draggingKey === targetKey) return
    const keys = snapshot.items.map(item => item.key).filter(key => key !== draggingKey)
    const targetIndex = keys.indexOf(targetKey)
    keys.splice(targetIndex < 0 ? keys.length : targetIndex, 0, draggingKey)
    setDraggingKey(undefined)
    await run(() => onReorder(keys))
  }

  return <section className="todo-workspace" data-todo-panel>
    <div className="workspace-heading"><div><h2>日常待办</h2><small>本地记录 · 企业微信同步</small></div><span className={`todo-sync ${snapshot.sync.status}`} title={snapshot.sync.message}>{snapshot.sync.status === 'error' ? '同步异常' : snapshot.sync.status === 'pending' ? '同步中' : '已同步'}</span></div>
    <div className="todo-tabs" role="tablist" aria-label="待办状态">
      {(['all', 'proceed', 'finished'] as const).map(value => <button key={value} role="tab" data-filter={value} aria-selected={filter === value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)}>{value === 'all' ? `全部 ${snapshot.items.length}` : value === 'proceed' ? '进行中' : '已完成'}</button>)}
    </div>
    <input className="new-todo-input" aria-label="新建待办" placeholder="输入待办，按回车新建" value={title} disabled={busy} onChange={event => setTitle(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void create() }} />
    <div className="todo-list">
      {items.map(item => <article key={item.key} className={`todo-card ${item.readonly ? 'readonly' : 'twoway'} ${item.status === 'finished' ? 'completed' : ''} ${draggingKey === item.key ? 'dragging' : ''}`} data-todo-key={item.key} draggable={!busy && editingKey !== item.key} onDragStart={() => setDraggingKey(item.key)} onDragEnd={() => setDraggingKey(undefined)} onDragOver={event => event.preventDefault()} onDrop={() => void drop(item.key)} onDoubleClick={() => {
        if (item.readonly) return
        setEditingKey(item.key); setEditingTitle(item.title)
      }}>
        {!item.readonly && <button className="todo-complete" disabled={busy || item.status === 'finished'} aria-label={item.status === 'finished' ? '已完成' : `完成 ${item.title}`} title={item.status === 'finished' ? '已完成' : '标记完成'} onClick={event => { event.stopPropagation(); void run(() => onFinish(item.key)) }}>✓</button>}
        <div className="todo-card-body">
          <div className="todo-card-top"><span className={`todo-source ${item.readonly ? 'readonly' : 'twoway'}`}>{item.readonly ? '企业微信 · 只读' : 'Work Pilot · 双向'}</span><span className="todo-time">{item.deadline?.value || new Date(item.updatedAt).toLocaleDateString('zh-CN')}</span></div>
          {editingKey === item.key ? <input className="todo-edit-input" aria-label={`修改 ${item.title}`} value={editingTitle} autoFocus onChange={event => setEditingTitle(event.target.value)} onBlur={() => void saveEdit(item.key)} onKeyDown={event => {
            if (event.key === 'Enter') void saveEdit(item.key)
            if (event.key === 'Escape') { setEditingTitle(item.title); setEditingKey(undefined) }
          }} /> : <div className="todo-title">{item.title}</div>}
          <div className="todo-meta">{item.readonly ? '修改与完成请在企业微信操作' : item.pendingOperation ? '等待企业微信确认' : '可拖动排序 · 双击修改'}</div>
          {item.syncStatus === 'conflict' && <div className="todo-item-status conflict">同步冲突：本地内容已保留，请重新修改或删除</div>}
          {item.syncStatus === 'error' && <div className="todo-item-status error">{item.error || '同步失败，将保留本地内容'}</div>}
        </div>
        {!item.readonly && <button className="todo-delete" aria-label={`删除 ${item.title}`} title="删除" onClick={event => {
          event.stopPropagation()
          if (window.confirm(`确定删除待办“${item.title}”吗？`)) void run(() => onDelete(item.key))
        }}>×</button>}
      </article>)}
      {items.length === 0 && <div className="todo-empty">当前没有待办</div>}
    </div>
    {(message || snapshot.sync.status === 'error') && <div className="todo-message">{message || snapshot.sync.message}</div>}
    <footer className="todo-footer">{snapshot.sync.message}</footer>
  </section>
}
