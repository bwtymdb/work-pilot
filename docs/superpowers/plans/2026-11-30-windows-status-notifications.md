# Windows Status Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show clickable Windows native notifications for completed and attention-required tasks while preserving the existing sound scheduler.

**Architecture:** A small main-process `StatusNotificationService` owns notification text, native click handling and failure reporting. The existing `StatusAlertScheduler` remains the only transition scheduler and passes the full task to one callback that plays sound and displays a notification.

**Tech Stack:** Electron `Notification`, TypeScript, Node.js test assertions, existing Electron/Vite build.

**Spec:** `docs/superpowers/specs/2026-11-30-windows-status-notifications-design.md`

**Constraints:** Do not commit or push. Preserve 18px corners, sounds, startup, Codex desktop deep links and handoff behavior. Execute inline without subagents.

---

### Task 1: Native notification service

**Files:**
- Create: `src/main/notifications.ts`
- Test: `release/notification-test.ts`

- [ ] Write `release/notification-test.ts` with a fake notification factory. Assert green shows `任务完成`, red shows `需要人工介入`, body contains title/platform/reason, clicking opens the same task, and a failed open shows the board plus an error notification.

```ts
const shown: { title: string; body: string; click?: () => void }[] = []
const service = new StatusNotificationService(open, () => { boardShown = true }, options => {
  const item = { ...options, click: undefined as (() => void) | undefined }
  shown.push(item)
  return { show() {}, on(_event, listener) { item.click = listener } }
})
service.show(task, 'green')
shown[0].click!()
await new Promise(resolve => setTimeout(resolve, 0))
assert.equal(opened?.key, task.key)
```

- [ ] Run `npx tsx release/notification-test.ts`; expect failure because `src/main/notifications.ts` does not exist.

- [ ] Implement `StatusNotificationService` with this public interface:

```ts
type NotificationOptions = { title: string; body: string }
type NotificationLike = { show: () => void; on: (event: 'click', listener: () => void) => unknown }
type OpenTask = (task: TaskItem) => Promise<{ ok: boolean; message: string }>

export class StatusNotificationService {
  constructor(
    private readonly openTask: OpenTask,
    private readonly showBoard: () => void,
    private readonly factory: (options: NotificationOptions) => NotificationLike = options => new Notification(options)
  ) {}
  show(task: TaskItem, light: 'red' | 'green'): void
}
```

Use platform labels `Kimi Code`, `WorkBuddy`, `Kimi Work`, `DeepSeek Harness`, `ChatGPT Codex`. Green body is `${task.title}\n${platform} · 本轮已完成`; red body is `${task.title}\n${platform} · ${task.reason}`. On click, await `openTask`; when it returns `ok:false` or throws, call `showBoard` and display `无法打开任务` with the error message. Notification creation failures use the same error path and must not escape into connector refreshes.

- [ ] Run `npx tsx release/notification-test.ts`; expect PASS.

### Task 2: Share the existing scheduler and wire task opening

**Files:**
- Modify: `src/renderer/src/status-transitions.ts`
- Modify: `src/main/connectors/index.ts`
- Modify: `src/main/index.ts`
- Modify: `release/sound-alert-test.ts`
- Test: `release/notification-test.ts`

- [ ] Extend the sound test callback to record task keys, then assert the green callback receives `task` and the red callback receives the same key. Run `npx tsx release/sound-alert-test.ts` before changing production code and confirm it fails because the callback currently has no task argument.

```ts
const played: { light: string; key: string }[] = []
const scheduler = new StatusAlertScheduler((light, task) => played.push({ light, key: task.key }), 30, 10)
```

- [ ] Make `StatusAlertScheduler` generic over `T extends Pick<TaskItem, 'key' | 'light' | 'stale'>`; its callback is `(light: 'red' | 'green', task: T) => void`, and the timer calls `this.play(light, task)`. Keep the existing delays and deduplication unchanged.

- [ ] Add an optional third `ConnectorHub` constructor argument `onAlert?: (light: 'red' | 'green', task: TaskItem) => void`. Instantiate `StatusAlertScheduler<TaskItem>` in the constructor; always call `playNativeStatusSound(light)` and then `onAlert?.(light, task)`.

- [ ] In `src/main/index.ts`, construct `StatusNotificationService` before `ConnectorHub`. Its opener calls `openTask(task, settings.kimiCodeOpenTarget)`, and its board callback calls `board?.show()`. Pass `(_light, task) => notifications.show(task, _light)` as the hub's third argument. Import `openTask` from `./open-target.ts` and `StatusNotificationService` from `./notifications.ts`.

- [ ] Run `npx tsx release/sound-alert-test.ts && npx tsx release/notification-test.ts && npm run lint`; expect PASS. Confirm sound remains once per transition and the notification callback receives the complete task.

### Task 3: Documentation and packaged verification

**Files:**
- Modify: `README.md`
- Modify: `CHANGELOG.md`
- Modify: `AGENTS.md`
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `release/notification-native-test.ts`

- [ ] Add `release/notification-native-test.ts`, run with `NODE_OPTIONS='--import tsx' npx electron release/notification-native-test.ts`. After `app.whenReady()`, create real Electron notifications through the service, capture instances through the injected factory, assert title/body, emit `click`, and assert the open callback receives the task. Keep the process alive for three seconds so the native notifications are visible, then quit.

- [ ] Update README with the two notification types, click behavior and unsupported-deep-link boundary. Add a `0.8.0` changelog entry and an AGENTS.md rule requiring sound and notification to share one scheduler. Set package versions with `npm version 0.8.0 --no-git-tag-version`.

- [ ] Run all existing regressions:

```bash
npx tsx release/codex-test.ts && npx tsx release/handoff-test.ts && npx tsx release/notes-test.ts && npx tsx release/notes-backup-test.ts && npx tsx release/modern-wire-test.ts && npx tsx release/kimi-modern-status-test.ts && npx tsx release/sound-alert-test.ts && npx tsx release/theme-test.ts && npx tsx release/notification-test.ts && npm run lint
```

- [ ] Run `npm run dist`; expect `release/AgentTaskBoard-Setup-0.8.0.exe`. Install the package, trigger the real native-notification harness, and verify notification text and click dispatch without false completion or duplicate sound.

- [ ] Recheck packaged 18px radius and four non-black matching corner pixels, startup registry/shortcut and sound resources. Close every test instance and leave exactly one production board. Do not commit or push.
