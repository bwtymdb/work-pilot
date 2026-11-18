# Conversation Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add per-conversation local notes with unlimited tabs, Markdown/plain-text editing, local images, AI-readable sharing and one-way NAS backup.

**Architecture:** Store each note as a directory containing `note.md` or `note.txt`, `meta.json` and `assets/`. Use a sandboxed native Electron window per conversation, with file-based CRUD in the main process. Reuse the existing task keys and settings. NAS backup copies supported local records without credentials and never deletes remote files.

**Tech Stack:** Electron, React, TypeScript, Node.js filesystem APIs, Windows file shares.

**Spec:** User-approved specification in the conversation; one-way computer-to-NAS backup is explicitly confirmed.

## Global Constraints

- Never sync API keys, cookies, platform credentials or Hook secrets.
- Keep notes local when NAS is unavailable.
- Confirm before deleting a note and use Windows recycle bin where possible.
- Preserve relative asset paths in shared notes.
- Do not add an editor dependency without checking project conventions.

## Review Focus

- Empty note lists restore a usable new-note flow.
- Closing the last tab deletes only after confirmation and leaves a usable empty state.
- Renaming a note updates its tab without losing content.
- Images remain readable from a copied share directory.
- NAS failures never block local editing or delete remote files.

---

### Task 1: Local note storage and sharing

**Files:**
- Create: `src/main/notes-store.ts`
- Create: `src/main/notes-backup.ts`
- Modify: `src/shared/types.ts`

**Interfaces:**
- Produces: `NotesStore` with list/create/save/rename/delete/importImage/share methods and `NotesBackup` for one-way copy.

- [x] Write failing one-off assertions for create/save/reopen/delete, Markdown images and share-directory portability.
- [x] Confirm the tests fail before the stores exist.
- [x] Implement atomic local writes, safe IDs, asset import and share manifest.
- [x] Re-run the assertions and confirm they pass.

### Task 2: Notes window and task integration

**Files:**
- Create: `src/renderer/src/components/NotesWindow.tsx`
- Modify: `src/main/window.ts`, `src/main/index.ts`, `src/main/ipc.ts`, `src/preload/index.ts`
- Modify: `src/renderer/src/App.tsx`, `src/renderer/src/components/TaskRow.tsx`, `src/renderer/src/styles.css`

**Interfaces:**
- Consumes: `NotesStore` from Task 1.
- Produces: native `notes=<encoded task key>` window route and task-level notes button.

- [x] Implement tabs, create/rename/delete, autosave, Markdown/plain-text switching, preview and font controls.
- [x] Implement image import, sharing, Escape behavior and NAS status/actions.
- [x] Run `npm run lint && npm run build` and visually inspect the real window.

### Task 3: NAS backup and packaged verification

**Files:**
- Modify: `src/main/index.ts`, `src/main/ipc.ts`, `src/main/store.ts`, `src/shared/types.ts`
- Modify: `README.md`, `CHANGELOG.md`

**Interfaces:**
- Consumes: existing `NotesBackup`, settings and task snapshot.
- Produces: configurable NAS target, explicit backup action and sanitized sync manifest.

- [x] Test backup to a local folder simulating a NAS share, including offline failure and credential exclusion.
- [x] Build and install the new Windows version.
- [x] Verify real note creation/editing/sharing/backup and restore normal application startup.
