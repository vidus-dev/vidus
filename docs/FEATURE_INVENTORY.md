# Vidus — IDE Feature Inventory (implementation reference)

> The master catalogue of features a modern IDE (VS Code / Cursor class) is
> expected to have, each mapped to **what Vidus has today**. Use this to plan
> work and to be honest about the gap to a daily-driver editor.
>
> Companions: `ROADMAP.md` (the sequenced plan), `ARCHITECTURE_SEGMENTS.md`
> (segments A–W + AI), `PRODUCTION_GAPS.md` (triage + changelog),
> `ARCHITECTURE.md` (how we build). Last updated: 2026-06-30.
>
> **Status:** ✅ done · 🟦 partial · ⬜ not started.
> **Priority:** P0 (table-stakes for a usable IDE) · P1 (expected) · P2 (nice-to-have/advanced).

---

## Summary — where Vidus stands

Phase 1 (a working editor core) is **done**: editing, LSP nav, a Node debugger,
terminals, tasks, dock layout, themes, settings, packaging, and a release pipeline.
The honest gaps to "VS Code/Cursor parity" are **three big missing pillars** plus
depth/polish:

1. **Source control (Git)** — none yet. The single biggest daily-driver gap.
2. **Project-wide search** (find/replace in files) — none yet.
3. **Extensions** — none yet (the VS Code ecosystem).
4. **AI workflows** — plumbing exists, UX doesn't (this is Cursor's whole point — Phase 2).

Plus editor depth (folding, word-wrap, large-file perf) and language breadth.

---

## A. Text editing core

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| Multi-cursor caret/selection, code-point aware | P0 | ✅ | visual-column model (tabs/CJK/emoji) |
| Find / replace (regex, whole-word, case) | P0 | ✅ | `editor/find-matcher.ts` |
| Syntax highlighting (tree-sitter + regex fallback) | P0 | ✅ | bundled grammars, no LSP needed |
| Bracket matching + bracket-pair colorization | P1 | ✅ | |
| Auto-indent, block indent/outdent, toggle comment | P0 | ✅ | |
| Move / duplicate / delete line, Ctrl+D add-next | P1 | ✅ | |
| Undo / redo | P0 | 🟦 | works, but **full-document snapshots** (O(n)×N) — needs piece-table |
| Scrollbars (V/H) + minimap | P1 | ✅ | |
| Current-line highlight, indent guides | P1 | ✅ | |
| Large/binary-file guards | P0 | ✅ | 5 MB cap + NUL sniff |
| **Code folding** | P1 | ⬜ | by indent + LSP folding ranges |
| **Word wrap** | P1 | ⬜ | |
| **Add cursor above/below**, column/box selection | P1 | ⬜ | |
| **Multiple selections from find** ("select all matches") | P1 | ⬜ | |
| **Sticky scroll** (pinned scope headers) | P2 | ⬜ | |
| **Breadcrumbs** (path + symbol trail) | P2 | ⬜ | |
| **Whitespace render, EOL render, rulers** | P2 | ⬜ | |
| **Inline/inlay hints** (types, param names) | P2 | ⬜ | LSP `inlayHint` |
| **Snippets** (tab-stops, placeholders) | P1 | ⬜ | |
| **Drag-to-move text**, smart copy/paste | P2 | ⬜ | |
| **Piece-table / rope buffer** (large-file perf) | P1 | ⬜ | replaces line-array + snapshot undo |

## B. Language intelligence (LSP / semantic)

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| Completion (LSP + local) | P0 | ✅ | merged popup |
| Hover (type info) | P0 | ✅ | |
| Diagnostics + Problems panel | P0 | ✅ | workspace-wide store |
| Go to definition (F12) | P0 | ✅ | |
| Find all references (Shift+F12) | P0 | ✅ | results panel |
| Rename symbol (F2) | P0 | ✅ | cross-file |
| Format document | P1 | ✅ | |
| Signature help | P1 | ✅ | param tooltip |
| LSP status indicator + configurable servers + idle shutdown | P1 | ✅ | `vidus.lsp.json` |
| Symbols outline (tree-sitter, zero-install) | P1 | ✅ | |
| **Code actions / quick fixes** (lightbulb) | P0 | ⬜ | LSP `codeAction` — big one |
| **Go to type def / implementation / declaration** | P1 | ⬜ | |
| **Call hierarchy / type hierarchy** | P2 | ⬜ | |
| **Document highlights** (highlight symbol occurrences) | P1 | ⬜ | |
| **Semantic token highlighting** | P2 | ⬜ | beyond tree-sitter |
| **Workspace symbol search** (Ctrl+T) | P1 | ⬜ | |
| **Rename preview** (refactor preview pane) | P2 | ⬜ | |
| **Format on save / format selection / range** | P1 | ⬜ | |
| **Folding ranges from LSP** | P2 | ⬜ | |
| **More languages out of the box** | P1 | 🟦 | TS+Python default; others via config |

