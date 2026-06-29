# Vidus — IDE Segments & Component Map

> Every part a production-grade IDE (VS Code / Cursor class) needs, divided into
> workstreams. Each segment lists its sub-components with status, so work can be
> planned and owned per-segment. Pair this with `PRODUCTION_GAPS.md` (the
> prioritized bug/gap backlog) — this file is the _structure_, that one is the _triage_.
>
> **Status:** ✅ done · 🟦 partial · ⬜ missing. Last mapped: 2026-06-14.

---

## A. Application Shell & Window

The OS-level frame everything lives in.

- ✅ Secure Electron window (contextIsolation, sandbox, no nodeIntegration)
- 🟦 Chrome: `autoHideMenuBar` only — ⬜ custom title bar / frameless chrome
- ⬜ Native application menu (File/Edit/View/…)
- ⬜ Multi-window support (only one `BrowserWindow`)
- ⬜ Window state persistence (size/position/maximized/zoom)
- ⬜ App lifecycle polish (single-instance lock, deep links, "open with")
- ⬜ Splash / fast-start, restore-on-relaunch

## B. Menus, Commands & Keybindings

How users invoke everything.

- ✅ Command registry + ⌘K palette (fuzzy)
- 🟦 Keybindings — functional but **hardcoded** in the editor/main; ⬜ user-configurable, ⬜ keymap file, ⬜ chord support, ⬜ per-context "when" clauses
- ⬜ Native menu bar + ⬜ right-click **context menus** (editor, tree, tabs)
- ⬜ Quick input / generic pickers (beyond the command palette)
- ⬜ Keyboard-shortcut cheat-sheet / discoverability

## C. Workbench & Layout (docking)

The panel system — a headline pillar.

- ✅ Recursive split/tab dock tree, drag-to-dock, resize, persistence, re-parent without state loss
- ⬜ **Floating panels / detached windows** (documented as done but not built)
- ⬜ Multi-window layout
- ⬜ Reopen-closed-panel + "+ add panel" + empty-state UI (closed panels are unrecoverable today)
- ⬜ Tab reordering within a group; tab overflow/scroll; pinned tabs
- ⬜ Layout presets / zen mode / maximize-panel
- ⬜ Layout schema versioning & migration

## D. Editor — Core (text · render · input)

The from-scratch editor foundation — the central pillar.

- ✅ `ITextBuffer` / `LineArrayBuffer`, EOL detect+preserve
- ✅ Canvas renderer w/ vertical virtualization, gutter, caret blink
- ✅ Cursor + selection model, multi-cursor, mouse drag/word/line select
- ✅ Horizontal scroll
- 🟦 Undo/redo — works but **full-document snapshots** (memory/perf); ⬜ incremental edits
- ✅ **Unicode / wide-char / tab-width** — visual-column model (`columns.ts`): tab stops, wide-glyph width, code-point-aware caret/delete
- ✅ Scrollbar UI (vert + horiz, drag/click-jump) — ⬜ minimap, ⬜ overview ruler
- ⬜ Piece-table buffer for large files
- ⬜ Word wrap

## E. Editor — Productivity Features

- ✅ Find/replace (incremental, case toggle) — ⬜ regex, ⬜ whole-word, ⬜ find-in-selection
- ✅ Auto-closing pairs, bracket matching, auto-indent on Enter
- ✅ Block indent/outdent, toggle comment, move/dup/delete line, Ctrl+D, Go to Line
- ✅ Completion popup (buffer + keyword + LSP merge)
- ✅ Current-line highlight + indent guides — ⬜ whitespace render, sticky scroll, rulers
- ⬜ Code folding, ⬜ column/box selection, ⬜ add-cursor above/below
- ⬜ Format document/selection, ⬜ snippets, ⬜ rename symbol, ⬜ multi-file edit

## F. Language Intelligence

- ✅ Stateful regex tokenizer + Tree-sitter highlighting (TS/JS/PY/JSON/CSS/Go/Rust)
- 🟦 LSP client (TS, Python): completion, hover, diagnostics only
- ⬜ Go-to-definition, find references, rename, signature help, code actions, formatting
- ⬜ **Problems panel** + diagnostic navigation (F8)
- ⬜ LSP status indicator, configurable servers, incremental sync, server lifecycle mgmt
- ⬜ Semantic tokens, inlay hints, breadcrumbs/symbol outline

## G. File Explorer & Workspace

