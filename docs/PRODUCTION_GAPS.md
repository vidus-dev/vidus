# Vidus — Production Gaps & Backlog

> A staff-engineer audit of the gap between "works in a demo" and "production-grade
> like VS Code / Cursor." Findings are prioritized by severity. Last audited: 2026-06-13.
>
> **Status legend:** ⬜ open · 🟦 in progress · ✅ done

Architecture credit: the bones are strong — secure Electron posture
(contextIsolation + sandbox + no nodeIntegration), clean interface-first seams
(`ITextBuffer`, `LanguageDef`, `ModelProvider`), a virtualized from-scratch canvas
editor, a recursive dock tree, a provider-agnostic agent loop with path-sandboxed
tools + approval gating, and graceful-degradation LSP/tree-sitter. Most of the work
below is **additive on existing seams**, not a rewrite. But the P0 data-loss and
security items are non-negotiable before anyone trusts this with real code.

---

## 🔴 P0 — Correctness & data loss

| #   | Gap                                                                                                                                                                                                                                                                               | Where                                                                                             | Status |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------ |
| 1   | **Line endings broken.** Buffer splits on `\n` only → CRLF files keep stray `\r` in every line (breaks column math, find, render); `getText()` rejoins with `\n` while typed newlines are `\n`, so saving a CRLF file mangles it to mixed endings. No EOL detection/preservation. | [text-buffer.ts:40](../src/renderer/src/core/text-buffer.ts#L40)                                  | ✅     |
| 2   | **No save-prompt on closing a dirty tab or quitting.** `closePanel` disposes immediately; no `beforeunload`. Silent data loss.                                                                                                                                                    | [dock.ts:363](../src/renderer/src/workbench/dock.ts#L363), [main.ts](../src/renderer/src/main.ts) | ✅     |
| 3   | **External-change detection / write conflict protection.** chokidar watches the workspace; explorer auto-refreshes; open editors reconcile (clean→reload, dirty→prompt, self-writes ignored). Agent/external edits now reflect in editors.                                        | [main/files.ts](../src/main/files.ts), [main.ts](../src/renderer/src/main.ts)                     | ✅     |
| 4   | **Cannot create+save a new file via the UI.** Scratch buffer has no `onSave`; no "New File"; no "Save As" dialog. New files only possible via agent/terminal.                                                                                                                     | [main.ts:129](../src/renderer/src/main.ts#L129)                                                   | ✅     |
| 5   | **Unicode / wide-char corruption.** Renderer assumes fixed `charWidth` and uses UTF-16 `.length` for columns. Emoji (surrogate pairs) count as 2 cols and caret splits them; CJK/wide glyphs misalign; pre-existing tabs render as 1 cell.                                        | [editor.ts:401,1506](../src/renderer/src/editor/editor.ts#L401)                                   | ⬜     |
| 6   | **No binary/large-file guard.** `fs:readFile` always UTF-8 decodes; opening a binary loads garbage; huge files load fully into memory and `getText()` rebuilds the whole string per undo snapshot + tree-sitter parse.                                                            | [main/index.ts:66](../src/main/index.ts#L66)                                                      | ⬜     |

## 🔴 P0 — Security

| #   | Gap                                                                                                                                                           | Where                                        | Status |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------ |
| 7   | **`fs` IPC has no path validation.** Agent tools sandbox to root, but `fs:readFile/writeFile/readDir` accept ANY absolute path → read/write anywhere on disk. | [main/index.ts:56](../src/main/index.ts#L56) | ✅     |
| 8   | **No Content-Security-Policy.** Now set as a response header in `main/security.ts` (strict prod / dev-relaxed for HMR) — blocks remote/inline scripts, objects, framing.                                              | [main/security.ts](../src/main/security.ts)     | ✅     |
| 9   | **API keys fall back to plaintext** when `safeStorage` is unavailable. Still falls back (by necessity), but `setConfig` now reports it and the agent panel warns the user.                                          | [agent.ts](../src/main/agent.ts)      | ✅     |

## 🟠 P1 — Editor

- ⬜ **No horizontal scroll, no word-wrap.** Only `scrollTop`; `deltaX` ignored. Long lines vanish off-screen. ([editor.ts:1096](../src/renderer/src/editor/editor.ts#L1096))
- ✅ Scrollbars (V+H) and **minimap** (overview + draggable viewport). ⬜ overview ruler.
- ⬜ **No auto-indent on Enter** — new lines start at column 0. ([editor.ts:1037](../src/renderer/src/editor/editor.ts#L1037))
- ⬜ **Tab doesn't indent/outdent blocks**; Tab on a selection destroys it; no Shift+Tab; tab size not configurable.
- 🟦 **Multi-cursor:** Ctrl+D (add next occurrence) ✅ and the `collapseToPrimary` inconsistency ✅ are fixed; add-cursor-above/below still missing.
- ⬜ **Undo = full-document snapshots** — O(n) mem × 300, defeats the planned piece table. ([editor.ts:1451](../src/renderer/src/editor/editor.ts#L1451))
- 🟦 **Core commands:** Go to Line ✅, Toggle Comment ✅, Move/Duplicate/Delete Line ✅, block indent/outdent ✅, Quick Open (Ctrl+P) ✅, Go-to-Def (F12) ✅, Rename (F2) ✅, Format ✅, Find All References (Shift+F12) ✅ landed.
- 🟦 **Find:** regex + whole-word + case toggles ✅ (group-aware replace, invalid-regex feedback, `editor/find-matcher.ts` tested). **Find-in-files** (project-wide) still ⬜.
- ⬜ **Perf:** `render()` reads ~15 `getComputedStyle` values on every 530ms blink frame; cache theme, blink only the caret. ([editor.ts:346,1544](../src/renderer/src/editor/editor.ts#L346))
- ⬜ No current-line highlight, indent guides, whitespace render, folding, DPR-change handling.

## 🟠 P1 — Workbench / Dock

- ⬜ **Drag-drop quality ("dragging messes the layout").** Edge-drops always create a fresh 30/70 split → nesting deepens and never re-merges; adjacent same-direction splits aren't coalesced; sizes drift. Fix: normalize the tree after mutations (merge adjacent same-dir splits, renormalize sizes), tune drop-zone thresholds. Core principle: any view/extension placeable in any box — see `DESIGN.md` "Layout flexibility". Also wanted: **Lock Layout** toggle + named **layout presets**.
- ✅ **Float any panel** — in-window floating layer (tab → right-click → Float; move/resize/dock-back; persisted). OS multi-window (separate `BrowserWindow`s) still ⬜ (deferred).
- ✅ **Closed panels recoverable** — Reopen Closed Tab (Ctrl+Shift+T), View:Explorer/Agent commands, empty-state UI.
- ✅ **Tab reordering** within/into groups (drag, caret indicator).
- ✅ **Layout schema versioning** — `LAYOUT_VERSION` + registry validation discards stale/unknown-viewType layouts.

## 🟠 P1 — Agent

- 🟦 **Approval deadlock / no stop — fixed.** Added an `AbortController` threaded into both providers, an `agent:stop` IPC + Stop button, and `cancelPending()` that denies dangling approvals on stop/reset/config-change/turn-end so the loop can't wedge. (Reload-mid-approval edge still relies on the manual Stop.)
- ⬜ **Unbounded conversation history** → context overflow; no trimming/token count/cost. ([anthropic.ts:7](../src/main/providers/anthropic.ts#L7), [openai.ts:17](../src/main/providers/openai.ts#L17))
- ⬜ **Multiple agent panels broadcast-collide** on `agent:event`. ([agent.ts:277](../src/main/agent.ts#L277))
- ⬜ **No conversation persistence;** OpenAI/Ollama non-streaming (UI looks frozen).
- ⬜ **`edit_file` replaces only first occurrence**; "diff preview" is truncated strings, not a real diff; no delete/rename/move tools. ([agent.ts:185](../src/main/agent.ts#L185))
- ⬜ **Verify** `thinking:{type:'adaptive'}` + `output_config:{effort:'xhigh'}` against installed SDK 0.104.1 — may throw at runtime. ([anthropic.ts:34](../src/main/providers/anthropic.ts#L34))

## 🟡 P2 — Terminal / LSP / Lang

- ⬜ Terminal: running a command while one is in-flight orphans the first child; no history/tab-completion; interactive tools hang; no cols/rows to child; theme read once. ([terminal.ts:50](../src/main/terminal.ts#L50))
- 🟦 LSP: ✅ configurable servers (any language via vidus.lsp.json, TS+Python built-in); ✅ status indicator; ✅ Problems panel; ✅ formatting; ✅ signature help; ✅ idle shutdown; full-doc sync each change; ⬜ code actions.
- ⬜ Tokenizer fallback caps bracket scan at 20k and ident scan at 20k — silent degrade on large files.

## 🟡 P2 — Product & platform

- ✅ **Theming UI** — `ThemeService` + multiple `data-theme` themes, reload-free, picker on the status bar / View menu / palette.
- ✅ Settings/preferences panel (Ctrl+,) with theme/font/keybinding rebinding; ✅ on-disk `settings.json`. ⬜ (stretch) per-workspace settings.
- ⬜ No git/SCM integration.
- ⬜ Explorer read-only: no create/rename/delete/move, context menu, multi-select, icons, git decorations; loses expansion state; no refresh after writes.
- 🟦 Packaging: ✅ electron-builder (win/mac/linux) + auto-update wiring + a release workflow; ⬜ real signing certs + icons (operational).
- ⬜ Window state (size/pos/maximized) not persisted.
- 🟦 Accessibility: baseline landed (keyboard `:focus-visible` ring, aria-labels on icon nav, labelled editor textarea, decorative canvas `aria-hidden`); ⬜ full screen-reader editor mirror.

## 🟡 P2 — Engineering process

- 🟦 **Zero tests, no test runner, no CI, no ESLint/Prettier.** Biggest long-term risk given fiddly column/selection/tokenizer math.
- ✅ Crash reporting (local dumps) + on-disk error log (main + renderer uncaught errors) via `main/logging.ts`.

---

## Recommended fill order

1. **Stop corrupting/losing data (P0):** line endings, dirty-close/quit prompts, binary/large-file guard, new-file + Save-As, external-change watching.
2. **Close security holes (P0):** sandbox `fs` IPC, add CSP, warn on unavailable key encryption.
3. **Make the editor real (P1):** h-scroll + scrollbars, auto-indent, block indent/outdent + tab size, Unicode-aware columns, cache theme off blink, Quick Open, go-to-line, toggle-comment.
4. **Deliver documented pillars (P1):** floating/multi-window docking; reopen-any-panel commands; agent stop + approval-disconnect cleanup + history trimming; agent↔editor↔explorer reconciliation.
5. **Harden & ship (P2):** tests + lint + CI, theming UI + keybindings + settings, git, packaging/signing/auto-update, a11y.

---

## Changelog

- **2026-06-30 (P1.7 — engineering complete):** **Crash/error logging, auto-update, release
  pipeline.** `main/logging.ts` starts `crashReporter` (local dumps, no upload) and appends
  uncaught main + renderer errors to `userData/logs/main.log` (renderer forwards via a `log`
  bridge + global `error`/`unhandledrejection` handlers and shows one toast). `main/updater.ts`
  (electron-updater) checks GitHub Releases on startup in packaged builds and offers a restart on
  download; **Help → Check for Updates…** for a manual check. electron-builder gained a `publish`
  block (`vidus-dev/vidus`) and `mac.notarize`; `.github/workflows/release.yml` builds + publishes
  on a `v*` tag across all three OSes, with code-signing/notarization auto-enabled when the cert
  secrets are present. `build/README.md` documents the icon assets still needed. Remaining P1.7
  is purely operational: real certs + icon art (supplied as CI secrets/assets), plus the optional
  screen-reader editor mirror.
- **2026-06-30 (P1.7):** **E2E smoke tests.** Playwright + Electron harness (`playwright.config.ts`,
  `e2e/smoke.spec.ts`): launches the built app in an isolated user-data dir and asserts the shell
  boots (activity bar, status bar, `Ln 1, Col 1`), the command palette opens/closes via keyboard,
  and the preload bridge is present with no raw-Node leak in the renderer (contextIsolation +
  sandbox). `npm run e2e` builds then runs; a CI `e2e` job runs it under xvfb. (`launch()` scrubs
  `ELECTRON_RUN_AS_NODE` so the GUI app starts even when a shell exports it.)
- **2026-06-30 (P1.7):** **Ship hardening.** Closed both open P0 security items:
  **CSP** (`main/security.ts` sets a Content-Security-Policy response header — strict in prod
  with `'wasm-unsafe-eval'` for tree-sitter, dev-relaxed for Vite HMR) and the **plaintext-key
  warning** (`agent:setConfig` flags keys saved without OS encryption; the agent panel toasts
  a warning). **Packaging:** electron-builder gained mac (dmg x64/arm64) + linux (AppImage)
  targets and now `asarUnpack`s node-pty's native module. **Accessibility baseline:**
  keyboard-only `:focus-visible` ring, aria-labels on icon-only activity-bar buttons (+ toolbar
  role), labelled editor textarea, `aria-hidden` on the decorative canvas/minimap. Remaining
  P1.7: code signing/notarization + auto-update, E2E (Playwright), full screen-reader editor mirror.
- **2026-06-30 (P1.5 — complete):** **On-disk settings.** User preferences (theme, editor
  font family/size, keybinding overrides) now persist to `settings.json` in the app userData
  dir instead of localStorage — inspectable, hand-editable, portable. New `main/settings.ts`
  reads/writes the file; a synchronous read channel (`sendSync`) lets the renderer snapshot
  settings at startup so the theme/font/keybinding services still construct synchronously. New
  `SettingsStore` (renderer) is the single source of truth — typed get/set, debounced writes,
  change events — injected into `ThemeService`, the editor font settings, and
  `KeybindingService` (DIP; node-safe in-memory fallback keeps it unit-tested). +4 tests. With
  this, P1.5 acceptance is met (rebindable keys, reload-free themes, toasts, context menus).
- **2026-06-30 (P1.4 — complete):** Closed out P1.4. **Debug-panel config selector**
  (launch configs runnable from the panel). **ListPicker refactor** — Quick Open / task /
  launch pickers collapsed into one generic `ListPicker<T>` (SRP + DIP, ~300 lines of
  duplication removed). **Watch expressions** + **variable-tree expansion** (debugService
  owns/persists watches like breakpoints; variables lazily expand via `getProperties`, keyed
  to a per-pause stopId). **Conditional breakpoints** (breakpoint payload is now
  `{line, condition?}[]` end-to-end → CDP `condition`) + **exception breakpoints**
  (none/uncaught/all, persisted, live). **Configurable LSP servers** (`vidus.lsp.json` →
  `parseLspServers` → `lsp:setServers`) + **idle shutdown** (server killed after 5 min with no
  open docs). +14 tests (170). Stretch/deferred: Python DAP, task-output→Problems, Tasks-panel
  live status (each a larger standalone effort beyond P1.4 scope).
- **2026-06-30 (P1.4):** **Signature help.** New `lsp:signatureHelp` IPC
  (`textDocument/signatureHelp`; the mapper resolves LSP `[start,end]` parameter-label
  offsets into plain strings) + preload/env wiring. A new `SignatureController`
  (`editor/controllers/signature-controller.ts`) shows a caret-anchored tooltip with the
  active parameter **bold**; it opens on typing `(`/`,`, refreshes while typing arguments,
  closes on `)`/Escape/click, and Ctrl+Shift+Space forces it. Pure `splitLabel` helper
  (+4 tests). Degrades silently with no server.
- **2026-06-30 (P1.4):** **LSP status indicator.** A status-bar item (`● LSP`) reflects the
  active editor's language-server state — `◌` starting, `●` ready (accent green), `○`
  unavailable (tooltip nudges installing typescript-language-server / pyright), hidden when
  no server applies. Each editor owns its state and publishes to the bar only while active
  (set on `didOpen` resolve + on focus; cleared when the active editor closes). Pure DOM
  wiring in `main.ts` (no new deps).
- **2026-06-30 (P1.4):** **Launch configurations.** New pure `services/launch.ts`
  (`parseLaunchConfigs`, +4 tests) reads named Node debug targets from `vidus.launch.json`
  (`{ configurations: [{ name, program, args?, cwd? }] }`), skipping invalid entries. A
  **Debug: Start Configuration…** picker (`workbench/launch-picker.ts`) resolves the
  program/cwd against the workspace root and starts the existing zero-install Node debugger;
  the `debug:start` IPC chain (preload + `main/debug.ts` spawn + `debug-service.start`) now
  threads program `args`. **Restart Last Configuration** is persisted. Surfaced via the
  command palette and the native Run menu. ⬜ a config selector in the Debug panel; ⬜
  non-Node launch types.
- **2026-06-30 (P1.4):** **Task runner.** New pure `services/tasks.ts` (`parseTasks`,
  +6 tests) turns a workspace's `package.json` scripts into `npm run <name>` tasks and reads
  custom tasks from `vidus.tasks.json` (`{ tasks: [{ label, command, detail? }] }`), tolerating
  malformed JSON. A fuzzy **Run Task…** picker (`workbench/task-picker.ts`, reuses the palette
  CSS + `fuzzyScore`) runs the chosen task in the workspace terminal via `ensureTerminal()`;
  the choice is persisted for **Rerun Last Task**. Surfaced through the command palette
  (Ctrl+Shift+B) and the native Terminal menu. ⬜ Tasks panel with live status; ⬜ launch
  configs; ⬜ task-output → Problems.
- **2026-06-29 (P1.4):** **Find All References (Shift+F12).** New `lsp:references` IPC
  (`textDocument/references` with `includeDeclaration`, mapped to path+position) exposed
  through the preload bridge. Renderer: `services/references.ts` (`ReferencesStore` + pure,
  tested `groupReferences`) and `workbench/references-panel.ts` (results grouped by file
  with a summary header, click-to-navigate via `openAt`). Wired to the editor keybinding,
  the command palette (`Find All References`), and the editor context menu; the panel opens
  on demand through `focusOrOpenView`. Degrades silently without a language server. +4 unit
  tests (152). ⬜ inline line-text previews. Also: repo went under git + pushed to
  `github.com/vidus-dev/vidus` (8 seed commits).
- **2026-06-15 (P1.4):** **Debugger (Node, zero-install).** New `main/debug.ts` drives the
  built-in V8 Inspector over the Chrome DevTools Protocol (via bundled `ws`) — no external
  debug adapter. Spawns `node --inspect-brk`, sets breakpoints, steps, reads call stack +
  variables. Renderer: `services/debug-service.ts` (breakpoints persisted per file, session
  state, paused location), `workbench/debug-panel.ts` (controls + call stack + variables +
  program output), editor **gutter breakpoints** (click to toggle, red dots) + **paused-line
  highlight + ▶ arrow**. Keys: **F5** start/continue, **Shift+F5** stop, **F9** toggle
  breakpoint, **F10/F11/Shift+F11** step over/into/out; **Run File moved to Ctrl+F5**. New
  Run menu + Debug activity-bar icon. Degrades gracefully if `node` is absent.
  ⬜ Python/other languages (DAP adapters), conditional breakpoints, watch, variable expansion UI.
- **2026-06-15 (P1.6 pass 3):** **Layout normalization + Lock Layout.** Fixes the
  "dragging messes the layout" bug: a pure `normalizeNode` (in `layout.ts`, +4 tests) runs
  each render — **flattens adjacent same-direction splits** (no more infinite nesting from
  edge-drops), drops empty groups, collapses single-child splits, renormalizes sizes. Also
  cleans up any messy persisted layout on load. New **Lock Layout** toggle (`dock.toggleLock`,
  persisted) disables drag-to-move on tabs + floats (cursor reflects it); wired to a command,
  the View menu, and the palette.
- **2026-06-15 (P1.6 pass 2):** **Explorer Open Editors + Recent.** Dock gained a small
  API — `listEditors()`, `focusPanel`/`closePanelById`, and `onLayoutChange` (fired each
  render). The explorer now shows collapsible **Open Editors** (active highlight, dirty dot,
  hover-close) and **Recent** (folders, click to reopen) sections above the file tree, with
  consistent section-header styling. Dock-dependent callbacks are guarded + deferred since
  the explorer mounts during dock construction.
- **2026-06-15 (P1.6 pass 1):** **Visual redesign — chrome.** Refreshed dark design
  tokens (deeper palette, indigo-blue accent, radius/shadow/elevation tokens). Restructured
  the app shell into a grid with a **left activity bar** (icon rail: Welcome/Explorer/Agent/
  Terminal/Problems + Settings) that focuses/opens dock panels via `focusOrOpenView`.
  New **centered top-bar omnibox** ("Ask Vidus anything…", opens the palette) replacing the
  ⌘K chip; brand + workspace on the left, New/Run on the right. Polished dock group/tabs
  (rounded, soft shadow, top accent on the active tab). All theme-variable driven.
  (Next P1.6 passes: panel-header polish, Open Editors/Recent in explorer, Lock Layout + presets.)
- **2026-06-15 (P1.4):** **LSP navigation — go-to-definition (F12), rename (F2), format
  (Shift+Alt+F).** Main `lsp.ts` gained `definition`/`rename`/`format` requests (+ caps)
  and mappers (Location/LocationLink → path+pos; WorkspaceEdit → per-file edits via
  `fileURLToPath`). New pure `lang/lsp-edits.ts` (`applyLspEdits`, +5 tests) applies
  `TextEdit[]` to a string — reused by the editor (`applyTextEdits`/`format`, undoable)
  and for closed files during a workspace rename. F12 jumps via `openAt`; F2 prompts then
  applies edits across open editors (dirty/undoable) + closed files (written to disk);
  format applies returned edits. Wired through editor keys, palette, native menu, and the
  editor context menu. Degrades silently with no server installed.
- **2026-06-15 (P1.5):** **Native application menu.** New `main/menu.ts` builds the OS
  menu (File/Edit/Selection/View/Terminal/Help, + macOS app & Window menus with proper
  roles). Custom items send `menu:invoke <commandId>` over a new preload `menu.onInvoke`
  bridge → renderer `commands.run`. Accelerators are **display-only**
  (`registerAccelerator: false`) so the renderer keybinding service remains authoritative
  (no double-fire); genuine window/app actions use Electron roles. Added edit.\* + help.about
  commands. Removed the in-window menu bar (`autoHideMenuBar: false` now shows the native one);
  `menu-bar.ts` retired.
- **2026-06-15 (P1.5):** **File-type icons** in the explorer. New
  `workbench/file-icons.ts` (`fileIcon`) — pure filename→glyph+brand-color map (TS/JS/PY/
  Go/Rust/CSS/JSON/MD/images/…, plus exact-name cases like `package.json`/`.gitignore`).
  Zero-dependency text glyphs (no icon font). Folders keep the chevron. +3 unit tests (92).
- **2026-06-15 (P1.5):** **Welcome / dashboard** + **recent folders.** New
  `workbench/welcome-panel.ts` — brand/tagline, quick-action cards (New File, Open
  Folder, Terminal, Palette, Settings, Theme), and a **recent-folders** list (persisted
  to `vidus.recentFolders`, click to reopen). It's the default editor tab on a fresh
  layout (scratch buffer sits behind it); reopen via Help → Welcome or `Help: Welcome`.
  `openWorkspace` refactored through `applyWorkspace` (authorize→persist→refresh→record).
  Also removed **Symbols** from the default layout (still openable via palette) and bumped
  `LAYOUT_VERSION` to 2.
- **2026-06-15 (P1.5):** **Settings UI.** New `workbench/settings-panel.ts` — a
  searchable Preferences view (a normal dock view, so splittable/floatable anywhere).
  Sections: Appearance (theme), Editor (font family + size), and **Keybindings** (every
  command with its chord; click **Change** to capture a new chord live, warns on
  reassignment; **Reset all to defaults**). It owns no state — reads/writes through
  `SettingsPanelOptions` callbacks wired to the theme/font/keybinding services (stays a
  pure view). Open via **Ctrl+,**, View → Settings, or `Preferences: Open Settings`.
  ⬜ on-disk JSON settings file (still localStorage-backed); ⬜ tab-size/editor toggles.
- **2026-06-15 (P1.5):** **Configurable keybindings (workbench).** New
  `services/keybindings.ts` — `eventToChord` normalizes events to canonical chords
  (`Ctrl+Shift+P`, `F5`, Cmd folded to Ctrl); `KeybindingService` builds a
  chord→command map from each command's default `key` + extra accelerators + persisted
  user overrides. The global keydown handler now resolves through it (replacing the
  hardcoded if/else chain); commands carry their `key` and the palette displays the
  shortcut. +7 unit tests (89 total). Remaining: an in-app rebinding UI; routing the
  editor's own text-editing keys through the service.
- **2026-06-15 (P1.5):** **Toast notifications.** New `workbench/notifications.ts`
  (`toasts` singleton): non-blocking `info/success/warn/error`, action buttons, an
  async `confirm()` (replaces `window.confirm` where awaitable), and a `progress()`
  handle for long tasks. Replaced the jarring native dialogs — explorer
  create/rename/delete errors + delete confirm, the disk-conflict reload prompt, and
  About now use toasts. (Dock's unsaved-close guard stays a blocking `confirm` on
  purpose — it's a sync data-loss gate inside Close-All/Others loops.)
- **2026-06-15 (P1.5):** **Theme switcher + context menus.** New `ThemeService`
  (`services/theme-service.ts`) owns the active theme via a `data-theme` attribute;
  themes are pure CSS `:root[data-theme]` blocks — shipped **Auto / Dark / Light /
  Midnight / Solarized Light** (proves the "all themes, not dark-only" pillar). Switch
  is reload-free; a `vidus:theme` window event makes every editor re-read (no view
  enumeration). Picker on the status bar, in **View → Color Theme…**, and as palette
  commands (`Preferences: Color Theme…`, `Cycle Color Theme`). **Editor right-click
  menu** (cut/copy/paste, find/replace, toggle-comment, go-to-line, palette) and
  **tab menu** gained Close / Close Others / Close All. Context menu now supports
  checkmarked items.
- **2026-06-15 (editor):** **Bracket-pair colorization** — `()[]{}` recolored by
  nesting depth (3-color cycle, themed via `--bracket-1..3` for dark & light).
  Depth-at-line-start precomputed in `ensureBracketDepth()` (own dirty flag, runs
  on edit not per-paint) and works under both the regex and Tree-sitter highlighters.
- **2026-06-15 (editor):** **Minimap** — zero-dependency overview strip on the
  right (tree-sitter/regex-colored token runs, faint line-extent bars, draggable
  viewport box, click/drag to scroll). The text area shrinks to fit; hidden when
  the editor is narrow. Lives in `editor.ts` as an absolute overlay so the existing
  positioning math is untouched.
- **2026-06-15 (P1.4 partial):** **Problems panel** (`DiagnosticsStore` +
  `workbench/problems-panel.ts`, grouped diagnostics, click-to-navigate, status-bar
  ✕/⚠ count) and a **zero-install Symbols outline** (`workbench/symbols-panel.ts`
  via tree-sitter `extractSymbols` — TS/JS/PY/Go/Rust, no language server needed).
  Added the `Editor.revealPosition` + `openAt` reveal foundation. Note: LSP servers
  are **local stdio subprocesses — no network/API**; go-to-def/rename/format still ⬜.
- **2026-06-14 (P1.3 done):** **Real terminal via node-pty.** Swapped the
  command-runner for a persistent pty per terminal (`main/terminal.ts`); the
  renderer is now a thin xterm view (forward keystrokes / render output / resize→
  cols-rows). Interactive programs work (REPLs, vim, `git commit`, prompts).
  Native build wired: `@electron/rebuild` for Electron's ABI, **Spectre disabled
  via patch-package** (`postinstall`) so only base VC tools are needed, `rebuild:native`
  script added. (Build needs VS Build Tools + Python; end users need nothing.)
- **2026-06-14 (editor):** **Regex + whole-word find/replace.** New pure
  `editor/find-matcher.ts` (compiles literal/regex/whole-word, case flag,
  group-aware `$1` replacement; +11 tests) wired into the find bar with `.*` and
  whole-word toggles, invalid-regex feedback, and per-match (group-aware) Replace
  All. `FindHost.replaceMany` now takes per-edit text.
- **2026-06-14 (P1.3 partial):** Terminal command-runner polished — **command
  history** (↑/↓), **inline line editing** (←/→/Home/End, insert + backspace +
  Delete), **Ctrl+L** clear, **Ctrl+C** cancel-line. Real **node-pty PTY deferred**:
  this machine has no C++ toolchain (no MSVC/MSBuild) so the native module can't
  build; prereqs documented in ROADMAP P1.3. Interactive TUIs/REPLs still need PTY.
- **2026-06-14 (P1.2 done):** **Floating panels** — in-window float layer in
  `dock.ts` (+ `FloatPanel` in the layout model, persisted). Right-click a tab →
  **Float**; the panel detaches into a movable/resizable window (drag header,
  resize grip) with **Dock** to re-attach. Closes the "float any panel" pillar
  (OS multi-window deferred). Panel DOM is re-parented (state preserved), focus
  restored across re-render.
- **2026-06-14 (P1.2 pt1):** Flexible workbench — **window-state persistence**
  (`main/window-state.ts`, off-screen guard), **reopen-closed-panel** (Ctrl+Shift+T)
  - View:Explorer/Agent commands + **empty-state** UI, **tab reordering** (drag
    along the bar, thin caret) + drop into other groups, and **layout schema
    versioning** (discards stale/unknown-viewType layouts instead of "Unknown view").
    Remaining: floating/detached panels.
- **2026-06-14 (fix):** Pinned **chokidar to v3** (CommonJS). v5 is ESM-only and
  crashed the main process at runtime (`ERR_REQUIRE_ESM`) because electron-vite
  externalizes deps and `require()`s them in the CJS main bundle. Keep main-process
  deps CJS-compatible.
- **2026-06-14 (P1.1 done):** File-system **watching + reconciliation** (chokidar
  in `main/files.ts`, debounced `fs:changed` batches). The explorer auto-refreshes
  and each open editor reconciles with disk: clean buffers reload silently, dirty
  buffers prompt before discarding — and self-writes are ignored (disk == buffer).
  This closes **P0 #3** (agent/external edits now reflect in open editors instead
  of being clobbered).
- **2026-06-14 (P1.1):** Files & workspace (part 1/2). Extracted fs IPC into a
  focused `main/files.ts`; added **file operations** — create file/folder, rename,
  delete-to-trash (`shell.trashItem`), all workspace-sandboxed — surfaced via a
  reusable `workbench/context-menu.ts` and explorer header buttons, with
  **persistent tree expansion** (right-click anywhere, ＋/▤ in the header).
  Added **Quick Open (Ctrl+P)** — `fs:listFiles` workspace index + a fuzzy
  `workbench/quick-open.ts` picker + "Go to File…" command. Remaining: file-system
  watching + open-editor/explorer reconciliation.
- **2026-06-14 (refactor):** **SOLID decomposition of the editor god-class.**
  Established `docs/ARCHITECTURE.md` (layers, SOLID, host-interface pattern) and
  split `editor.ts` **2,131 → 1,631 lines** into focused modules: `theme.ts`
  (cached — fixes getComputedStyle-on-every-blink), `history.ts` (`UndoHistory`),
  `scrollbars.ts` (pure geometry), `columns.ts`/`indent.ts` (pure), `line-ops.ts`
  over a new `editor-host.ts` `EditingHost`, and `controllers/{find,completion}-controller.ts`
  (own their DOM, depend only on narrow host interfaces). Behavior-preserving;
  test suite grew 36 → 71. The render loop / selection / clipboard stay in the facade.
- **2026-06-14 (P1.0):** Editor correctness & display — **visual-column model**
  (`editor/columns.ts`): tab stops, wide-glyph (CJK/emoji) width, and
  code-point-aware caret movement/deletion (no more splitting surrogate pairs);
  all caret/selection/find/diagnostic/bracket/mouse positioning now goes through
  it. **Scrollbars** (vertical + horizontal, drag + click-to-jump).
  **Current-line highlight + indent guides.** **Large/binary-file guards** at
  open (5 MB cap, NUL-byte sniff) surfaced to the editor. +12 unit tests.
- **2026-06-14 (feat):** Power-editing pass — block **indent/outdent** (Tab /
  Shift+Tab, selection-aware, configurable `tabSize`), **toggle line comment**
  (Ctrl+/), **move / duplicate / delete line** (Alt+↑↓, Shift+Alt+↑↓,
  Ctrl+Shift+K), **add next occurrence** multi-cursor (Ctrl+D), **Go to Line**
  (Ctrl+G), and a status-bar **language + EOL** indicator. Pure indent helpers
  extracted to `editor/indent.ts` with tests. Agent gained **Stop/abort** with
  pending-approval cleanup. Fixed the `collapseToPrimary` primary-cursor
  inconsistency. All wired into the command palette.
- **2026-06-13 (feat):** Landed **New File** (Ctrl+N), **Save As** (Ctrl+Shift+S,
  native dialog, auto-authorizes the chosen dir), and **Run File** (F5 / ▶ run —
  saves then runs in a terminal by extension: py/js/ts/sh/rb/go). Closes P0 #4 and
  adds a basic run action. Editors are now mutable-path (untitled → saved). Also
  added auto-indent on Enter (carries the line's leading whitespace).
- **2026-06-13 (fix):** **Could not type at all** — focus sat on `<body>`, never
  the editor textarea. The canvas isn't focusable, so the browser's default
  mousedown handling stole focus back right after we set it; `onMouseDown` now
  `preventDefault()`s, and initial focus is deferred a frame (textarea was detached
  at construction). ([editor.ts](../src/renderer/src/editor/editor.ts))
- **2026-06-13 (fix):** **Typing died after one keystroke in file-backed editors.**
  `DockManager.render()` detached/re-attached every panel element, blurring the
  editor's textarea; the first edit triggers a dirty-state re-render, so focus was
  lost after the first character (scratch buffer was unaffected — it never marks
  dirty). `render()` now remembers the focused panel and restores focus after
  re-attaching. ([dock.ts](../src/renderer/src/workbench/dock.ts))
- **2026-06-13:** Initial audit. Landed P0 #1 (line endings), #2 (dirty-close/quit
  guards), #7 (fs IPC sandbox), and the test/lint/CI harness (vitest + ESLint +
  Prettier + GitHub Actions).