## C. Search & navigation

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| Quick Open file (Ctrl+P, fuzzy) | P0 | ✅ | |
| Go to line (Ctrl+G) | P1 | ✅ | |
| Command palette | P0 | ✅ | |
| In-file find/replace | P0 | ✅ | |
| **Find in files** (project-wide search) | P0 | ⬜ | **major gap** — ripgrep-style |
| **Replace in files** (across project, preview) | P0 | ⬜ | |
| **Go to symbol in file / workspace** | P1 | 🟦 | outline exists; no Ctrl+Shift+O / Ctrl+T pickers |
| **Back/forward navigation history** | P1 | ⬜ | Alt+←/→ |
| **Bookmarks** | P2 | ⬜ | |
| **Search & replace with regex + globs + include/exclude** | P1 | ⬜ | |

## D. Files & workspace

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| Explorer tree + create/rename/trash | P0 | ✅ | context menu, persistent expansion |
| File-system watching + editor reconciliation | P0 | ✅ | chokidar |
| Open Editors + Recent folders sections | P1 | ✅ | |
| File-type icons | P2 | ✅ | |
| New file / Save / Save As / dirty guards | P0 | ✅ | |
| **Drag-drop move, multi-select, copy/cut/paste in tree** | P1 | ⬜ | |
| **Multi-root workspaces / `.code-workspace`** | P2 | ⬜ | |
| **File compare (diff two files)** | P1 | ⬜ | shared with SCM diff viewer |
| **Auto-save** (afterDelay / onFocusChange) | P1 | ⬜ | |
| **Trash / timeline / local history** | P2 | ⬜ | |

## E. Source control (Git) — ❗ entire pillar missing

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| **SCM panel** (changes, staged, click-to-diff) | P0 | ⬜ | aider's `repo.py` is a good model |
| **Inline diff / gutter decorations** (added/removed/modified) | P0 | ⬜ | |
| **Diff viewer** (side-by-side + inline, per-hunk) | P0 | ⬜ | reused by AI multi-file edits |
| **Stage / unstage / discard (file + hunk)** | P0 | ⬜ | |
| **Commit** (+ amend, message box) | P0 | ⬜ | |
| **Branch create/switch/merge, push/pull/fetch, sync** | P0 | ⬜ | |
| **Blame / annotations** | P1 | ⬜ | |
| **History / log / file history** | P1 | ⬜ | |
| **Merge-conflict resolution UI** | P1 | ⬜ | |
| **Stash, cherry-pick, rebase helpers** | P2 | ⬜ | |
| **GitHub/PR integration** | P2 | ⬜ | |
| **AI commit messages** | P1 | ⬜ | aider `get_commit_message` — ties to AI |

## F. Run & debug

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| Node debugger (zero-install, CDP) | P1 | ✅ | breakpoints, stepping, call stack |
| Conditional + exception breakpoints | P1 | ✅ | |
| Watch expressions + variable-tree expansion | P1 | ✅ | |
| Launch configs (`vidus.launch.json`) + panel selector | P1 | ✅ | |
| Run file by type | P1 | ✅ | |
| **Debug other languages via DAP adapters** (Python, Go…) | P1 | ⬜ | generalize beyond Node/CDP |
| **Logpoints, data/function breakpoints** | P2 | ⬜ | |
| **Debug console (REPL while paused)** | P1 | ⬜ | `evaluate` exists; no console UI |
| **Remote / attach debugging** | P2 | ⬜ | |
| **Inline values while debugging** | P2 | ⬜ | |

## G. Terminal & tasks

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| Real PTY terminal (node-pty), multiple | P0 | ✅ | |
| Resize → pty, run-from-editor | P1 | ✅ | |
| Task runner (npm scripts + `vidus.tasks.json`) | P1 | ✅ | Run Task…, Rerun Last |
| **Shell profile picker, split terminals, terminal theming** | P2 | ⬜ | |
| **Task output → Problems** (parse compiler/linter errors) | P1 | ⬜ | needs output capture path |
| **Task dependencies / compound tasks / watch tasks** | P2 | ⬜ | |
| **Terminal links** (file:line, URLs clickable) | P2 | ⬜ | |

