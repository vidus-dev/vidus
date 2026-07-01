# Vidus — Detailed Roadmap (resumable plan)

> The precise, self-contained plan. Written so work can resume after context is
> lost. **Supersedes the status table in `IMPLEMENTATION_PLAN.md`** (that file is
> historical). Companions: `ARCHITECTURE.md` (how we build — SOLID/layers),
> `FEATURE_INVENTORY.md` (running checklist of what a real IDE needs vs what we have),
> `ARCHITECTURE_SEGMENTS.md` (the 23 segments A–W + AI), `PRODUCTION_GAPS.md`
> (triage + changelog). Last updated: 2026-06-30.
>
> **Product decision:** build a rock-solid IDE FIRST (Phase 1), then AI (Phase 2),
> then differentiators (Phase 3). Extensions deferred to Phase 1.5.
>
> **Status keys:** ✅ done · 🟦 in progress · ⬜ not started.
> **Verification gate (every change):** `npm run typecheck && npm run lint && npm test && npm run build` must pass. Refactors are behavior-preserving.

---

## Release milestones (what actually ships, when)

The phases below (1/2/3) are how we *build*; this is how we *ship*. They overlap —
we're deep into "engine" and starting to think about the first real release.

### v0.1 — internal alpha (basically ready now)

The goal is dogfooding, not the public. What we have is enough: it builds installers
for all three OSes, boots, edits, has LSP nav, a Node debugger, terminals, tasks, the
dock. To actually hand it to a few people we need:

- [ ] An app icon (`build/icon.*`) — cosmetic but it looks unfinished without one
- [ ] A build people can run past the OS warnings — either sign it, or ship unsigned
      with clear "it's unsigned" instructions (fine for a handful of testers)
- [ ] One honest crash-hunting pass on real repos (the on-disk log helps here)

That's days of work, mostly the icon + a signing decision. This release does **not**
have Git or AI — so it's "a promising editor," not "the product." Set expectations
accordingly.

### v0.2 — private beta (the first release that *means* something)

This is the bar for "someone could actually use it for a day." It needs the missing
IDE basics plus the first real slice of the AI story:

