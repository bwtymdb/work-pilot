# Desktop Monitoring and Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver WorkPilot 0.10.0 with clipboard image pasting, corrected settings UI, desktop-only monitoring, and Antigravity monitoring with native conversation resume.

**Architecture:** Reuse NotesStore for image persistence and ConnectorHub for all platform state. Read Antigravity's local summary SQLite database without credentials, filter all CLI records at connector boundaries, and use Windows UI Automation only for opening Antigravity desktop conversations.

**Tech Stack:** Electron 45, React 19, TypeScript, better-sqlite3, Node test scripts with tsx, Playwright/CDP, PowerShell UI Automation.

**Execution constraints:** Work in the current workspace. Do not create a worktree, commit, push, read OAuth tokens, or modify source-platform records.

---

### Task 1: Persist clipboard images through the existing notes store

**Files:**
- Modify: `src/main/notes-store.ts:113-121`
- Modify: `src/main/ipc.ts:1,94-101`
- Modify: `src/preload/index.ts:38`
- Modify: `src/shared/types.ts:136`
- Test: `release/notes-test.ts`

- [ ] **Step 1: Add a failing buffer-image storage test**

Append to `release/notes-test.ts` after the existing file-image assertions:

```ts
const pasted = store.importImageContent(task, first.id, Buffer.from('clipboard-image'), 'png')
assert.match(pasted, /^!\[paste-[\w-]+\.png\]\(assets\/paste-[\w-]+\.png\)$/)
assert.ok(existsSync(join(dirname(store.share(task, first.id).path!), 'assets', pasted.match(/\(([^)]+)\)$/)?.[1] || '')))
assert.throws(() => store.importImageContent(task, first.id, Buffer.from('bad'), 'svg'), /仅支持/)
```

- [ ] **Step 2: Run the test and verify RED**

Run: `npx tsx release/notes-test.ts`
Expected: FAIL because `importImageContent` does not exist.

- [ ] **Step 3: Implement buffer persistence and clipboard IPC**

Add this method to `NotesStore`, keeping `importImage` unchanged:

```ts
importImageContent(taskKey: string, id: string, content: Buffer, extension: string) {
  if (!['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(extension.toLowerCase())) {
    throw new Error('仅支持 PNG、JPG、GIF、WebP 或 BMP 图片')
  }
  const assets = join(this.noteDir(taskKey, id), 'assets')
  mkdirSync(assets, { recursive: true })
  const name = `paste-${Date.now()}-${randomUUID().slice(0, 8)}.${extension.toLowerCase()}`
  writeFileSync(join(assets, name), content)
  return `![${name}](assets/${name})`
}
```

Import `clipboard` in `src/main/ipc.ts` and register:

```ts
ipcMain.handle('notes:paste-image', (event, key: string, id: string) => {
  const image = clipboard.readImage()
  if (image.isEmpty()) return { ok: false, markdown: '', message: '剪贴板中没有图片。' }
  const markdown = notesStore.importImageContent(key, id, image.toPNG(), 'png')
  return { ok: true, markdown, message: '剪贴板图片已保存到笔记目录。' }
})
```

Add to preload and `BoardApi` respectively:

```ts
pasteNoteImage: (key, id) => ipcRenderer.invoke('notes:paste-image', key, id),
```

```ts
pasteNoteImage: (key: string, id: string) => Promise<{ ok: boolean; markdown: string; message: string }>
```

- [ ] **Step 4: Run storage test and type check**

Run: `npx tsx release/notes-test.ts && npm run lint`
Expected: storage test PASS and TypeScript exits 0.

### Task 2: Paste images at the textarea cursor without affecting text paste

**Files:**
- Modify: `src/renderer/src/components/NotesWindow.tsx:147-167,234-236`
- Modify: `release/notes-native-test.ts`

- [ ] **Step 1: Add native clipboard-paste assertions**

In the isolated notes native test, set a real PNG on the Windows clipboard with PowerShell, focus `.note-editor textarea`, dispatch Ctrl+V through CDP, then assert:

