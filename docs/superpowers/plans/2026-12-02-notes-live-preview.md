# WorkPilot Notes Live Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Markdown notes open in a rendered single-column view, enter source editing on click, restore preview on blur, and remove the standalone title bar and preview button while compacting the workspace.

**Architecture:** Keep NoteItem, NotesStore, import/paste IPC, and MarkdownPreview unchanged in purpose. Drive view state inside NotesWindow, add a small preview-image error component, and use CSS for compact responsive layout. Extend the existing native CDP notes test rather than adding an editor dependency.

**Tech Stack:** React 19, TypeScript, Electron 45, CSS flex/grid, existing CDP/Playwright native test scripts.

**Execution constraints:** Current workspace only. No worktree, commits, pushes, new editor packages, or changes to校审平台.

---

### Task 1: Add failing native coverage for reading-first behavior

**Files:**
- Modify: `release/notes-native-test.ts`
- Create: `release/notes-layout-test.ts`

- [ ] **Step 1: Add editor/preview helpers and reading-first assertions**

Add to `release/notes-native-test.ts`:

```ts
async function enterEditor(channel: Channel) {
  await channel.evaluate("document.querySelector('.note-editor').click()")
  await waitFor(async () => await channel.evaluate("!!document.querySelector('.note-editor textarea')") ? true : undefined)
}
async function leaveEditor(channel: Channel) {
  await channel.evaluate("document.querySelector('.notes-header').click()")
  await waitFor(async () => await channel.evaluate("!!document.querySelector('.note-editor .markdown-preview')") ? true : undefined)
}
```

Replace the initial textarea wait with a default-preview assertion, then call `enterEditor(notes)`:

```ts
await waitFor(async () => await notes.evaluate("!!document.querySelector('.note-editor .markdown-preview')") ? true : undefined)
assert.equal(await notes.evaluate("document.querySelector('.preview-toggle') === null"), true)
assert.equal(await notes.evaluate("document.querySelector('.note-titlebar') === null"), true)
await enterEditor(notes)
```

Replace every `.preview-toggle` click with `enterEditor(notes)` or `leaveEditor(notes)` as appropriate. After pasting, call `leaveEditor(notes)` and require the pasted image's `naturalWidth > 0` without another preview-button click.

- [ ] **Step 2: Add narrow-layout and missing-image assertions**

Create `release/notes-layout-test.ts` using the same `Channel` helper. It must open a notes window, set `Emulation.setDeviceMetricsOverride` to 620×720, and assert:

```ts
assert.equal(await notes.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), true)
assert.equal(await notes.evaluate("document.querySelector('.note-titlebar') === null"), true)
assert.equal(await notes.evaluate("document.querySelector('.preview-toggle') === null"), true)
```

Insert a missing image reference, restore preview, and assert an `.image-error` placeholder is visible while the remaining heading still renders. Capture wide and narrow screenshots.

- [ ] **Step 3: Run tests against the current app and verify RED**

Run the existing isolated notes environment and both scripts.
Expected: FAIL because the app opens in source mode, `.note-titlebar` and `.preview-toggle` still exist, and there is no missing-image placeholder.

### Task 2: Implement reading-first rendering and natural edit transitions

**Files:**
- Modify: `src/renderer/src/components/NotesWindow.tsx:21-39,41-53,222-250`
- Modify: `release/notes-native-test.ts`

- [ ] **Step 1: Default to preview and render preview images with fallback**

Use `const [preview, setPreview] = useState(true)`. Add a small component:

```tsx
function PreviewImage({ note, source, alt }: { note: NoteItem; source: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <div className="image-error" role="img" aria-label={`图片无法读取：${alt}`}>图片无法读取：{alt || source}</div>
  return <figure><img src={assetUrl(note, source)} alt={alt} onError={() => setFailed(true)} /><figcaption>{alt}</figcaption></figure>
}
```

Use it for each Markdown image so one missing image cannot block other content.

- [ ] **Step 2: Implement click-to-edit and blur-to-preview**

Use `showPreview = preview && active.format === 'markdown'`. Render the preview by default and only show the textarea when editing:

```tsx
<section
  className={`note-editor ${showPreview ? 'is-preview' : ''} ${active.fontColor === '#000000' ? 'black-text' : ''}`}
  style={{ fontSize: active.fontSize, color: active.fontColor }}
  onClick={() => {
    if (!showPreview) return
    setPreview(false)
    requestAnimationFrame(() => editor.current?.focus())
  }}
>
  {showPreview
    ? <MarkdownPreview note={active} />
    : <textarea
        ref={editor}
        value={active.content}
        aria-label="笔记正文"
        spellCheck={false}
        placeholder="记录进展、问题或接下来要做的事……"
        onFocus={() => setPreview(false)}
        onBlur={() => setPreview(true)}
        onPaste={event => void pasteImage(event)}
        onChange={event => updateActive({ content: event.target.value })}
      />}
</section>
```