- [ ] **Git / source control** — SCM panel, gutter diff, a real **diff viewer**, stage/
      unstage/discard, commit, branch switch, push/pull. (The diff viewer is the keystone —
      the AI editor reuses it, so this isn't throwaway.)
- [ ] **Find in files** — project-wide search + replace.
- [ ] **AI chat with the codebase (K1)** + **@-context (K2)** + **multi-file diff edits
      (K3)** — the core loop: ask, get an answer grounded in the repo, apply edits you
      review as diffs. Reuses the Git diff viewer.
- [ ] **Signed installers + icons + auto-update live** — a real tagged `v0.2.0` release.

Rough order: Git+diff first, then find-in-files (cheap), then the AI slice on top of the
diff viewer, then signing/release. This is the milestone to aim the next stretch of work at.

### v0.3 — public beta (the daily-driver AI editor)

The AI stops being "a chat panel" and becomes the reason to use Vidus:

- [ ] **Inline completion (ghost text)** + **next-edit prediction** — the everyday magic
- [ ] **Code intelligence index (X)** — semantic + structural context so answers are good
- [ ] **Inline Ctrl+K (K4)** and **agent mode (K5)** (run tests → fix → repeat)
- [ ] Editor depth that people notice missing: **code actions**, folding, snippets
- [ ] Perf work as files grow: **piece-table buffer**, worker-thread tokenize

### v1.0 — the differentiators are true

The "AI you can trust near production" pitch is fully real:

- [ ] Persistent **project memory + knowledge graph (Y)**, **verification-first** agents,
      **checkpoints/time-travel**, **governance / local-only mode**
- [ ] **Multi-agent workflows (Z)**
- [ ] **Extensions API (Phase 1.5)**, onboarding, docs, and a stability/perf hardening pass

### The short answer to "is it ready?"

Ready to hand to a few testers as an unsigned alpha: yes, after an icon + a signing
call. Ready as a release that represents the product (AI-native, trustworthy): not
until **v0.2** — Git, find-in-files, and the chat→context→diff-edit slice. That's the
next concrete target.

---

## 0. Snapshot — what's DONE as of 2026-06-14

- **Foundations (pre-existing):** electron-vite + TS strict; secure window
  (contextIsolation+sandbox); canvas editor; dock (split/tabs/drag/persist);
  agent loop (multi-provider, approval-gated tools); LSP client (TS/Py:
  completion/hover/diagnostics); tree-sitter + regex highlighting; xterm terminal
  (command-runner, not PTY).
- **Tooling/process:** ✅ vitest (71 tests), ESLint (flat), Prettier, GitHub
  Actions CI (`.github/workflows/ci.yml`), package scripts.
- **P0 fixes:** ✅ line-ending detect/preserve; ✅ dirty-tab close + quit guards;
  ✅ `fs` IPC sandboxed to workspace roots; ✅ canvas-focus bug; ✅ CSP — _still ⬜_.
- **Editor features:** ✅ New File / Save As / Run File; ✅ block indent/outdent,
  toggle comment, move/dup/delete line, Ctrl+D, Go to Line; ✅ status bar lang+EOL;
  ✅ agent Stop/abort + approval-deadlock cleanup.
- **P1.0 editor correctness:** ✅ visual-column model (tabs + wide chars +
  code-point-aware caret/delete), ✅ scrollbars (V+H), ✅ current-line highlight +
  indent guides, ✅ large/binary-file guards.
- **Editor SOLID decomposition:** ✅ `editor.ts` 2,131→1,631; modules: `theme`,
  `history`, `columns`, `indent`, `scrollbars`, `line-ops`, `editor-host`,
  `controllers/{find,completion}-controller`.
- **P1.1 Files & workspace:** ✅ file ops (create/rename/trash) + reusable
  `context-menu` + persistent tree expansion; ✅ Quick Open (Ctrl+P) over
  `fs:listFiles`; ✅ chokidar watching + explorer/editor reconciliation (closed P0 #3).

---

## PHASE 1 — A proper IDE that works perfectly

### P1.0 Editor correctness & display — ✅ DONE

(visual columns, scrollbars, current-line/indent guides, file guards.)

### P1.2 Flexible workbench ⭐ — ✅ DONE (OS multi-window deferred)

**Goal:** "place any box anywhere" — the docking pillar. Files: `workbench/dock.ts`, `workbench/layout.ts`, `main/index.ts`, `main/window-state.ts`.

- [x] **Reopen-closed-panel** (Ctrl+Shift+T + command); **View: Explorer/Agent** focus-or-open commands.
- [x] **Empty-state UI** when all panels are closed (buttons to reopen Explorer/Agent/Terminal/Reset).
- [x] **Tab reordering** within a group (drag along the bar; thin caret indicator) + drop into other groups.
- [x] **Window-state persistence** (size/pos/maximized) — `main/window-state.ts`, off-screen guard.
- [x] **Layout schema versioning** — `LAYOUT_VERSION` + registry validation on load (discards stale/unknown-viewType layouts).
- [x] **Floating / detached panels** ★ — in-window floating layer (`FloatPanel` in
      layout; absolutely-positioned move/resize container re-parenting the panel
      element; Float/Dock via tab context menu; persisted).
- [ ] (deferred) **Multi-window** ★ — separate `BrowserWindow`s; per-window layout.
- **Acceptance:** any panel can float anywhere in the window; closing/reopening works; layout + window geometry survive restart.

### P1.3 Terminals — ✅ DONE (real PTY via node-pty)

**Goal:** "run any code" interactively. Files: `main/terminal.ts`, `workbench/terminal-panel.ts`.

- [x] **Real PTY via `node-pty`** — each terminal is a persistent pty running the
      user's shell; the renderer is a thin xterm view (forwards keystrokes, renders
      output). Interactive programs work (REPLs, vim, `git commit`, prompts).
- [x] **Resize → pty** (cols/rows on fit/observer).
- [x] Multiple terminals (openView) + run-from-editor (`runCommand` writes the line).
- [ ] Shell **profile** picker; live theme update on theme change (minor, later).

**Native-build notes (important for new machines / CI / packaging):**

- node-pty is a **native module**; build needs **VS Build Tools (MSVC) + Python** on
  Windows. After install: `npm i node-pty @electron/rebuild` then `npm run rebuild:native`
  (= `electron-rebuild -f -w node-pty`) to compile for **Electron's ABI**.
- **Spectre mitigation disabled** via **patch-package** (`patches/node-pty+1.1.0.patch`,
  reapplied by the `postinstall` script) so builds need only base VC tools — no extra
  Spectre-libs component. (Negligible security impact on a PTY bridge.)
- Windows gotcha hit during rebuild: **`NoDefaultCurrentDirectoryInExePath=1`** breaks
  node-pty's `GetCommitHash.bat` gyp step; clear it for the rebuild env if it recurs.
- **Packaging (P1.7):** electron-builder must `asarUnpack` node-pty's native binary
  and rebuild it per-OS in the CI matrix.

### P1.4 Run, tasks & language depth — ✅ DONE

Files: `main/lsp.ts`, `main/debug.ts`, `workbench/{problems,symbols,references,debug}-panel.ts`,
`workbench/list-picker.ts`, `services/{diagnostics,references,tasks,launch,lsp-config,debug-service}.ts`,
`editor/controllers/signature-controller.ts`, `lang/tree-sitter.ts`.

> Acceptance met and exceeded. Remaining ⬜ sub-items below are explicitly **stretch /
> Phase-1.x** items beyond P1.4's scope: **Python (and other) debugging via DAP adapters**
> (a large standalone feature — the built-in debugger is Node-only by design), **task-output →
> Problems** (task output is an interactive PTY stream, needs a separate capture path), and a
> **Tasks panel with live status** (same PTY-capture dependency).

- [x] **Problems panel** — workspace-wide diagnostics (`DiagnosticsStore`), grouped by
      file, click-to-navigate, + status-bar ✕/⚠ count. Populated by an LSP server when present.
- [x] **Find All References (Shift+F12)** — `lsp:references` (`textDocument/references`,
      `includeDeclaration`) → a results panel (`workbench/references-panel.ts` +
      `services/references.ts`, grouped by file, click-to-navigate). Wired to the editor
      key, palette, and context menu; opens on demand via `focusOrOpenView`. ⬜ inline
      line-text previews.
- [x] **Symbols outline** (zero-install) — tree-sitter-derived functions/classes/methods
      for the active file (TS/JS/PY/Go/Rust), click-to-reveal. **No language server needed**
      — uses the bundled grammars. (The "use anything else?" answer.)
- [x] Foundation: `Editor.revealPosition` + `openAt(path,line,col)` (queues reveal until load).
- [x] **LSP go-to-definition (F12), rename (F2), format (Shift+Alt+F)** — main `lsp.ts`
      requests + mappers; pure `lang/lsp-edits.ts` applies `TextEdit[]` (open editors,
      undoable; closed files written for workspace rename). Wired to keys/palette/native
      menu/context menu; degrades silently with no server. ✅ **status indicator**
      (status-bar `● LSP` per active editor: starting/ready/unavailable, with a tooltip
      nudging to install a server). ✅ **signature help** (`textDocument/signatureHelp` →
      a caret tooltip with the active parameter bold; opens on `(`/`,`, Ctrl+Shift+Space to
      force). ✅ **configurable servers** (`vidus.lsp.json` → `parseLspServers` → `lsp:setServers`,
      overrides/adds servers per languageId) + **idle shutdown** (a server with no open docs is
      killed after 5 min). _(Server is a local stdio subprocess — no network/API. Optional
      `npm i -g typescript-language-server` / `pip install pyright`.)_
- [x] **Task runner** — discovers npm scripts (`package.json`) + custom tasks
      (`vidus.tasks.json`) via a pure, tested `parseTasks`; a fuzzy **Run Task…** picker
      (generic `workbench/list-picker.ts`, Ctrl+Shift+B) runs the chosen task in the workspace
      terminal; **Rerun Last Task** (persisted). Palette + Terminal menu. ⬜ (stretch) Tasks
      panel with live status; ⬜ (stretch) task-output → Problems.
- [x] **Launch configs** — named Node debug targets from `vidus.launch.json`
      (`{ configurations: [{ name, program, args?, cwd? }] }`) via a pure, tested
      `parseLaunchConfigs`; a **Start Configuration…** picker (`workbench/launch-picker.ts`)
      resolves program/cwd against the root and starts the existing Node debugger (the
      `debug:start` chain now threads program `args`); **Restart Last Configuration**
      (persisted). ✅ also a **config selector** in the Debug panel toolbar. Palette + Run
      menu. ⬜ (stretch) non-Node launch types.
- [x] **Debugger — Node, zero-install** ★ — `main/debug.ts` drives the V8 Inspector over CDP
      (bundled `ws`), no external adapter. Gutter breakpoints (persisted) + paused-line
      highlight, call stack, variables, program output, full stepping; `debug-service.ts` +
      `debug-panel.ts`. F5 start/continue · Shift+F5 stop · F9 breakpoint · F10/F11/Shift+F11
      step (Run-without-debug moved to Ctrl+F5). ✅ **conditional breakpoints** (Add Conditional
      Breakpoint… → CDP `condition`), ✅ **watch expressions** (persisted, evaluated each pause),
      ✅ **variable-tree expansion** (lazy `getProperties`), ✅ **exception breakpoints**
      (none/uncaught/all, persisted, live). ⬜ (stretch) Python/other via DAP adapters.
- **Acceptance:** symbols outline works offline; diagnostics list navigable; (with a server)
  F12/F2/references/format/signature-help work; Node debugging with conditional/exception
  breakpoints, watch, and launch configs. ✅

### P1.5 Platform UX & shell — ✅ DONE

Files: `main/{menu,settings}.ts`, `workbench/{context-menu,settings-panel,notifications,welcome-panel,file-icons}.ts`,
`services/{theme-service,keybindings,settings-store}.ts`.

> Acceptance met: rebindable keys (Settings panel live chord capture), reload-free theme
> switching, toasts for errors/long tasks, right-click menus everywhere — and user prefs now
> persist to an on-disk `settings.json`. Remaining ⬜ are stretch/polish: per-workspace
> settings overlay, routing the editor's own text-editing keys through the keybinding service
> (deliberately deferred — large/risky for little gain), bigger theme gallery, terminal
> theming, walkthroughs.

- [x] **Context menus** for editor (cut/copy/paste, find/replace, comment, go-to-line,
      palette) & tabs (Float, Close / Close Others / Close All) via `context-menu.ts`.
- [x] **Native application menu** (File/Edit/View/Selection/Terminal/Help + macOS app/Window)
      — `main/menu.ts` builds the OS menu; clicks send `menu:invoke <commandId>` over IPC →
      renderer `commands.run`. Accelerators are display-only (`registerAccelerator: false`)
      so the keybinding service stays the single source of truth (no double-fire); real
      window/app roles register normally. Replaced the in-window menu bar.
- [x] **Configurable keybindings (workbench)** — `services/keybindings.ts`: normalized
      chord matcher (`eventToChord`) + chord→command map from each command's default
      `key` + extra accelerators + persisted user overrides; the global keydown handler
      now resolves through it; palette shows shortcuts. ✅ in-app rebinding UI (Settings
      panel, live chord capture). ⬜ (stretch) routing the editor's internal text-editing keys.
- [x] **Settings UI** — `workbench/settings-panel.ts`: searchable Preferences dock view
      (Appearance/theme, Editor/font, Keybindings with live chord capture + reset). Open
      with Ctrl+,. ✅ **on-disk JSON settings** (`settings.json` in userData via
      `main/settings.ts` + `SettingsStore`; theme/font/keybindings persist there).
      ⬜ (stretch) per-workspace vs user overlay.
- [x] **Theme switcher** — `ThemeService` + `data-theme` CSS themes (Auto/Dark/Light/
      Midnight/Solarized Light); reload-free via the `vidus:theme` event; picker on the
      status bar, View menu, and palette. ✅ file icons (`file-icons.ts`); ⬜ bigger gallery; ⬜ terminal theming.
- [x] **Notifications/toasts** — `workbench/notifications.ts` (`toasts`): info/success/
      warn/error + actions + async `confirm()` + `progress()`; replaced native alert/confirm
      dialogs (except the dock unsaved-close sync guard). ⬜ clickable status-bar items (git/LSP).
- [x] **Welcome / dashboard** — `workbench/welcome-panel.ts`: brand/tagline, quick-action
      cards (New File/Open Folder/Terminal/Palette/Settings/Theme), **recent folders**
      (persisted, click to reopen). Default tab on fresh layout; reopen via Help → Welcome.
      ⬜ walkthroughs.
- **Acceptance:** rebindable keys; theme switch without reload; toasts for errors/long tasks; right-click menus everywhere.

### P1.6 Design system & shell redesign — 🟦 IN PROGRESS

**Goal:** make Vidus _look_ like the reference mockup — see **`docs/DESIGN.md`** for the
full target + component inventory. Direction (decided 2026-06-14): **adopt the
visual language with a simpler layout** — refined design tokens → top-bar omnibox →
left activity bar (drives `dock.focusOrOpenView`) → polished tabs/headers/status bar →
minimap; only show panels with real content (Graph/Memory/Context/Diff/Symbols arrive
with their Phase 2/3 features). **Supersedes** the old "minimal / no activity bar"
design language.

- [x] **Pass 1 — chrome:** refreshed dark design tokens (palette, accent, radius/shadow/
      elevation); app-shell grid + **left activity bar** (icon rail → `focusOrOpenView`);
      centered **top-bar omnibox** (opens palette); polished dock group/tabs.
- [x] **Pass 2 (partial) — explorer:** collapsible **Open Editors** (active/dirty/close) + **Recent folders** sections via a new dock API (`listEditors`/`onLayoutChange`/
      `focusPanel`/`closePanelById`) + consistent section-header styling. ⬜ refined agent
      panel, more status-bar items.
- [x] **Pass 3 (partial) — layout UX:** `normalizeNode` flattens same-dir splits / drops
      empty groups / collapses single-child / renormalizes (runs each render; fixes "dragging
      messes the layout" + cleans persisted layouts). **Lock Layout** toggle (persisted,
      command + menu). ⬜ named **layout presets**; ⬜ drop-zone threshold tuning.
- [ ] **Pass 4 — cosmetic:** micro-animations, optional mascot/presence (last).

### P1.7 Ship the IDE — ✅ DONE (engineering); ⬜ release ops (certs/icons)

- [x] **CSP** (closes P0 #8) — `main/security.ts` sets a CSP response header on the renderer
      session: strict in prod (`'self'` scripts + `'wasm-unsafe-eval'`, no inline/remote/object/
      framing), dev-relaxed for Vite HMR; gated on `ELECTRON_RENDERER_URL`.
- [x] **safeStorage warning** (closes P0 #9) — `agent:setConfig` reports when a key was saved
      without OS encryption (no keyring); the agent panel warns it's stored in plain text.
- [x] **electron-builder per-OS** — Windows NSIS + **mac dmg (x64/arm64)** + **linux AppImage**;
      `asarUnpack` now includes **node-pty's native module**. ⬜ real app icons (`build/icon.*`);
      ⬜ file associations.
- [x] **Accessibility baseline** — keyboard-only focus ring (`:focus-visible`), aria-labels on
      icon-only activity-bar buttons (+ toolbar role), editor textarea labelled, decorative
      canvas/minimap `aria-hidden`. ⬜ full screen-reader **editor mirror**; ⬜ panel keyboard-nav audit.
- [x] **E2E smoke tests** (Playwright + Electron) — `e2e/smoke.spec.ts` launches the built app
      in an isolated user-data dir and asserts: the shell boots (activity bar, status bar), the
      command palette opens/closes via keyboard, and the secure preload bridge is present with no
      raw-Node leak. `npm run e2e` (builds first); a CI `e2e` job runs it under xvfb.
- [x] **Crash reporting + error logging** — `main/logging.ts`: `crashReporter` (local dumps,
      no upload), uncaught main exceptions/rejections + renderer errors appended to
      `userData/logs/main.log` (renderer forwards via a `log` bridge + global handlers, with a
      single toast).
- [x] **Auto-update wiring** — `main/updater.ts` (electron-updater) checks GitHub Releases on
      startup (packaged builds only) and offers a restart when an update downloads; **Help →
      Check for Updates…**. electron-builder `publish` points at `vidus-dev/vidus`.
- [x] **Release pipeline + signing config** — `.github/workflows/release.yml` builds on a `v*`
      tag across win/mac/linux and publishes; signing turns on automatically when
      `CSC_LINK`/`CSC_KEY_PASSWORD` (+ Apple notarization vars) are set as repo secrets.
- [ ] **Supply release assets/creds (operational):** real code-signing certs (Apple Developer
      ID + Windows cert) as CI secrets, and app icons in `build/` (`icon.{ico,icns,png}`).
- [ ] (stretch) full screen-reader **editor mirror** (a sizable a11y feature on the canvas editor).
- **Acceptance:** signed installer that auto-updates; green E2E smoke ✅; basic a11y pass ✅.
- **Status — engineering complete.** CSP + key-warning (P0s), cross-platform packaging, a11y
  baseline, E2E smoke, crash/error logging, auto-update, and a release/signing pipeline are all
  in. What remains is purely **operational** — certificates and icon art you supply as
  secrets/assets — plus the optional SR editor mirror.

---

## PHASE 1.5 — Extensions (deferred out of Phase 1)

Files: `main/extension-host.ts`(new), `services/extension-api.ts`(new).

- [ ] Extension API + host (commands, views, languages, themes) using the existing
      data-driven seams (CommandRegistry, ViewRegistry, LanguageDef, CSS-var themes).
- [ ] Install-from-folder, then a marketplace; sandboxed extension processes.
- **Decision:** staged — small typed API first, full host later. Keep seams stable.

---

## PHASE 2 — AI integration (the differentiator)

The gap vs Cursor. We have the plumbing (tool loop, file/terminal tools,
approvals, streaming, Stop); we lack the UX. Files: `main/agent.ts`,
`main/providers/*`, `workbench/agent-panel.ts`, new `lang/index/*`.

- [ ] **K1 Chat-with-codebase** — markdown rendering in the agent panel + clickable
      `file:line` references that open the editor at that line (jump-to-code).
- [ ] **K2 @-mentions + ambient context** — `@file`/`@symbol` autocomplete + content
      injection; auto-send active file / selection / diagnostics / git branch.
- [ ] **K3 Multi-file edits + Diff viewer** — batched edit plans; a real diff viewer
      with per-hunk accept/reject (never silently write); replace first-occurrence
      `edit_file` with robust patch application.
- [ ] **K4 Inline AI (Ctrl+K)** — selection → Explain/Refactor/Fix/Tests/Optimize;
      editor context menu; inline prompt + inline diff.
- [ ] **K5 Agent mode + terminal loop** — run-tests → read-output → fix → repeat;
      step/plan visibility; guardrails.
- [ ] **K6 Token economics** — token counting, history trimming/summarization, cost,
      in-panel model picker; OpenAI/Ollama **streaming**; conversation **persistence**;
      per-panel event scoping (panels currently collide on `agent:event`).
- [ ] **X Code Intelligence Index** — symbol + AST index built on startup (reuse
      tree-sitter), kept fresh via the watcher; **embeddings/vector** store for
      **semantic search**; query API feeding Quick Open / go-to-symbol / the agent.

---

## PHASE 3 — Differentiators (beat Cursor)

- [ ] **Y Agent Memory + Project Knowledge Graph** — persistent project memory
      (style/architecture/decisions across sessions); files↔functions↔classes↔APIs
      as a traversable graph; graph-augmented answers.
- [ ] **Z Multi-agent + Voice** — Architect/Coder/Reviewer/Tester roles; voice input.

---

## Cross-cutting follow-ups (do opportunistically)

- [ ] **`Document`/`EditingCore` model** — promote `editor-host.ts` `EditingHost`
      into a concrete model owning buffer+cursors+history+edit primitives; `Editor`
      becomes a pure view. Removes the adapter; natural home for line-ops/movement/clipboard.
- [ ] **Editor:** regex/whole-word find + find-in-files; code folding; minimap;
      column/box selection; add-cursor above/below; incremental undo; **piece-table** buffer.
- [ ] **Explorer:** file-type icons, drag-drop move, multi-select, git-status decorations.
- [ ] **Perf:** move tokenizer/tree-sitter parse off the main thread (worker).
- [ ] **Hygiene:** `npm audit` (dev-dep vulns); `web-tree-sitter` eval/externalize build warnings.

---

## Resume checklist (new session)

1. Read this file + `ARCHITECTURE.md` (conventions) + `PRODUCTION_GAPS.md` changelog (latest done).
2. Run the verification gate to confirm green baseline.
3. Pick the next ⬜ item, implement in the modular style, add tests for pure logic,
   keep it green, update the changelog + this file's statuses.

**Version control (2026-06-29):** repo is now under git and pushed to
`github.com/vidus-dev/vidus` (SSH via the `github.com-vidus` host alias / dedicated
`id_ed25519_vidus` key). History seeded as 8 logical commits (tooling → docs → core →
main → editor → lang → workbench → tests) on `main`.

**Next up (as of 2026-06-30):** ✅ **Find All References** (Shift+F12), ✅ the **task
runner** (Run Task… / Ctrl+Shift+B), and ✅ **launch configs** (Debug: Start Configuration…
from `vidus.launch.json`) all landed. the **LSP status
indicator**, **signature help**, **configurable LSP servers + idle shutdown**, the **Debug-panel
config selector**, and the full **debugger UX** (conditional + exception breakpoints, watch
expressions, variable-tree expansion) all landed — plus a SOLID cleanup extracting a generic
`ListPicker<T>`. **P1.4 and P1.5 are DONE** — P1.5 closed out with on-disk `settings.json`
(theme/font/keybindings via a `SettingsStore`). Next milestone: **P1.6** design-system polish
(pass 4) and then **P1.7** ship work (CSP, packaging, signing, E2E, a11y).
After that, the remaining **P1.5** polish (in-app keybinding rebind UI, on-disk JSON
settings). P1.0–P1.3 done; P1.4 + P1.5 partial.
