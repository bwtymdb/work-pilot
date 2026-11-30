# Codex Monitoring and Agent Handoff Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this approved plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Monitor only Codex sessions and add reliable same-platform resume plus cross-platform context handoff.

**Architecture:** A read-only Codex connector parses `~/.codex/sessions` and `session_index.jsonl`; `codex resume` provides native recovery. A file-based handoff service writes sanitized project context for other agents without pretending to continue the original conversation.

**Tech Stack:** Electron, React, TypeScript, Node.js filesystem APIs, Codex CLI JSONL.

**Spec:** User-approved《跨 Agent 交接与 Codex 监控》in this conversation.

## Global Constraints

- Only Codex data is included; no generic ChatGPT conversations or auth files.
- Same-platform resume and cross-platform new-task handoff are distinct behaviors and labels.
- No automatic handoff without a user click; no concurrent writers.
- Preserve existing 18px corners, corner pixel colors, sounds and startup behavior.
- Share output contains one `file:///` link only.
- Do not commit or push without a separate user request.

## Review Focus

- Missing or malformed rollout files degrade to “需要核对”, not false completion.
- Codex task IDs from session metadata, not filename guessing.
- Handoff includes project path, user requests, final answers, pending work and notes links without credentials.
- Missing Codex CLI leaves a usable handoff file and explicit message.
- Existing visual, sound, startup and note regressions remain covered.

---

### Task 1: Codex connector and native resume

**Files:**
- Create: `src/main/connectors/codex.ts`, `src/main/codex-open.ts`
- Modify: shared types, connector hub, settings, open-target and notes backup.
- Test: `release/codex-test.ts`

**Interfaces:**
- Produces `CodexConnector` with start/refresh/stop/getTasks/getProgress/getConversation and `openCodexSession(nativeId, cwd?)`.

- [ ] Write failing fixtures for session metadata, cwd, user/final messages, task_complete, running tool activity, failed state and malformed records.
- [ ] Run fixtures and confirm the connector/open helper does not exist.
- [ ] Implement read-only discovery and native `codex resume <id>` launch with the real CLI verified during integration.
- [ ] Re-run fixtures plus real read-only discovery; include allowed Codex files in one-way backup.

### Task 2: Handoff service and UI

**Files:**
- Create: `src/main/handoff.ts`, `src/renderer/src/components/HandoffDialog.tsx`
- Modify: IPC, preload, TaskRow, App, SettingsPanel and shared types.
- Test: `release/handoff-test.ts`

**Interfaces:**
- Produces `createHandoff(key, target)` returning `{ ok, message, path?, link?, resume: boolean }` and a per-task target picker.

- [ ] Write failing assertions for single-link sharing, required context sections, credential exclusion and target-specific resume behavior.
- [ ] Implement sanitized handoff generation and target selection with explicit same-platform/cross-platform labels.
- [ ] Verify Kimi Code/Codex resume, clipboard fallback for unsupported deep links and no auto handoff.

### Task 3: Packaged verification and documentation

**Files:**
- Modify: `README.md`, `CHANGELOG.md`, `AGENTS.md`, `package.json`, `package-lock.json`

- [ ] Run connector/handoff and all existing regression tests, lint and build.
- [ ] Build 0.7.0, validate real Codex discovery/resume, one-link sharing and the handoff dialog.
- [ ] Re-check corner pixels, sound, startup and test-instance cleanup; document capabilities and boundaries without committing.