```ts
await waitFor(async () => await notes.evaluate("document.querySelector('.note-editor textarea')?.value.includes('assets/paste-')") ? true : undefined)
assert.equal(await notes.evaluate("document.querySelector('.note-editor textarea')?.value.includes('**普通文字粘贴**')"), true)
await notes.evaluate("document.querySelector('.preview-toggle').click()")
await waitFor(async () => {
  const width = await notes.evaluate("Array.from(document.querySelectorAll('.markdown-preview img')).find(img => img.src.includes('assets/paste-'))?.naturalWidth")
  return width > 0 ? true : undefined
})
```

Use `[System.Windows.Forms.Clipboard]::SetImage()` for the image and `Input.dispatchKeyEvent` with `modifiers: 2` for Ctrl+V. Also place plain text on the clipboard and verify the default text paste path still works.

- [ ] **Step 2: Run native test against the unchanged app and verify RED**

Run the isolated notes test using the existing `notes-native-test.ts` environment.
Expected: FAIL because Ctrl+V does not insert an image reference.

- [ ] **Step 3: Add the paste handler**

Add `ClipboardEvent` to the type-only React imports in `NotesWindow`, then add:

```ts
async function pasteImage(event: ClipboardEvent<HTMLTextAreaElement>) {
  if (!active) return
  const hasImage = Array.from(event.clipboardData.items).some(item => item.kind === 'file' && item.type.startsWith('image/'))
  if (!hasImage) return
  event.preventDefault()
  try {
    const result = await window.board.pasteNoteImage(taskKey, active.id)
    if (!result.ok) { setMessage(result.message); return }
    insert(active.format === 'markdown' ? result.markdown : result.markdown.match(/\(([^)]+)\)$/)?.[1] || result.markdown)
  } catch (error) { showError(error) }
}
```

Wire it to the existing textarea:

```tsx
<textarea
  ref={editor}
  value={active.content}
  aria-label="笔记正文"
  spellCheck={false}
  placeholder="记录进展、问题或接下来要做的事……"
  onPaste={event => void pasteImage(event)}
  onChange={event => updateActive({ content: event.target.value })}
/>
```

- [ ] **Step 4: Verify native image and text paste**

Run the isolated native notes test again.
Expected: image file exists, Markdown preview loads it with positive `naturalWidth`, and plain text is unchanged.

### Task 3: Remove settings divider and obsolete product wording

**Files:**
- Modify: `src/renderer/src/App.tsx:46,136,167-170`
- Modify: `src/renderer/src/components/SettingsPanel.tsx:35-37,79,101`
- Modify: `src/renderer/src/components/TaskRow.tsx:62-65`
- Modify: `src/main/ipc.ts:43-48`
- Modify: `src/main/connectors/kimi-code.ts:175`
- Modify: `release/workpilot-layout-test.py`

- [ ] **Step 1: Add failing settings assertions**

In `workpilot-layout-test.py`, immediately after opening settings, assert:

```python
assert page.locator('.settings-panel .split-divider').count() == 0
assert page.locator('.split-divider:visible').count() == 0
assert page.locator('.settings-panel').get_attribute('aria-label') == 'WorkPilot 设置'
assert page.locator('.panel-header h2').text_content() == 'WorkPilot 设置'
```

After closing settings, assert one divider is visible. Change the expected version to `版本 0.10.0` only in the release-verification task.

- [ ] **Step 2: Run the layout test against the current build and verify RED**

Run: `python release/workpilot-layout-test.py`
Expected: FAIL because the divider remains visible and the title is old.

- [ ] **Step 3: Conditionally render the divider and update wording**

Wrap the existing divider without changing its props:

```tsx
{!settingsOpen && <SplitDivider value={split} side={side} onPreview={setSplitPreview} onCommit={value => {
  setSplitPreview(value)
  void updateSettings({ todoSplit: value }).finally(() => setSplitPreview(undefined))
}} />}
```

Use `WorkPilot 设置`, `重启 WorkPilot`, `登录 Windows 后启动 WorkPilot`, and `WorkPilot 别名` in user-facing strings. Antigravity must show `打开原对话` and `WorkPilot 别名`, and must not show platform archive; only Kimi Work and DeepSeek Harness retain `打开平台`. Do not change legacy hook markers, executable compatibility checks, or existing NAS folder names.

- [ ] **Step 4: Verify settings and naming**

Run the isolated layout test and search visible strings:

