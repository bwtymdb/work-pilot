import { Fragment, useEffect, useRef, useState } from 'react'
import type { ClipboardEvent } from 'react'
import type { NoteItem } from '../../../shared/types.ts'

function inlineMarkup(text: string) {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g).map((part, index) => {
    const bold = part.match(/^\*\*([^*]+)\*\*$/)
    if (bold) return <strong key={index}>{bold[1]}</strong>
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
    if (link && /^(https?|file):/i.test(link[2])) return <a key={index} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>
    return <Fragment key={index}>{part}</Fragment>
  })
}

function assetUrl(note: NoteItem, source: string) {
  if (/^(https?|file|data):/i.test(source)) return source
  const encoded = source.split('/').map(part => encodeURIComponent(part)).join('/')
  return new URL(encoded, note.assetBase).href
}

function PreviewImage({ note, source, alt }: { note: NoteItem; source: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <div className="image-error" role="img" aria-label={`图片无法读取：${alt}`}>图片无法读取：{alt || source}</div>
  return <figure><img src={assetUrl(note, source)} alt={alt} onError={() => setFailed(true)} /><figcaption>{alt}</figcaption></figure>
}

export function MarkdownPreview({ note }: { note: NoteItem }) {
  if (note.format === 'text') return <pre className="plain-preview">{note.content}</pre>
  const lines = note.content.split(/\r?\n/)
  return <div className="markdown-preview">
    {lines.map((line, index) => {
      const image = line.trim().match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
      if (image) return <PreviewImage key={index} note={note} source={image[2]} alt={image[1]} />
      const heading = line.match(/^(#{1,3})\s+(.+)$/)
      if (heading) {
        const Tag = `h${heading[1].length}` as 'h1' | 'h2' | 'h3'
        return <Tag key={index}>{inlineMarkup(heading[2])}</Tag>
      }
      const item = line.match(/^\s*[-*]\s+(.+)$/)
      if (item) return <div className="markdown-list-item" key={index}><span>•</span><div>{inlineMarkup(item[1])}</div></div>
      if (!line.trim()) return <div className="markdown-space" key={index} />
      return <p key={index}>{inlineMarkup(line)}</p>
    })}
  </div>
}

export function NotesWindow({ taskKey }: { taskKey: string }) {
  const [notes, setNotes] = useState<NoteItem[]>([])
  const [activeId, setActiveId] = useState<string>()
  const [nasPath, setNasPath] = useState('')
  const [preview, setPreview] = useState(true)
  const [nasOpen, setNasOpen] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [backingUp, setBackingUp] = useState(false)
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const editor = useRef<HTMLTextAreaElement>(null)
  const active = notes.find(note => note.id === activeId)
  const showPreview = preview && active?.format === 'markdown'

  useEffect(() => {
    window.board.getNotes(taskKey).then(state => {
      setNotes(state.notes)
      const restored = state.notes.some(note => note.id === state.activeId) ? state.activeId : state.notes[0]?.id
      setActiveId(restored)
      setTitle(state.notes.find(note => note.id === restored)?.title || '')
      setNasPath(state.nasPath)
      setLoaded(true)
    }).catch(showError)
  }, [taskKey])

  useEffect(() => {
    if (!active) return
    const timer = setTimeout(() => void persist(active), 400)
    return () => clearTimeout(timer)
  }, [active?.id, active?.content, active?.format, active?.fontSize, active?.fontColor])

  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') void closeWindow()
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        if (active) void persist(active).then(() => setMessage('笔记已保存到本机。'))
      }
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  })

  function showError(error: unknown) {
    setSaving(false)
    setBackingUp(false)
    setMessage(error instanceof Error ? error.message : String(error))
  }

  async function persist(note: NoteItem) {
    setSaving(true)
    try {
      const saved = await window.board.saveNote(taskKey, note)
      setNotes(current => current.map(item => item.id === saved.id ? { ...item, updatedAt: saved.updatedAt, assetBase: saved.assetBase } : item))
    } catch (error) { showError(error) } finally { setSaving(false) }
  }

  function updateActive(patch: Partial<NoteItem>) {
    setNotes(current => current.map(note => note.id === activeId ? { ...note, ...patch } : note))
  }

  async function selectNote(id: string) {
    if (id === activeId) return
    if (active) await persist(active)
    setActiveId(id)
    setTitle(notes.find(note => note.id === id)?.title || '')
    await window.board.activateNote(taskKey, id).catch(showError)
  }

  async function createNote() {
    try {
      if (active) await persist(active)
      const note = await window.board.createNote(taskKey)
      setNotes(current => [...current, note])
      setActiveId(note.id)
      setTitle(note.title)
      await window.board.activateNote(taskKey, note.id)
    } catch (error) { showError(error) }
  }

  async function renameNote() {
    if (!active || !title.trim() || title.trim() === active.title) return
    try {
      const renamed = await window.board.renameNote(taskKey, active.id, title)
      setNotes(current => current.map(note => note.id === renamed.id ? renamed : note))
      setTitle(renamed.title)
      setMessage('笔记标题已更新。')
    } catch (error) { showError(error) }
  }

  async function deleteNote(note: NoteItem) {
    if (!window.confirm(`确定删除笔记“${note.title}”吗？\n\n笔记及其图片会移入 Windows 回收站。`)) return
    try {
      await window.board.deleteNote(taskKey, note.id)
      const index = notes.findIndex(item => item.id === note.id)
      const remaining = notes.filter(item => item.id !== note.id)
      setNotes(remaining)
      if (note.id === activeId) {
        const next = remaining[Math.min(index, remaining.length - 1)]
        setActiveId(next?.id)
        setTitle(next?.title || '')
        if (next) await window.board.activateNote(taskKey, next.id)
      }
      setMessage('笔记已移入回收站。')
    } catch (error) { showError(error) }
  }

  function insert(before: string, after = '', placeholder = '') {
    const area = editor.current
    if (!area || !active) return
    const start = area.selectionStart
    const end = area.selectionEnd
    const selected = active.content.slice(start, end) || placeholder
    updateActive({ content: active.content.slice(0, start) + before + selected + after + active.content.slice(end) })
    requestAnimationFrame(() => {
      area.focus()
      area.setSelectionRange(start + before.length, start + before.length + selected.length)
    })
  }

  async function importImage() {
    if (!active) return
    try {
      const result = await window.board.importNoteImage(taskKey, active.id)
      if (!result.ok) return
      insert(active.format === 'markdown' ? `\n${result.markdown}\n` : result.markdown.match(/\(([^)]+)\)$/)?.[1] || result.markdown)
    } catch (error) { showError(error) }
  }

  async function pasteImage(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (!active) return
    const hasImage = Array.from(event.clipboardData.items).some(item => item.kind === 'file' && item.type.startsWith('image/'))
    if (!hasImage) return
    event.preventDefault()
    try {
      const result = await window.board.pasteNoteImage(taskKey, active.id)
      if (!result.ok) { setMessage(result.message); return }
      insert(active.format === 'markdown' ? `\n${result.markdown}\n` : result.markdown.match(/\(([^)]+)\)$/)?.[1] || result.markdown)
    } catch (error) { showError(error) }
  }

  async function shareNote() {
    if (!active) return
    try {
      await persist(active)
      const result = await window.board.shareNote(taskKey, active.id)
      if (result.shareText) await navigator.clipboard.writeText(result.shareText)
      setMessage(result.message)
    } catch (error) { showError(error) }
  }

  async function backup() {
    setBackingUp(true)
    try {
      if (active) await persist(active)
      const result = await window.board.backupNotes(nasPath)
      setMessage(result.message)
    } catch (error) { showError(error) } finally { setBackingUp(false) }
  }

  async function closeWindow() {
    if (active) await persist(active)
    window.board.closeNotes()
  }

  return <main className="notes-window" onMouseDown={event => {
    const target = event.target as HTMLElement
    if (!target.closest('.note-editor') && !target.closest('.format-tools')) setPreview(true)
  }}>
    <header className="notes-header">
      <div><span className="eyebrow">CONVERSATION NOTES</span><h1>对话笔记</h1></div>
      <div className="notes-header-actions"><span className="local-only">本机保存 · 图片随笔记存放</span><button onClick={() => void closeWindow()}>关闭 <span>Esc</span></button></div>
    </header>

    <nav className="note-tabs" aria-label="笔记选项卡">
      <div className="note-tab-scroll">
        {notes.map(note => <div className={`note-tab ${note.id === activeId ? 'active' : ''}`} key={note.id}>
          <button className="note-tab-label" onClick={() => void selectNote(note.id)} title={note.title}>{note.title}</button>
          <button className="note-tab-close" aria-label={`删除${note.title}`} title="删除笔记" onClick={() => void deleteNote(note)}>×</button>
        </div>)}
      </div>
      <button className="new-note" onClick={() => void createNote()}>＋ 新建笔记</button>
    </nav>

    {active ? <>
      <section className="editor-toolbar" aria-label="编辑工具" role="toolbar">
        <div className="note-title-controls" role="group" aria-label="标题与格式">
          <input className="note-title-input" value={title} maxLength={100} aria-label="笔记标题" onChange={event => setTitle(event.target.value)} onBlur={() => void renameNote()} onKeyDown={event => { if (event.key === 'Enter') void renameNote() }} />
          <div className="format-switch" aria-label="笔记格式">
            <button className={active.format === 'markdown' ? 'active' : ''} onClick={() => updateActive({ format: 'markdown' })}>Markdown</button>
            <button className={active.format === 'text' ? 'active' : ''} onClick={() => updateActive({ format: 'text' })}>普通文本</button>
          </div>
        </div>
        <div className="format-tools" role="group" aria-label="格式工具" onMouseDown={event => event.preventDefault()}>
          <button disabled={active.format !== 'markdown' || showPreview} onClick={() => insert('# ', '', '标题')}>H1</button>
          <button disabled={active.format !== 'markdown' || showPreview} className="bold-tool" onClick={() => insert('**', '**', '加粗文字')}>B</button>
          <button disabled={active.format !== 'markdown' || showPreview} onClick={() => insert('- ', '', '列表项')}>列表</button>
          <button disabled={active.format !== 'markdown' || showPreview} onClick={() => insert('[', '](https://)', '链接文字')}>链接</button>
          <button disabled={showPreview} onClick={() => void importImage()}>插入图片</button>
        </div>
        <div className="appearance-tools" role="group" aria-label="外观">
          <label>字号 <select value={active.fontSize} onChange={event => updateActive({ fontSize: Number(event.target.value) })}>{[13, 15, 17, 20, 24].map(size => <option key={size} value={size}>{size}</option>)}</select></label>
          <label>颜色 <input type="color" value={active.fontColor} onChange={event => updateActive({ fontColor: event.target.value })} /></label>
        </div>
      </section>

      <section className={`note-editor ${showPreview ? 'is-preview' : ''} ${active.fontColor === '#000000' ? 'black-text' : ''}`} style={{ fontSize: active.fontSize, color: active.fontColor }} onClick={() => {
        if (!showPreview) return
        setPreview(false)
        requestAnimationFrame(() => editor.current?.focus())
      }}>
        {showPreview ? <MarkdownPreview note={active} /> : <textarea ref={editor} value={active.content} aria-label="笔记正文" spellCheck={false} placeholder="记录进展、问题或接下来要做的事……" onFocus={() => setPreview(false)} onBlur={() => setPreview(true)} onPaste={event => void pasteImage(event)} onChange={event => updateActive({ content: event.target.value })} />}
      </section>
    </> : <section className="notes-empty">
      <span>＋</span><h2>{loaded ? '为这个对话建立第一篇笔记' : '正在打开笔记'}</h2>
      <p>{loaded ? '可以分别记录进展、待解决问题和下一步计划。' : '正在读取本机内容。'}</p>
      {loaded && <button onClick={() => void createNote()}>新建笔记</button>}
    </section>}

    {nasOpen && <section className="nas-panel">
      <div><strong>备份到 NAS</strong><span>只从本机复制到 NAS，不回写、不删除 NAS 文件；不包含 API Key、Cookie 或平台凭据。</span></div>
      <div className="nas-form"><input value={nasPath} aria-label="NAS 备份目录" placeholder="例如 \\NAS\共享目录\备份" onChange={event => setNasPath(event.target.value)} /><button disabled={backingUp} onClick={() => void backup()}>{backingUp ? '正在备份…' : '立即备份'}</button></div>
    </section>}

    <footer className="notes-footer">
      <span className="save-state"><i className={saving ? 'saving' : ''} />{saving ? '正在保存' : '已在本机自动保存'}</span>
      {message && <button className="notes-message" onClick={() => setMessage('')}>{message} ×</button>}
      <div><button onClick={() => setNasOpen(value => !value)}>NAS 备份</button><button className="share-note" disabled={!active} onClick={() => void shareNote()}>分享给 AI</button></div>
    </footer>
  </main>
}