## H. Workbench / layout / UI

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| Dock: split / tabs / drag / float / persist | P0 | ✅ | recursive tree, normalize |
| Activity bar + status bar + top-bar omnibox | P1 | ✅ | |
| Reopen closed tab, empty-state, layout versioning | P1 | ✅ | |
| Lock layout | P2 | ✅ | |
| Notifications / toasts + async confirm/progress | P1 | ✅ | |
| Welcome / dashboard + recent folders | P1 | ✅ | |
| **Multiple OS windows** (separate BrowserWindows) | P1 | ⬜ | deferred |
| **Named layout presets / zen mode / centered layout** | P2 | ⬜ | |
| **Editor groups grid, pinned tabs, preview tabs** | P2 | 🟦 | groups via dock; no pin/preview |
| **Walkthroughs / getting-started** | P2 | ⬜ | |

## I. Settings, themes, keybindings

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| On-disk `settings.json` + Settings UI | P0 | ✅ | `SettingsStore` |
| Theme switcher (multiple, reload-free) | P1 | ✅ | |
| Configurable keybindings + in-app rebind UI | P1 | ✅ | chord capture |
| Font family/size | P1 | ✅ | |
| **Per-workspace settings** (`.vidus/settings.json` overlay) | P1 | ⬜ | |
| **Settings search / JSON editor / schema validation** | P2 | 🟦 | searchable UI; no raw JSON editor |
| **Theme marketplace / import VS Code themes** | P2 | ⬜ | |
| **Editor-keys through keybinding service** | P2 | ⬜ | deliberately deferred |

## J. Extensibility — ❗ pillar missing (Phase 1.5)

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| **Extension API + host** (commands, views, languages, themes) | P1 | ⬜ | data-driven seams already exist (registries) |
| **Install from folder, then a marketplace** | P2 | ⬜ | |
| **Sandboxed extension processes** | P1 | ⬜ | |
| **Settings/keybinding contributions from extensions** | P2 | ⬜ | |

## K. AI features — ❗ the differentiator (Phase 2/3)

> Plumbing exists today: provider-agnostic agent loop (`main/agent.ts`),
> Anthropic/OpenAI providers, path-sandboxed file/terminal tools, approval gating,
> streaming, Stop. What's missing is the **UX and the context engine**. The
> reference design below borrows from **aider** (on disk at `Desktop/aider`).

| Feature | Pri | Status | Notes / aider reference |
| --- | --- | --- | --- |
| **Chat with codebase** (markdown render, clickable `file:line`) | P0 | ⬜ | K1 |
| **@-mentions + ambient context** (file/symbol/selection/diagnostics) | P0 | ⬜ | K2; aider `/add`, `/read-only` |
| **Multi-file edits + real diff viewer** (per-hunk accept/reject) | P0 | ⬜ | K3; aider edit formats: **editblock (search/replace)**, **udiff**, **whole-file**, **patch** |
| **Inline AI (Ctrl+K)**: explain/refactor/fix/tests/optimize + inline diff | P0 | ⬜ | K4 |
| **Agent mode + terminal loop** (run tests → read → fix → repeat) | P1 | ⬜ | K5; aider `/test`, `/lint`, `/run` |
| **Chat modes**: ask / code / architect | P1 | ⬜ | aider `AskCoder` / `EditBlockCoder` / `ArchitectCoder` |
| **Token economics**: counting, trimming/summarization, cost, model picker | P1 | ⬜ | K6; aider `/tokens`, `/model` |
| **Conversation persistence + per-panel event scoping** | P1 | ⬜ | panels currently collide on `agent:event` |
| **OpenAI/Ollama streaming** | P1 | 🟦 | Anthropic streams; others non-stream |
| **Code Intelligence Index** (symbol/AST index + embeddings, semantic search) | P0 | ⬜ | X; aider **repo-map** (tree-sitter tags + PageRank-ranked context) |
| **AI commit messages / PR descriptions** | P1 | ⬜ | aider `get_commit_message` |
| **Apply-from-chat / "apply this code block"** | P0 | ⬜ | reuses diff viewer |
| **Web/docs context fetch** | P2 | ⬜ | aider `/web`, `scrape.py` |
| **Voice input** | P2 | ⬜ | Z; aider `/voice` |
| **Project memory / knowledge graph** (decisions, style, files↔symbols) | P2 | ⬜ | Y |
| **Multi-agent roles** (Architect/Coder/Reviewer/Tester) | P2 | ⬜ | Z |

