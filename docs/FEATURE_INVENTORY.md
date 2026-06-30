# Where we are vs. a "real" IDE

This is our running checklist of what a daily-driver editor (think VS Code, and
Cursor on top of it) actually needs, and how much of it Vidus has. We started it
after shipping Phase 1 so we'd stop kidding ourselves about being "done" — the
editor core is solid, but there are whole pillars we haven't touched.

`[x]` = working, `[~]` = partial / rough edges, `[ ]` = not started. Last updated 2026-06-30.

## The short version

Phase 1 got us a genuinely usable editor: typing, find, LSP navigation, a Node
debugger, real terminals, tasks, the dock, themes, settings, packaging. What's
conspicuously missing if you tried to live in it day to day:

- **Git.** There's no source control at all. This is the one that would make
  someone close the app and go back to VS Code.
- **Search across files.** We only have in-file find. No project-wide grep.
- **Extensions.** None. (We deliberately punted this to Phase 1.5.)
- **The AI.** The agent plumbing is there but there's basically no UX around it,
  which is the entire reason Cursor exists. That's Phase 2.

Everything else is depth and polish on top of those.

## Editor

The core here is in good shape — it's the part we've spent the most time on.

- [x] Multi-cursor, Unicode/tab-correct columns (emoji and CJK don't break the caret)
- [x] Find/replace with regex, whole-word, case toggles
- [x] Syntax highlighting (tree-sitter, regex fallback when a grammar's missing)
- [x] Bracket matching + pair colorization
- [x] Auto-indent, block indent/outdent, toggle comment, move/dup/delete line, Ctrl+D
- [x] Scrollbars, minimap, current-line highlight, indent guides
- [x] Large/binary-file guards at open
- [~] Undo/redo — works, but it snapshots the whole document each step. Fine for
  normal files, will hurt on big ones. The real fix is a piece-table buffer, which
  we keep writing down and not doing.
- [ ] Code folding (by indent, and from LSP folding ranges)
- [ ] Word wrap
- [ ] Add cursor above/below, column/box selection, "select all occurrences"
- [ ] Snippets with tab-stops
- [ ] Sticky scroll, breadcrumbs, inlay hints — all the "VS Code feels rich" stuff
- [ ] Whitespace/EOL rendering, rulers

Perf note: tokenizing/parsing is on the main thread and a couple of paths cap out
on huge files. Moving tree-sitter to a worker + the piece-table are the two things
that'd let us open a 50k-line file without flinching.

## Language features (LSP)

Navigation is mostly done. The big hole is code actions.

- [x] Completion, hover, diagnostics + Problems panel
- [x] Go to definition, find references, rename, format, signature help
- [x] Symbols outline (tree-sitter, no server needed)
- [x] Status indicator, configurable servers (`vidus.lsp.json`), idle shutdown
- [ ] **Code actions / quick fixes** — the lightbulb. Probably the most-missed LSP
  feature; worth doing early.
- [ ] Go to type-def / implementation, document highlights, workspace symbol search (Ctrl+T)
- [ ] Call/type hierarchy, semantic tokens, format-on-save, format selection
- [~] Languages out of the box — TS and Python by default, anything else needs a
  config entry. Fine for now.

## Search & navigation

- [x] Quick Open (Ctrl+P), Go to Line, command palette, in-file find
- [ ] **Find in files** — project-wide search. This one's table stakes and we just
  don't have it. Should be an early target; ripgrep is the obvious engine.
- [ ] Replace across files (with preview before applying)
- [ ] Go to symbol (in file / workspace) pickers — we have the outline data, just no picker
- [ ] Back/forward navigation history (Alt+←/→), bookmarks

## Files & workspace

- [x] Explorer with create/rename/trash, context menu, persistent expansion
- [x] File watching + open editors reconcile with disk
- [x] Open Editors / Recent sections, file icons, new/save/save-as, dirty guards
- [ ] Drag-to-move, multi-select, cut/copy/paste in the tree
- [ ] Diff two arbitrary files (shares the viewer we'll build for Git)
- [ ] Auto-save, multi-root workspaces

## Source control — the big empty box

We have nothing here yet. This is the highest-value gap. A reasonable first cut:

- [ ] SCM panel: changed files, staged vs unstaged, click a file to see its diff
- [ ] Gutter decorations for added/changed/deleted lines
- [ ] A real diff viewer (side-by-side + inline, accept/reject per hunk) — note this
  is the same viewer the AI multi-file edits will need, so building it here pays twice
- [ ] Stage/unstage/discard at file and hunk level
- [ ] Commit (+ amend), branch switch/create, push/pull/fetch/sync
- [ ] Blame, history/log, merge-conflict UI
- [ ] AI-generated commit messages

A thin wrapper over the user's `git` (tracked/dirty files, diffs, staged state) plus
our existing diff viewer is most of this — we don't need a heavy git library.

## Run & debug

The Node debugger turned out well. The limitation is it's Node-only.

- [x] Zero-install Node debugger over CDP: breakpoints, stepping, call stack, variables
- [x] Conditional + exception breakpoints, watch expressions, variable-tree expansion
- [x] Launch configs (`vidus.launch.json`) + a selector in the debug panel
- [x] Run file by type
- [ ] Other languages via DAP adapters (Python first). This is the real generalization
  and it's a chunk of work — the current debugger talks CDP directly, not DAP.
- [ ] Debug console / REPL while paused (we have `evaluate`, just no console UI)
- [ ] Logpoints, remote/attach, inline values

## Terminal & tasks

- [x] Real PTY terminals (node-pty), multiple, resize, run-from-editor
- [x] Task runner over npm scripts + `vidus.tasks.json`, rerun last
- [ ] Parse task output into Problems (compiler/linter errors). Tricky because task
  output goes to the interactive PTY — we'd need a separate capture path.
- [ ] Shell profile picker, split terminals, clickable file:line links, terminal theming

## Workbench / layout

This is mostly done and is arguably our strongest area (it's a stated pillar).

- [x] Dock with split/tabs/drag/float/persist, layout normalize, lock layout
- [x] Activity bar, status bar, omnibox, reopen-closed-tab, empty state, layout versioning
- [x] Toasts (with async confirm/progress), welcome screen, recent folders
- [ ] Separate OS windows (we deferred this; in-window float covers most of it)
- [ ] Pinned/preview tabs, named layout presets, zen mode

## Settings, themes, keybindings

- [x] On-disk `settings.json`, searchable Settings UI
- [x] Multiple themes, reload-free switching
- [x] Rebindable keys with live chord capture
- [ ] Per-workspace settings overlay (`.vidus/settings.json`)
- [ ] Raw JSON settings editor, importing VS Code themes

## Extensions

Nothing yet — this is Phase 1.5. The good news is the seams already exist
(CommandRegistry, ViewRegistry, the LanguageDef table, CSS-var themes), so a small
typed API + a host process is the shape, not a rewrite. Marketplace comes later.

## AI

This is the differentiator and it's almost entirely ahead of us. What exists today
is the engine room: a provider-agnostic agent loop, Anthropic/OpenAI providers,
path-sandboxed file + terminal tools, approval gating, streaming, and a Stop button.
What's missing is everything the user actually sees and the context that makes
answers good.

Roughly in the order we'd want to build it:

- [ ] **Chat with the codebase** — render markdown in the agent panel, make
  `file:line` references clickable so they open the editor there (K1)
- [ ] **@-mentions + ambient context** — `@file`/`@symbol` autocomplete, and auto-feed
  the active file / selection / diagnostics / branch (K2)
- [ ] **Multi-file edits + diff viewer** — batched edit plans, never silently write,
  accept/reject per hunk (K3). A few edit formats are worth weighing before we commit:
  search/replace blocks, unified diff, whole-file rewrite, and patch. Search/replace
  blocks tend to be the most robust on real files.
- [ ] **Inline AI (Ctrl+K)** — selection → explain/refactor/fix/tests/optimize, with
  an inline diff (K4)
- [ ] **Agent mode** — run tests, read the output, fix, repeat, with step visibility
  and guardrails (K5)
- [ ] **Code intelligence index** — symbol/AST index built on startup and kept fresh
  by the watcher, plus embeddings for semantic search, feeding Quick Open / go-to-symbol
  / the agent (X). The technique we like: pull tree-sitter "tags" (defs/refs), rank them
  by how central they are in the symbol graph, and pack the most relevant ones into the
  token budget — structure-aware context instead of just nearest-embedding chunks.
- [ ] Token accounting, history trimming/summarization, cost, in-panel model picker (K6)
- [ ] Conversation persistence; fix that multiple agent panels collide on `agent:event`
- [ ] OpenAI/Ollama streaming (only Anthropic streams today)
- [ ] Later: project memory / knowledge graph (Y), multi-agent roles + voice (Z)

More AI-IDE features that an editor in this category is expected to have — none started:

- [ ] **Inline completion (ghost text).** The everyday "tab to accept" autocomplete as
  you type. We have nothing here and it's the single most-used AI feature in this class
  of editor. It's its own pipeline: decide when to fire, gather local context, generate,
  then post-process/filter before showing.
- [ ] **Next-edit prediction.** "Tab to jump to the next edit" — predict where you'll
  edit next from your recent changes and offer it inline. Do it after basic completion.
- [ ] **Context providers as a registry.** Build K2 as a pluggable provider list, not a
  hardcoded few: file, folder, whole-codebase (semantic), symbol, git diff/commit,
  problems, terminal, open files, docs, web/URL, clipboard, issue trackers, MCP, etc.
  Start with the obvious ones but make adding more trivial.
- [ ] **MCP (Model Context Protocol) support** — as both a tool source and a context
  source. It's the emerging standard for wiring in external/internal tools; being
  MCP-native is an enterprise integration story, not a nice-to-have.
- [ ] **Rules / project prompt files** — a per-project file of conventions + custom
  prompts the agent always honors. Cheap to add, big quality lift.
- [ ] **Checkpoints / time-travel** — snapshot the workspace before an agent run so the
  whole run can be diffed and rolled back in one move (not file-by-file undo).
- [ ] **Governance (enterprise)** — allowed-models/tools policy, audit log export,
  secret redaction, a no-egress "local only" mode. The trust + privacy story; see
  `product/DIFFERENTIATION.md`.

## Platform & quality

In decent shape after the P1.7 push; what's left is operational.

- [x] Secure posture (contextIsolation/sandbox), CSP, sandboxed fs IPC, safeStorage + warning
- [x] Crash dumps + on-disk error log, electron-builder (win/mac/linux), auto-update wiring
- [x] Release CI (tag → build → publish), unit tests + lint + format + CI, E2E smoke
- [ ] Real signing certs + notarization (we just need the certs as CI secrets)
- [ ] App icons (design asset)
- [ ] Crash/error upload to a real sink (it's local-only right now)

## Accessibility

- [x] Keyboard focus ring, ARIA on the icon nav, labelled editor textarea
- [ ] Screen-reader support for the editor itself — the canvas is opaque to a screen
  reader, so we'd need an off-screen text mirror. Real work, parked for now.
- [~] Keyboard-nav audit across all panels
- [ ] High-contrast theme, reduced motion, localization

## What we'd do next

If we're being disciplined about impact:

1. **Git.** Biggest day-to-day gap, and the diff viewer it needs gets reused by the
   AI editor, so it's not throwaway work.
2. **Find in files.** Cheap relative to its value.
3. **The AI UX** (K1 → K2 → K3 → X). This is the actual reason to build Vidus instead
   of using VS Code.
4. Editor depth (code actions, folding, snippets) and the perf work (piece-table,
   worker tokenizer) as files get bigger.
5. Extensions, eventually.