Run: `python release/workpilot-layout-test.py`
Expected: divider disappears only in settings, title passes, and no user-facing `看板设置` remains.

### Task 4: Exclude every CLI record from Kimi Code and Codex

**Files:**
- Modify: `src/main/nested-cli.ts`
- Modify: `src/main/connectors/kimi-code.ts:47-95,106-137,180-195`
- Modify: `src/main/connectors/codex.ts:67-84`
- Test: `release/desktop-only-test.ts`
- Modify: `release/codex-test.ts`
- Modify: `release/modern-wire-test.ts` only if its fixture requires desktop lock metadata

- [ ] **Step 1: Write failing desktop-only fixtures**

Create `release/desktop-only-test.ts` with temporary lock files and session records covering:

```ts
const desktop = { clientIdentity: 'kimi_code_desktop', pid: 1001, startedAt: Date.now() }
const independentCli = { clientIdentity: 'kimi_code_cli', pid: 1002, startedAt: Date.now() }
assert.equal(isDesktopKimiLock(desktopLock, 'kimi-code:desktop'), true)
assert.equal(isDesktopKimiLock(cliLock, 'kimi-code:cli'), false)
assert.equal(isDesktopKimiLock(missingLock, 'kimi-code:unknown'), false)
assert.equal(isDesktopCodexSession({ id: 'desktop', source: 'vscode' }), true)
assert.equal(isDesktopCodexSession({ id: 'cli', source: 'cli' }), false)
assert.equal(isDesktopCodexSession({ id: 'exec', source: 'exec' }), false)
assert.equal(isDesktopCodexSession({ id: 'subagent', source: { subagent: { depth: 1 } } }), false)
assert.equal(isDesktopCodexSession({ id: 'unknown' }), false)
```

The helper must persist excluded CLI keys in the existing `NestedSessionStore` but must not require an Agent ancestor or a running process.

- [ ] **Step 2: Run the new test and verify RED**

Run: `npx tsx release/desktop-only-test.ts`
Expected: FAIL because the desktop classifiers are not implemented.

- [ ] **Step 3: Implement synchronous source classifiers**

Add to `nested-cli.ts`:

```ts
export function isDesktopKimiLock(lockPath: string, key: string, store = new NestedSessionStore()) {
  if (store.has(key) || !existsSync(lockPath)) return false
  try {
    const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as KimiLock
    if (lock.clientIdentity === 'kimi_code_desktop') return true
    if (lock.clientIdentity === 'kimi_code_cli') store.add(key)
  } catch { /* Unknown or damaged metadata is not desktop evidence. */ }
  return false
}

export function isDesktopCodexSession(metadata: CodexSessionMetadata, store = new NestedSessionStore()) {
  const key = `chatgpt-codex:${metadata.id}`
  if (store.has(key)) return false
  if (metadata.source === 'vscode') return true
  if (metadata.source !== undefined) store.add(key)
  return false
}
```

Use these classifiers for history, API sessions, wire/live events, and Codex files, passing the connector's existing `this.nested.store` as the final argument so exclusions persist. A Kimi lock is formed with `join(home, 'locks', 'sessions', `${id}.lock`)`; hooks must return before creating a live task when no desktop lock exists. Update old Codex fixtures to `source: 'vscode'`, then add `cli`, `exec`, and missing-source fixtures that must be absent.

- [ ] **Step 4: Verify all source filters and existing Codex behavior**

Run: `npx tsx release/desktop-only-test.ts && npx tsx release/codex-test.ts && npx tsx release/modern-wire-test.ts`
Expected: all PASS; independent CLI and unknown old records are absent, desktop records retain their previous light/reason behavior.

### Task 5: Add the Antigravity desktop connector

**Files:**
- Create: `src/main/connectors/antigravity.ts`
- Create: `release/antigravity-test.ts`
- Modify: `src/shared/types.ts:1-2,41-68`
- Modify: `src/main/store.ts:15-21`
- Modify: `src/main/connectors/index.ts`
- Modify: `src/renderer/src/App.tsx:136`
- Modify: `src/renderer/src/components/SettingsPanel.tsx:14`

- [ ] **Step 1: Write failing SQLite discovery and status tests**

