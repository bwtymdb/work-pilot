# Custom Theme and Glass Design Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a persistent custom color picker and a readable, modern light-glass design across all task-board windows.

**Architecture:** Derive a complete CSS-variable palette from a preset or validated custom hex color. Load the palette once at the renderer route root so board, settings, progress and notes inherit the same theme; retain native window opacity and click-through behavior.

**Tech Stack:** Electron, React, TypeScript, CSS color-mix/backdrop-filter, native HTML color input.

**Spec:** User-approved《需求规格说明书：自定义取色与现代玻璃界面》in this conversation.

## Global Constraints

- Keep all six existing presets and all current task/window behaviors.
- No new color-picker or UI dependency.
- Custom color controls the overall background; text and borders adapt for contrast.
- Invalid saved colors fall back to midnight.
- Do not commit or push without a separate user request.

## Review Focus

- Very light/dark/saturated custom colors keep text and status lights readable; covered by palette assertions and native screenshots.
- Corrupt persisted colors recover safely; covered by store normalization tests.
- Color changes persist across restarts without excessive writes or handle growth; covered by native reopen and handle regression tests.
- Transparency, docking and click-through remain usable; covered by installed-window interaction checks.
- Small board and large notes/progress windows retain usable layout; covered by installed screenshots at both sizes.

---

### Task 1: Palette and persistence

**Files:**
- Create: `src/shared/theme.ts`
- Modify: `src/shared/types.ts`
- Modify: `src/main/store.ts`
- Test: `release/theme-test.ts`

**Interfaces:**
- Produces: `getThemePalette(theme: ThemeName, customColor?: string): Record<string, string>` and `ThemeName` value `custom`; `Settings.customColor?: string`.

- [ ] Write failing assertions for all six presets, custom light/dark contrast, accented panels and invalid-color fallback.
- [ ] Run `npx tsx release/theme-test.ts` and confirm failure because the palette module does not exist.
- [ ] Implement hex validation, relative-luminance contrast selection and derived CSS variables; normalize persisted custom colors.
- [ ] Re-run the palette test and `npm run lint`.

### Task 2: Picker and shared window theme

**Files:**
- Create: `src/renderer/src/use-theme.ts`
- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/components/SettingsPanel.tsx`
- Modify: `src/main/ipc.ts`
- Test: `release/theme-native-test.ts`

**Interfaces:**
- Consumes: Task 1 palette and settings fields.
- Produces: route-root theme variables and a native `input type="color"` custom-theme control.

- [ ] Add a failing native check that selects `custom`, sets `#336699`, reloads and expects the same saved color and computed palette.
- [ ] Implement settings subscription at the route root, inline palette variables, allowed IPC updates and the preset/custom picker.
- [ ] Verify the native check passes and changing presets still updates the board immediately.

### Task 3: Glass visual system and packaged verification

**Files:**
- Modify: `src/main/window.ts`
- Modify: `src/renderer/src/styles.css`
- Modify: `README.md`, `CHANGELOG.md`, `package.json`, `package-lock.json`
- Test: `release/theme-native-test.ts`

**Interfaces:**
- Consumes: shared palette variables from Tasks 1–2.
- Produces: version 0.6.0 with consistent glass surfaces on board, settings, progress and notes.

- [ ] Apply restrained transparency, blur, borders, radii, elevation, focus states and responsive spacing without changing task actions.
- [ ] Use a transparent native main-window background with a readable fallback; keep secondary windows framed.
- [ ] Run `npx tsx release/wire-handle-test.ts`, note/backup/status regressions, `npm run lint`, `npm run build` and `npm run dist`.
- [ ] Install 0.6.0; verify custom color persistence, six presets, progress, notes, docking, opacity and click-through, and capture board/settings/notes screenshots.
- [ ] Restore normal startup and leave the working tree uncommitted.