- ✅ Lazy file tree, open folder, persisted root, open-file-in-tab
- ⬜ **File operations:** create / rename / delete / move / duplicate / drag-drop
- ⬜ Context menu, multi-select, cut/copy/paste, reveal-in-OS, copy-path
- ⬜ File-type **icons**, ⬜ git status decorations
- ⬜ **File-system watching** (external changes) + expansion-state persistence
- ⬜ Multi-root workspaces, ⬜ `.gitignore`-aware filtering

## H. Search

- ✅ In-file find/replace
- ⬜ **Quick Open / Go-to-File (Ctrl+P)** + workspace file index
- ⬜ **Find-in-files / replace-in-files** (project-wide, with results panel)
- ⬜ Go-to-symbol (file + workspace), ⬜ search history, ⬜ include/exclude globs

## I. Source Control (Git)

Currently **entirely absent** — major for a production IDE.

- ⬜ SCM view (changes, staging, commit)
- ⬜ Inline diff / gutter change markers / diff editor
- ⬜ Branch/checkout/pull/push/merge UI, ⬜ history & blame
- ⬜ Conflict resolution, ⬜ multiple providers

## J. Terminal

- 🟦 Command-runner backend (spawn per command) + xterm view, run-from-editor, multiple terminals
- ⬜ **Real PTY** (node-pty) — interactive TUIs, prompts, REPLs
- ⬜ Command history (↑/↓), tab-completion, resize→child (cols/rows)
- ⬜ Shell profiles/picker, split terminals, persistent scrollback, live theming

## K. AI Workflows (the differentiator)

> The real gap vs. Cursor is here, not layout. This is one segment in name but
> **seven sub-workstreams** — it's the product. We have the plumbing (tool-use
> loop) but little of the UX layer on top.

**K0 — Agent core (foundation):**

- ✅ Local tool-use loop, multi-provider, approval-gated writes, Stop/abort, encrypted keys
- 🟦 Streaming (Anthropic only) — ⬜ OpenAI/Ollama streaming
- ⬜ Conversation persistence + history + multiple sessions; ⬜ per-panel event scoping (panels collide); ⬜ MCP; ⬜ delete/rename/move tools

**K1 — Chat with codebase:** 🟦 tools can search/read/answer — ⬜ clickable `file:line` refs, ⬜ jump-to-code, ⬜ markdown rendering, ⬜ answer quality tuned for navigation ("where is auth implemented?")

**K2 — @-mentions & ambient context:** ⬜ `@file` / `@symbol` autocomplete + injection; ⬜ **implicit context** (active file, selection, nearby symbols, diagnostics, git branch) sent automatically; ⬜ context/token budget UI

**K3 — Multi-file edits & diff review:** ⬜ batched multi-file plans; ⬜ **diff viewer with per-hunk accept/reject** (never silently write); ⬜ replace first-occurrence `edit_file` with robust patch application

**K4 — Inline AI (Ctrl+K):** ⬜ selection → Explain / Refactor / Fix Bug / Add Tests / Optimize; ⬜ editor context menu; ⬜ inline prompt + inline diff preview

**K5 — Agent mode (autonomous):** 🟦 the loop is autonomous — ⬜ a distinct "agent mode" UX, ⬜ **run-tests → read-output → fix → repeat-until-green** harness, ⬜ step/plan visibility, ⬜ guardrails/limits

**K6 — Conversation/token economics:** ⬜ token counting, ⬜ history trimming/summarization, ⬜ cost display, ⬜ model picker in-panel

**K7 — Advanced (beats Cursor):** ⬜ **multi-agent** (Architect/Coder/Reviewer/Tester); ⬜ **voice coding** (speech → command); these build on X/Y below

## L. Debugging, Run & Tasks

- 🟦 "Run File" (extension → terminal command)
- ⬜ **Debug Adapter Protocol** client: breakpoints, step, watch, call stack, variables
- ⬜ Run/launch configurations, ⬜ task runner (build/test/lint), ⬜ Problems panel integration
- ⬜ Test explorer / inline test running

## M. Settings & Configuration

- 🟦 Font family/size pickers (status bar) + persisted; tabSize (editor option, no UI)
- ⬜ **Settings UI** (searchable) + JSON settings file
- ⬜ Keybinding editor, ⬜ per-workspace vs user settings, ⬜ settings sync/profiles

## N. Theming & Appearance

