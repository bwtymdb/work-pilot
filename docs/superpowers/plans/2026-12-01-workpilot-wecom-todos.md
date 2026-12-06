# WorkPilot WeCom Todos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add always-visible WeCom todos beside AI tasks, with safe two-way synchronization for WorkPilot-created todos, local ordering and persistent split-layout controls.

**Architecture:** A CLI client wraps read/write calls and pagination, a JSON store preserves mappings/order/pending operations, and a serialized sync service performs polling, readback and failure recovery. The renderer uses an independent todo panel beside the unchanged AI task area.

**Tech Stack:** Electron, React, TypeScript, Node.js child_process/fs, wecom-cli, existing test scripts.

**Spec:** `docs/superpowers/specs/2026-12-01-wecom-todo-sync-design.md`

**Constraints:** Preserve all current fixes and user data. No commit/push unless separately requested. Execute inline without subagents.

---

### Task 1: CLI client, durable store and sync service

**Files:**
- Create: `src/main/wecom-todo-client.ts`
- Create: `src/main/todo-store.ts`
- Create: `src/main/todo-sync.ts`
- Modify: `src/shared/types.ts`
- Test: `release/wecom-todo-sync-test.ts`

- [ ] Write failing fake-client tests for remote read, two-way create/update/finish/delete, pagination, permission errors, offline recovery, delete tombstones, conflict preservation, local ordering and restart recovery.

```ts
const service = new TodoSyncService(store, fakeClient, () => snapshots.push(store.snapshot()))
const created = await service.create('测试待办')
assert.equal(created.readonly, false)
assert.equal(fakeClient.lastCreateTitle, '测试待办')
await service.update(created.key, '修改后的标题')
await service.finish(created.key)
await service.delete(created.key)
assert.equal(fakeClient.lastDeleteId, created.remoteId)
```

- [ ] Run `npx tsx release/wecom-todo-sync-test.ts`; expect failure because the modules do not exist.

- [ ] Implement the client interface and atomic store:

```ts
export type WecomTodoRemote = { remoteId: string; title: string; description: string; status: 'proceed' | 'finished'; updatedAt: number; deadline?: TodoDeadline; creatorName?: string }
export interface WecomTodoApi {
  list(): Promise<WecomTodoRemote[]>
  create(title: string): Promise<WecomTodoRemote>
  update(remoteId: string, title: string): Promise<void>
  finish(remoteId: string): Promise<void>
  delete(remoteId: string): Promise<void>
}
```

Use `todo list --json {"status_filter":["proceed","finished"],"limit":20} --page-count 100`, parse every NDJSON page, and use `create/update/finish/delete` only for locally mapped WorkPilot records. Use `wecom-cli.cmd` on Windows and `wecom-cli` elsewhere with `execFile`; never use a shell-concatenated title.

- [ ] Implement a serialized `TodoSyncService` with 30-second polling, local pending operations, remote readback, tombstones and no clearing on query failure. Existing unmapped remote records are readonly. Remote content updates apply only when no pending local operation exists; newer remote content during a pending operation marks `conflict`. Store `remoteId`, title, status, deadline, source, sync state, order and pending operation in an atomic JSON file.

- [ ] Re-run the fake-client test; expect PASS. Never mutate existing real todos in tests.

### Task 2: Split workspace, todo interactions and settings

**Files:**
- Create: `src/renderer/src/components/WecomTodoPanel.tsx`
- Create: `src/renderer/src/components/SplitDivider.tsx`
- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/components/SettingsPanel.tsx`
- Modify: `src/renderer/src/styles.css`
- Modify: `src/main/store.ts`
- Modify: `src/main/window.ts`
- Modify: `src/main/index.ts`
- Modify: `src/main/ipc.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/shared/types.ts`
- Test: `release/workpilot-layout-test.py`

- [ ] Write failing native assertions for independent left/right controls, no todo search or button group, Enter creation, double-click editing, hover-delete confirmation, completion circle, drag ordering, divider drag, double-click 50%, resize ratio preservation, swap setting and persistence.

```python
assert page.locator('.column.todo .search').count() == 0
assert page.locator('.ai-workspace .status-strip').count() == 1
page.locator('.split-divider').dblclick()
assert page.evaluate('window.board.getSettings()').todoSplit == 50
```

- [ ] Add `todoSplit: number` and `todoSide: 'left' | 'right'` to settings with defaults 50 and left. Keep `BoardWindow` resizable with `minWidth: 680`; use width 960 only when no saved bounds exist, and otherwise preserve existing bounds subject to the new minimum. Native Windows bottom-right resizing remains enabled; existing resize persistence must remain intact.

- [ ] Implement `SplitDivider` with pointer capture/move listeners, local drag state, persist on release, 25–75 clamp and double-click 50. Window resize must not change the stored ratio. Settings swap uses `todoSide` and persists immediately.

- [ ] Implement `WecomTodoPanel` and cards with Enter creation, inline double-click edit (Enter save/Escape cancel), hover delete plus confirmation, proceed-to-finished circle, local drag ordering for all cards, and no mutating controls on readonly cards. Completed items do not claim unsupported remote unfinish. Show pending/error/conflict and authorization states without blocking the AI area.

- [ ] Move AI tabs/counts/search/filter/list into the independent AI workspace. Keep global header minimal and retain existing TaskRow behavior, transparent 18px corners and transparent outer pixels.

- [ ] Run the layout test and `npm run lint`; expect PASS with no overlap at current, widened and swapped layouts.

### Task 3: Product rename, real verification and packaging

**Files:**
- Modify: `package.json`, `package-lock.json`, `electron-builder.yml`
- Modify: `src/main/index.ts`, `src/main/startup-shortcut.ts`, `src/main/window.ts`
- Modify: `README.md`, `CHANGELOG.md`, `AGENTS.md`

- [ ] Change visible/product naming to `WorkPilot` without changing the existing userData identity. Migrate startup shortcuts and tray text while preserving auto-start and existing notes/settings. Record 0.9.0 in package versions and changelog.

- [ ] Run all existing regressions plus the new sync/layout tests, `npm run lint` and `npm run dist`. Expect `release/WorkPilot-Setup-0.9.0.exe`.

- [ ] In the packaged app, verify real remote todos are visible and existing records expose no mutating controls. Create only a dedicated test todo named `WorkPilot 同步测试（可删除）`, then edit, finish and delete that same record, with readback after each step. Do not touch any other real todo.

- [ ] Verify swap persistence, divider/resize behavior, version consistency, startup entries, sounds and one production instance. Close test instances. Do not commit or push.
