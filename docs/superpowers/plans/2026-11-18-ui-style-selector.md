# UI Style Selector Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this approved plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Install a global UI-style selection skill with eight documented styles and an offline interactive gallery showing the same interface in every style.

**Architecture:** A global Agent Skill owns trigger rules and reusable style references. A static HTML/CSS/JavaScript gallery renders one shared task-dashboard model with scoped style variants, full-screen previews and copyable selection text; global AGENTS.md invokes the skill for UI work.

**Tech Stack:** Agent Skills, HTML, CSS, vanilla JavaScript, browser automation.

**Spec:** User-approved《全局 UI 风格选择器（修订版）》in this conversation.

## Global Constraints

- Install only at `C:\Users\37160\.claude\skills\ui-style-selector\`.
- Use skill-creator to create and validate the skill.
- Gallery is offline, dependency-free and never uploads project content.
- Eight styles: light glass, Apple-native minimal, Windows Fluent, Swiss minimal, Bento, dark console, Material 3, vibrant gradient.
- Existing style selection within the same task is not asked again; non-UI tasks do not trigger.
- Do not change task-board application code or commit/push anything.

## Review Focus

- Every card shows the same interface content and controls; DOM comparison test.
- Fullscreen and narrow previews remain readable and keyboard usable; browser checks.
- Copy fallback works on local `file:///` pages; browser clipboard/fallback test.
- Light-glass reference captures actual implementation and screenshots, not vague prose; file checks.
- Global trigger is scoped to UI tasks and does not fire for backend-only work; scenario checks.

---

### Task 1: Global skill and style library

**Files:**
- Create: `C:\Users\37160\.claude\skills\ui-style-selector\SKILL.md`
- Create: `references/styles.md`, `references/light-glass.md`, `assets/*`
- Modify: `C:\Users\37160\.kimi-code\AGENTS.md`

- [x] Write a failing file/scenario assertion for eight styles, light-glass tokens/reference images and trigger rules.
- [x] Run the assertion and confirm missing-skill failure.
- [x] Use skill-creator guidance to create the skill, style specifications and copy the approved task-board screenshots.
- [x] Add the global UI trigger and validate the skill structure.

### Task 2: Offline interactive gallery

**Files:**
- Create: `preview/index.html`, `preview/styles.css`, `preview/app.js`
- Test: `release/ui-style-gallery-test.cjs`

- [x] Write failing browser assertions for eight cards, identical task content, large preview, narrow mode, keyboard dismissal and copyable selection.
- [x] Implement one shared dashboard template, scoped style variants and accessible dialog/preview controls.
- [x] Verify offline `file:///` use, all interactions and responsive screenshots.

### Task 3: End-to-end activation

**Files:**
- Modify: global skill instructions only if verification reveals a gap.

- [x] Run skill validation and all gallery checks.
- [x] Open the gallery for the user and verify copied text identifies the chosen style.
- [x] Simulate UI and non-UI trigger scenarios and confirm documented behavior.
- [x] Leave all work uncommitted and report the global install path.