Keep ordinary text editable because `showPreview` is false for that format. Prevent formatting buttons from losing the textarea before their click handlers run:

```tsx
<div className="format-tools" onMouseDown={event => event.preventDefault()}>
```

Do not apply that handler to the title input, format switch, or appearance controls.

- [ ] **Step 3: Run the reading-first native test**

Run `npx tsx release/notes-native-test.ts` in the isolated environment.
Expected: default preview, click-to-edit, blur-to-preview, real image paste and reopen all PASS.

### Task 3: Merge title controls and compact the workspace

**Files:**
- Modify: `src/renderer/src/components/NotesWindow.tsx:222-249`
- Modify: `src/renderer/src/styles.css:256-316`
- Modify: `release/notes-layout-test.ts`

- [ ] **Step 1: Remove the title bar and preview button**

Delete `section.note-titlebar`. Put the existing title input and format switch into `.editor-toolbar`, with no separate save-title button and no `.preview-toggle`:

```tsx
<div className="note-title-controls">
  <input className="note-title-input" value={title} maxLength={100} aria-label="笔记标题"
    onChange={event => setTitle(event.target.value)}
    onBlur={() => void renameNote()}
    onKeyDown={event => { if (event.key === 'Enter') void renameNote() }} />
  <div className="format-switch" aria-label="笔记格式">
    <button className={active.format === 'markdown' ? 'active' : ''} onClick={() => updateActive({ format: 'markdown' })}>Markdown</button>
    <button className={active.format === 'text' ? 'active' : ''} onClick={() => updateActive({ format: 'text' })}>普通文本</button>
  </div>
</div>
```

Keep title/format controls separate from formatting buttons so title editing can receive focus normally.

- [ ] **Step 2: Apply compact responsive CSS**

Change only notes-related rules: header 56px, tabs 42px, footer 36px, editor toolbar minimum 44px with wrapping, editor padding 18–20px, and title controls using `min-width: 0` and `flex: 1`. Keep buttons at least 24px and preserve focus outlines. At 620px, allow title and tool groups to wrap without horizontal scrolling:

```css
.notes-header { flex-basis: 56px; }
.note-tabs { flex-basis: 42px; }
.editor-toolbar { min-height: 44px; display: flex; flex-wrap: wrap; gap: 8px; padding: 6px 18px; }
.note-title-controls { flex: 1 1 320px; min-width: 0; display: flex; align-items: center; gap: 8px; }
.note-title-input { flex: 1; min-width: 100px; height: 28px; }
.notes-footer { flex-basis: 36px; }
.note-editor { padding: 18px 20px; }
.image-error { padding: 18px; border: 1px dashed var(--notes-line); color: var(--notes-muted); }
@media (max-width: 760px) {
  .note-title-controls { flex-basis: 100%; }
  .note-title-input { min-width: 0; }
  .note-editor { padding: 14px; }
}
```

Do not change global board, theme-root, rounded-corner, task-list, or todo styles.

- [ ] **Step 3: Run layout and existing native tests**

Run `npx tsx release/notes-layout-test.ts && npx tsx release/notes-native-test.ts`.
Expected: wide/narrow screenshots pass, no title bar or preview button, no horizontal overflow, missing-image fallback visible, and all existing note workflows remain green.

### Task 4: Update project rules, version, and release verification

**Files:**
- Modify: `AGENTS.md`
- Modify: `CHANGELOG.md`
- Modify: `README.md`
- Modify: `package.json`, `package-lock.json`
- Modify: `release/workpilot-layout-test.py`
- Output: `release/WorkPilot-Setup-0.10.2.exe`

- [ ] **Step 1: Record reading-first behavior and version 0.10.2**

Document default-rendered Markdown, click-to-edit, blur-to-preview, no title bar or preview button, title controls in the toolbar, and missing-image fallback. Set both package versions and the layout test's expected version to 0.10.2.

- [ ] **Step 2: Run focused regression and static checks**

Run:

```bash
npx tsx release/notes-test.ts && npx tsx release/notes-markdown-test.tsx && npx tsx release/desktop-only-test.ts && npx tsx release/antigravity-test.ts && npx tsx release/antigravity-open-test.ts && npx tsx release/platform-monitoring-test.ts && npx tsx release/wecom-todo-sync-test.ts && npm run lint && npm run build
```

Expected: all commands exit 0.

- [ ] **Step 3: Build and verify the packaged application**

Run `npm run dist`, then execute `notes-native-test.ts` and `notes-layout-test.ts` against `release/win-unpacked/WorkPilot.exe` with isolated user data. Confirm version 0.10.2, default rendering, paste/reopen, title save, narrow layout, and screenshots. Run `workpilot-layout-test.py` for existing main-window regression.

- [ ] **Step 4: Clean test instances and retain only the latest installer**

Close all isolated instances, remove their profiles and mock data, leave one real instance running, and delete 0.10.1 installer/blockmap only after 0.10.2 passes. Confirm `release/latest.yml` points to 0.10.2 and no older installer remains.