## L. Platform / packaging / quality

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| Secure posture (contextIsolation + sandbox + no nodeIntegration) | P0 | ✅ | |
| CSP | P0 | ✅ | response header, prod-strict |
| Path-sandboxed fs IPC; safeStorage + plaintext warning | P0 | ✅ | |
| Crash reporting (local) + on-disk error log | P1 | ✅ | |
| electron-builder (win/mac/linux) + auto-update wiring | P1 | ✅ | GitHub Releases feed |
| Release CI (tag → build → publish) | P1 | ✅ | signing auto-on with secrets |
| Unit tests (Vitest) + lint + format + CI | P0 | ✅ | 174 tests |
| E2E smoke (Playwright + Electron) | P1 | ✅ | 3 tests, xvfb CI |
| **Code signing certs + notarization (real)** | P0 | ⬜ | operational (supply certs) |
| **App icons** | P1 | ⬜ | `build/icon.*` design assets |
| **Telemetry / usage analytics (opt-in)** | P2 | ⬜ | |
| **Error reporting upload (Sentry/DSN)** | P2 | ⬜ | crashReporter local-only today |

## M. Performance & scale

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| **Off-main-thread tokenize/parse (worker)** | P1 | ⬜ | tree-sitter on worker |
| **Piece-table buffer + incremental undo** | P1 | ⬜ | replaces snapshot undo |
| **Virtualized rendering for huge files** | P1 | 🟦 | viewport virtualization exists; buffer/undo don't scale |
| **Cache theme reads off the blink frame** | P2 | 🟦 | theme cached; audit remains |
| **Lazy/iterative repo indexing** | P1 | ⬜ | pairs with AI index (X) |

## N. Accessibility & i18n

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| Keyboard focus ring (`:focus-visible`) | P1 | ✅ | |
| ARIA on icon nav + labelled editor textarea | P1 | ✅ | |
| **Screen-reader editor mirror** (read/announce content + caret) | P1 | ⬜ | canvas editor needs an off-screen text model |
| **Full keyboard nav audit across panels** | P1 | 🟦 | |
| **High-contrast theme, reduced motion** | P2 | ⬜ | |
| **Localization / i18n** | P2 | ⬜ | |

## O. Collaboration / remote (advanced)

| Feature | Pri | Status | Notes |
| --- | --- | --- | --- |
| **Remote development** (SSH / containers / WSL) | P2 | ⬜ | |
| **Live share / real-time collaboration** | P2 | ⬜ | |
| **Notebooks (.ipynb)** | P2 | ⬜ | |
| **Settings sync across machines** | P2 | ⬜ | |

---

## Recommended next order (highest leverage first)

1. **Git / source control (E)** — the biggest daily-driver gap; also unlocks the
   diff viewer that AI multi-file edits (K3) reuse, and AI commit messages.
2. **Find in files (C)** — project-wide search/replace; table-stakes.
3. **Phase 2 AI (K)** — the differentiator: K1 chat → K2 context → K3 diff edits →
   K4 inline → X index. (Cursor's whole value proposition.)
4. **Editor depth (A/B)** — code actions, folding, snippets, word-wrap; large-file
   perf (piece-table + worker) as files grow.
5. **Extensions (J)** — long-term ecosystem play; seams already exist.

## Aider reference map (on disk: `Desktop/aider/aider/`)

- **Edit formats** (`coders/`): `editblock` (search/replace blocks), `udiff`
  (unified diff), `wholefile`, `patch`, plus `architect`/`ask`/`context` modes →
  informs **K3** (multi-file edits) and AI **chat modes**.
- **Repo map** (`repomap.py`): tree-sitter "tags" (defs/refs) ranked by graph
  centrality (PageRank) to build a token-budgeted codebase summary → informs **X**
  (Code Intelligence Index) and **K2** (ambient context selection).
- **Git** (`repo.py`): tracked/dirty files, diffs, auto-commit, AI commit messages
  → informs **E** (SCM) and AI commit UX.
- **Slash commands** (`commands.py`): `/add /read-only /ask /code /architect /diff
  /commit /undo /lint /test /run /map /tokens /model /web /voice` → a menu of AI
  affordances to mirror in the agent panel.
- **Linit/test loop** (`linter.py`, `/test`): run → capture → feed errors back →
  informs **K5** (agent terminal loop).