- ✅ CSS-variable theming, light/dark via `prefers-color-scheme`
- ⬜ **Theme switcher** + theme gallery (the "all themes" pillar has no UI)
- ⬜ Custom/importable themes, ⬜ high-contrast, ⬜ file/product icon themes
- ⬜ Per-theme syntax token editing, ⬜ font ligatures

## O. Notifications, Status & Feedback

- ✅ Status bar (position, language, EOL, font)
- ⬜ Toast/notification center (errors, prompts, actions)
- ⬜ Progress indicators (long tasks, LSP indexing, agent runs)
- ⬜ Status-bar items API (git branch, LSP state, line-ending/encoding clickable)

## P. Welcome / Dashboard / Onboarding

- ⬜ Welcome / start page (recent projects, new file, clone repo, walkthroughs)
- ⬜ Recent folders/files list, ⬜ "get started" tips, ⬜ release notes

## Q. Extensibility (plugins)

- ⬜ Extension/plugin API + host (commands, views, languages, themes)
- ⬜ Marketplace / install-from-file, ⬜ sandboxed extension processes
- (Optional for v1, but defines "platform vs app")

## R. Persistence & Session State

- ✅ Layout, workspace folder, font, open editors (file tabs) restore
- ⬜ Recent workspaces, ⬜ unsaved/"hot-exit" buffer restore, ⬜ per-file cursor/scroll memory
- ⬜ Window state, ⬜ undo history across sessions (optional)

## S. Performance & Scalability

- ✅ Viewport virtualization, cached widest-line, debounced re-parse
- ⬜ **Large-file / binary-file guards** (open-time)
- ⬜ Move tokenizer/Tree-sitter parse off the main thread (Web Worker)
- ⬜ Incremental undo + piece table, ⬜ theme read cached off the blink path
- ⬜ Startup-time budget, lazy-load WASM grammars

## T. Security & Privacy

- ✅ Process isolation, fs IPC sandboxed to workspace roots
- 🟦 Secret storage via `safeStorage` (⬜ warn on plaintext fallback)
- ⬜ **Content-Security-Policy**, ⬜ permission model for tools/extensions
- ⬜ Workspace trust, ⬜ redaction in logs/telemetry

## U. Packaging, Updates & Telemetry

- 🟦 electron-builder scripts present — ⬜ builder config per-OS, icons, file associations
- ⬜ Code signing / notarization, ⬜ **auto-update**
- ⬜ Crash reporting, ⬜ opt-in telemetry, ⬜ first-run/EULA

## V. Quality: Testing, Lint, CI

- ✅ Vitest unit tests, ESLint, Prettier, GitHub Actions CI
- ⬜ Broader unit coverage (editor command logic), ⬜ integration tests
- ⬜ **E2E / UI tests** (Playwright + Electron), ⬜ visual-regression, ⬜ perf benchmarks

## W. Accessibility & Internationalization

- ⬜ Screen-reader support for the canvas editor (ARIA, accessible textarea mirror)
- ⬜ Full keyboard navigation across panels, ⬜ focus management/outlines
- ⬜ High-contrast, reduced-motion, font-scaling
- ⬜ Localization / RTL

## X. Code Intelligence Index

The shared brain behind semantic search, Quick Open, go-to-symbol, _and_ the agent.
Currently **nothing is indexed** — the agent re-greps every time.

- ⬜ **Symbol index** (functions/classes/methods/imports) built on startup + kept fresh on edit/watch
- ⬜ **AST index** per file (Tree-sitter already in-tree — reuse it)
- ⬜ **Embeddings / vector store** for semantic ("where do we validate permissions?") search
- ⬜ Dependency / call graph extraction; ⬜ incremental re-index; ⬜ on-disk cache
- ⬜ Query API consumed by H (Quick Open / find-symbol) and K (agent context)

## Y. Agent Memory & Project Knowledge Graph

Vidus's intended long-term differentiator — **absent today**, and was missing from the original map.