Create a temporary `conversation_summaries.db` with the real columns used below and fixtures for desktop idle, desktop running, CLI, nested child, waiting input, and malformed workspace JSON. Assert that only top-level non-CLI records appear and that statuses map to green/yellow/red. Also assert `defaultSettings.platformMonitoring.antigravity === true`.

- [ ] **Step 2: Run connector test and verify RED**

Run: `npx tsx release/antigravity-test.ts`
Expected: FAIL because the connector module and platform setting do not exist.

- [ ] **Step 3: Implement the read-only connector**

Use this row contract and filter:

```ts
import Database from 'better-sqlite3'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ConnectorHealth, Light, TaskItem } from '../../shared/types.ts'

type Row = {
  conversation_id: string
  title: string
  last_modified_time: string
  workspace_uris: string
  status: string
  source: string
  parent_conversation_id: string
  nesting_depth: number
  not_fully_idle: number
  killed: number
}

function workspace(value: string) {
  try {
    const first = JSON.parse(value || '[]')[0]
    return typeof first === 'string' && first.startsWith('file:') ? fileURLToPath(first) : undefined
  } catch { return undefined }
}

function state(row: Row): { light: Light; reason: string } {
  const status = row.status.toUpperCase()
  if (row.killed || /FAILED|ERROR|WAIT|INPUT|APPROVAL|REVIEW/.test(status)) return { light: 'red', reason: '需要确认或检查' }
  if (row.not_fully_idle || /RUNNING|CANCELLING/.test(status)) return { light: 'yellow', reason: '进行中' }
  if (status === 'CASCADE_RUN_STATUS_IDLE') return { light: 'green', reason: '本轮完成 / 空闲' }
  return { light: 'red', reason: '状态待核对' }
}
```

`refresh()` opens `<home>/conversation_summaries.db` read-only, selects those columns, excludes `source !== ''`, `nesting_depth !== 0`, and non-empty `parent_conversation_id`, then creates `antigravity:<id>` tasks with title fallback `未命名 Antigravity 会话`, parsed `workspace()`, `Date.parse(last_modified_time)`, `archived: false`, `unread: false`, and `stale: false`. Keep previous tasks on a database/read failure, mark health stale, close the DB in `stop()`, and poll every 3 seconds in `start()`.

Register one connector in `ConnectorHub`, add `antigravity` to `Platform`, default monitoring, health names, and the platform filter. Return an empty progress result with a clear notice and an empty conversation for handoff rather than throwing or falling through to Kimi Work.

- [ ] **Step 4: Verify connector and six-platform monitoring**

Run: `npx tsx release/antigravity-test.ts && npx tsx release/platform-monitoring-test.ts`
Expected: only desktop records appear; all six platforms default on and can independently stop/restart.

### Task 6: Open Antigravity desktop conversations by exact title

**Files:**
- Create: `resources/open-antigravity-session.ps1`
- Modify: `src/main/open-target.ts`
- Modify: `src/main/handoff.ts:22-40`
- Modify: `src/shared/types.ts:2`
- Modify: `electron-builder.yml:19-21`
- Test: `release/antigravity-open-test.ts`

- [ ] **Step 1: Write failing launch-contract tests**

Inject process/spawn runners and assert that Antigravity calls the packaged PowerShell script with the full title, returns script failures unchanged, never invokes `agy`, and never falls through to the Kimi Work executable. Add `antigravity` to `supportsNativeResume`.

- [ ] **Step 2: Run launch test and verify RED**

Run: `npx tsx release/antigravity-open-test.ts`
Expected: FAIL because Antigravity currently reaches the Kimi Work fallback.

- [ ] **Step 3: Implement the desktop resume path**

Create the PowerShell script using the same `Invoke-UiElement` helper as `open-kimi-code-session.ps1`. It must:

1. Find an `Antigravity` process with a nonzero `MainWindowHandle`.
2. Find the window by process ID.
3. Find descendants whose `NameProperty` exactly equals the supplied title and whose control type is `Hyperlink`.
4. Fail on zero or multiple matches, invoke exactly one, and print `selected` only after invocation.

Add an Antigravity branch before the Kimi Work fallback:

```ts
if (task.platform === 'antigravity') {
  if (!/^[\w-]+$/.test(task.nativeId)) return { ok: false, message: 'Antigravity 会话 ID 无效。' }
  const executable = firstExisting([join(process.env.LOCALAPPDATA || '', 'Programs', 'Antigravity', 'Antigravity.exe')])
  if (!executable) return { ok: false, message: '未找到 Antigravity 安装路径。' }
  const child = spawn(executable, [], { detached: true, stdio: 'ignore', windowsHide: true })
  child.unref()
  const script = app.isPackaged
    ? join(process.resourcesPath, 'open-antigravity-session.ps1')
    : join(process.cwd(), 'resources', 'open-antigravity-session.ps1')
  return runPowerShellTitleScript(script, task.title, 'Antigravity')
}
```

Extract the existing invocation into this helper and use it from both desktop branches:

```ts
async function runPowerShellTitleScript(script: string, title: string, platform: 'Kimi Code' | 'Antigravity') {
  const result = await new Promise<{ code: number | null; error: string }>((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Title', title], { windowsHide: true })
    let error = ''
    ps.stderr.on('data', chunk => { error += chunk.toString() })
    ps.on('error', reject)
    ps.on('close', code => resolve({ code, error: error.trim() }))
    setTimeout(() => {
      ps.kill()
      resolve({ code: 1, error: `${platform} 桌面端会话定位超时，请重试。` })
    }, 12_000).unref()
  })
  if (result.code !== 0) return { ok: false, message: result.error || `未能在 ${platform} 桌面端定位原对话。` }
  return { ok: true, message: `已在 ${platform} 桌面端打开原对话。` }
}
```

Add an explicit Antigravity handoff launch branch that opens the desktop and never the Kimi Work fallback. Package the new script through `extraResources`.

- [ ] **Step 4: Verify launch contract and real desktop resume**

Run: `npx tsx release/antigravity-open-test.ts`
Expected: PASS. Then invoke the real script against an existing Antigravity desktop conversation and verify the window document title changes to the selected full conversation title; restore the originally active conversation afterward.

### Task 7: Integrate 0.10.0, update rules, and run release verification

**Files:**
- Modify: `package.json`, `package-lock.json`
- Modify: `AGENTS.md`
- Modify: `README.md`, `CHANGELOG.md`
- Modify: `release/workpilot-layout-test.py`
- Output: `release/WorkPilot-Setup-0.10.0.exe`

- [ ] **Step 1: Update version and durable project rules**

Set both package versions to `0.10.0`. Update the expected settings version in the layout test. Document that all platforms monitor desktop records only, every CLI is excluded regardless of parent process, Antigravity uses its summary DB, and Antigravity resume uses exact-title UI Automation without CLI fallback. Do not remove the transparent 18px corner, notification, or Kimi status rules.

- [ ] **Step 2: Run focused regression and static checks**

Run:

```bash
npx tsx release/notes-test.ts && npx tsx release/desktop-only-test.ts && npx tsx release/antigravity-test.ts && npx tsx release/antigravity-open-test.ts && npx tsx release/codex-test.ts && npx tsx release/modern-wire-test.ts && npx tsx release/platform-monitoring-test.ts && npx tsx release/wecom-todo-sync-test.ts && npm run lint
```

Expected: all commands exit 0.

- [ ] **Step 3: Build and run the isolated packaged acceptance suite**

Run `npm run dist`, then launch `release/win-unpacked/WorkPilot.exe` with a separate user-data directory and mock WeCom CLI. Run `workpilot-layout-test.py` and the native notes test. Verify settings naming/divider, image paste, all existing layout interactions, version `0.10.0`, and transparent rounded corners.

- [ ] **Step 4: Verify real desktop-only discovery and Antigravity resume**

Start exactly one packaged instance with normal user data. Confirm current Kimi desktop sessions remain, independent CLI records are absent, Antigravity desktop conversations appear, and Antigravity CLI summaries do not. Open one Antigravity conversation by title and restore the original. Do not create or delete real WeCom todos.

- [ ] **Step 5: Clean generated test data and retain only the latest installer**

Close isolated instances, remove their profiles and mock databases, keep the real WorkPilot instance running, and delete `WorkPilot-Setup-0.9.1.exe` plus its blockmap only after 0.10.0 passes. Confirm `release/latest.yml` points to 0.10.0 and no older installer remains.