- ⬜ **Persistent project memory:** coding style, architecture, decisions, past discussions — survives across sessions/weeks
- ⬜ Memory store + retrieval (what's relevant to _this_ prompt) + user-visible/editable memory
- ⬜ **Project knowledge graph:** files ↔ functions ↔ classes ↔ APIs ↔ business logic as a traversable graph
- ⬜ Graph-augmented answers ("how does the payment flow work?") — stronger than pure RAG
- ⬜ "Why was this decided?" recall months later

## Z. Multi-Agent Orchestration & Alternative Input

- ⬜ Role agents (Architect → Coder → Reviewer → Tester) that collaborate on a task
- ⬜ Orchestration UX (who's doing what, hand-offs, combined diff)
- ⬜ **Voice input** (speech-to-command), ⬜ read-back / narration (optional)

---

## Minimum bar for "production-grade v1"

A credible daily-driver IDE needs, at minimum, these segments solid:
**D, E, F (editor + IntelliSense), C (layout), G + H (files + quick-open + project search),
I (git), J (real terminal), K (agent), B + M + N (commands/settings/theming UI),
O (notifications), T (CSP/secrets), U (installer + updates), V (tests/CI).**
Debugging (L), Extensibility (Q), and full A11y/i18n (W) can follow v1 but are
expected of a mature product.

## Roadmap — IDE-first (product decision, 2026-06-14)

> Direction: build a **proper IDE that works perfectly first** — runs any code,
> fully flexible/dockable panes, real terminals, extensions — _then_ layer AI on
> top, then the differentiators. AI segments (K/X/Y/Z) are intact but move to
> Phase 2. Note: "works perfectly + extensions + debugger" is essentially
> rebuilding VS Code's core — scope the big rocks (★) deliberately.

### PHASE 1 — A proper IDE that works perfectly

**P1.0 Editor correctness & display** ✅ (so editing is flawless):
D — Unicode/wide-char/tab width ✅ · scrollbars (V+H) ✅ · current-line highlight + indent guides ✅ · S — large/binary-file guards ✅ (5 MB cap + NUL-byte binary refusal). (Have: buffer/EOL, h-scroll, multi-cursor, find, indent/comment/move-line, undo.)

**P1.1 Files & workspace** ✅ (a real workspace):
G — explorer file ops (create/rename/delete via trash + context menu + persistent expansion) ✅ · **file-system watching** (chokidar) + open-editor/explorer reconciliation ✅ · icons/drag-drop/multi-select ⬜ · H — **Quick Open (Ctrl+P)** ✅ + project find/replace ⬜.

**P1.2 Flexible workbench** ("place any box anywhere"):
C — **floating / detached panels** ★ ⬜ · multi-window ★ ⬜ · reopen-closed-panel + "+ add panel" + empty-state ⬜ · tab reorder/pin/overflow ⬜ · layout presets ⬜ · A — window-state persistence ⬜.

**P1.3 Terminals that fully work** ("run any code", interactive):
J — **real PTY (node-pty)** ★ ⬜ · history (↑/↓) ⬜ · resize→child ⬜ · multiple/split + profiles ⬜.

**P1.4 Run, tasks & language depth:**
L — run/launch configs + task runner + **Problems panel** ⬜ · F — LSP go-to-def/refs/rename/format/signature-help + status + more servers 🟦 · **Debugging (DAP)** ★ ⬜ (could slip to P1.5).

**P1.5 Platform UX & shell** (feels like a real app):
A/B — native menu + **context menus** + **configurable keybindings** ⬜ · M — **settings UI** + keybinding editor ⬜ · N — **theme switcher** + gallery + file icons ⬜ · O — notifications/toasts + progress + status-bar items ⬜ · P — welcome/dashboard ⬜.

**Phase 1.5 Extensions** ★★ (decision 2026-06-14: **deferred out of Phase 1**):
Finish the IDE core first; build Q (extension API + host, then marketplace) as a
dedicated phase right before Phase 2. Design the seams now — command registry,
view registry, language defs, and CSS-variable themes are already data-driven
extension points; keep them stable so the host can plug in later.

**P1.7 Ship the IDE:**
T — CSP + secret-key warning ⬜ · U — electron-builder config/icons/**signing + auto-update** ⬜ · V — **E2E tests** (Playwright+Electron) ⬜ · W — a11y baseline (keyboard nav + screen-reader mirror) ⬜.

### PHASE 2 — AI integration

K0–K7 then X: chat-with-codebase → @mentions+ambient context → diff viewer+multi-file → inline Ctrl+K → agent/terminal test-fix loop → code-intelligence index + semantic search.

### PHASE 3 — Differentiators

Y (agent memory + knowledge graph) · Z (multi-agent + voice).

> ★ = large, often-underestimated rock. **node-pty** needs native build tooling
> (VS Build Tools on Windows). **Floating/multi-window** touches the dock core.
> **Debugger (DAP)** and **extension host** are each big enough to be their own
> phase. Decide P1.6 scope explicitly before committing.
