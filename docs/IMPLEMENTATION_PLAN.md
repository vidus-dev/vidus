# Vidus — Implementation Plan

> ⚠️ **HISTORICAL.** The status table below is outdated. For the current,
> authoritative plan see **`docs/ROADMAP.md`** (phases + tasks + acceptance),
> with `ARCHITECTURE.md` (conventions) and `PRODUCTION_GAPS.md` (changelog).
> Kept for the original vision/phase-narrative only.
>
> A flexible, agent‑native IDE, built from scratch.
> Living document — updated as phases land. Last updated after **Phase 5**.

---

## 1. Vision

Vidus is a brand‑new IDE (not a VS Code / Cursor fork) built around three ideas:

1. **A from‑scratch editor core** — we own the text storage, rendering, cursor, selection, and highlighting. No Monaco, no CodeMirror.
2. **A fully flexible workbench** — _everything is a panel_. Any panel (editor, file tree, terminal, the agent, an extension) can be dragged to **any** edge or tab‑stack of **any** other panel. No hardcoded regions.
3. **A built‑in agent** — a Claude‑powered agent lives _inside_ the IDE and acts on your real project, docked wherever you want it.

The motivating frustration: in Cursor/VS Code you **cannot** freely place panels (e.g. dock an AI chat beside the agent tabs) because the layout regions are fixed. Vidus fixes that at the foundation.

---

## 2. The Three Pillars

| #   | Pillar                   | What it means                                                                       | Status                         |
| --- | ------------------------ | ----------------------------------------------------------------------------------- | ------------------------------ |
| 1   | **Editor core**          | Piece‑table‑ready buffer, canvas rendering, multi‑cursor, undo, syntax highlighting | Core complete (Phases 1, 3, 5) |
| 2   | **Flexible dock layout** | Drag/split/tabify/float/persist any panel anywhere                                  | Complete (Phase 2)             |
| 3   | **Agentic AI**           | Local agent loop (multi‑provider), tools over IDE services, approval‑gated          | Complete (Phase 7)             |

> **All three pillars are now in place.** The remaining phases (LSP, packaging) are polish on top.

Everything else (LSP, themes gallery, installers) is **polish on top of these three**.

---

## 3. Tech Stack

| Concern               | Choice                                               | Notes                                                                        |
| --------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------- |
| Desktop shell         | **Electron**                                         | Mature, cross‑platform, proven (VS Code, Slack, Figma).                      |
| Language              | **TypeScript** everywhere                            | `strict` mode.                                                               |
| Build/tooling         | **electron‑vite** + Vite                             | Bundles main/preload/renderer, HMR.                                          |
| Editor rendering      | **Canvas 2D** (custom)                               | Full control; virtualizes to large files.                                    |
| Text storage          | **`ITextBuffer`** interface; `LineArrayBuffer` today | Piece table is a planned drop‑in.                                            |
| UI chrome             | **Vanilla TS + DOM**                                 | No framework; keeps us in control.                                           |
| Highlighting          | **Custom stateful tokenizer** today                  | Tree‑sitter is a planned drop‑in behind the same render path.                |
| Agent                 | **`@anthropic-ai/sdk`** + Claude                     | Model `claude-opus-4-8`, adaptive thinking, effort `xhigh`. Planned Phase 7. |
| Language intelligence | **LSP client**                                       | Planned Phase 8.                                                             |
| Packaging             | **electron‑builder**                                 | Planned Phase 9.                                                             |

### Key deliberate decisions

- **Canvas over DOM** for the editor — correct call for a from‑scratch editor; avoids `contenteditable` pain.
- **Interface‑first buffer & tokenizer** — we can upgrade to a piece table and Tree‑sitter later with **zero** changes to callers.
- **Claude API + tool use, NOT Managed Agents** — the agent loop runs _locally_ in the Electron main process so it can act on the user's real local files. Managed Agents run in a remote container (wrong for a local IDE).

---

## 4. Architecture

### Process model (Electron security)

```
┌─────────────── Main process (Node) ───────────────┐
│  window mgmt · native menus · fs IPC · (agent loop)│
└───────────────────────┬───────────────────────────┘
                        │  IPC (contextIsolation ON, sandbox ON)
┌───────────────── Preload (bridge) ─────────────────┐
│  window.vidus — typed, safe API surface only        │
└───────────────────────┬───────────────────────────┘
┌──────────────── Renderer (UI + editor) ────────────┐
│  Workbench (dock)  ·  Editor (canvas)  ·  Core      │
└────────────────────────────────────────────────────┘
```

Security posture: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`. The renderer never touches Node directly — only the preload bridge.

### Layers (renderer)

1. **Core** (pure, framework‑free): `text-buffer`, `selection`.
2. **Editor** (view): canvas renderer, input, settings.
3. **Lang**: tokenizer + language defs (Tree‑sitter / LSP semantic tokens later).
4. **Workbench**: dock manager, layout tree, explorer.
5. **Services**: file service (IPC wrapper); config/commands/keybindings/themes to come.

### Repo structure (current)

```
ide/
├─ docs/
│  └─ IMPLEMENTATION_PLAN.md         # this file
├─ package.json · electron.vite.config.ts · tsconfig.json
└─ src/
   ├─ main/index.ts                  # Electron main: window + fs IPC handlers
   ├─ preload/index.ts               # window.vidus bridge (versions, fs)
   └─ renderer/
      ├─ index.html
      └─ src/
         ├─ main.ts                  # composition root: builds views, dock, status bar
         ├─ styles.css               # theme variables + all component CSS
         ├─ env.d.ts                 # window.vidus types
         ├─ core/
         │  ├─ text-buffer.ts        # ITextBuffer + LineArrayBuffer
         │  └─ selection.ts          # Selection model + position/word helpers
         ├─ editor/
         │  ├─ editor.ts             # the canvas editor (the big one)
         │  └─ editor-settings.ts    # font family/size, persisted
         ├─ lang/
         │  ├─ tokenizer.ts          # stateful line tokenizer
         │  └─ languages.ts          # language defs + extension detection
         ├─ services/
         │  └─ file-service.ts       # FileService (wraps window.vidus.fs)
         └─ workbench/
            ├─ layout.ts             # serializable split/tab tree + tree ops
            ├─ dock.ts               # DockManager: render, drag-dock, resize, persist
            └─ explorer.ts           # ExplorerView (file tree)
```

---

## 5. Design Language

**Two independent axes** — keep them separate:

### Structure (theme‑independent): _minimal chrome, airy_

- Thin top bar only (workspace · ⌘K · agent toggle). No activity bar, no fixed frames.
- Airy spacing, subtle 1px borders, flat surfaces — content‑first.
- Panels are the UI; clean drag handles; soft shadow only while dragging/floating.
- Calm, quick motion; one accent color per theme.
- Reference feel: Linear / Arc, **not** classic dense IDE chrome.

### Theming (separate axis): _support all themes_

- Ships with light + dark (auto via `prefers-color-scheme`); high‑contrast and custom themes planned.
- **Everything is a CSS variable** (including syntax token colors). The structure stays identical across themes — only colors change.
- Never "dark only".

> Why not clone VS Code: its chrome (activity bar, fixed sidebar/panel) is an expression of its hardcoded regions — the exact rigidity Vidus rejects. Copying it would teach the wrong mental model.

---

## 6. Roadmap & Status

| Phase | Milestone                                                                                            | Status  |
| ----- | ---------------------------------------------------------------------------------------------------- | ------- |
| 0     | **Scaffold** — electron‑vite + TS, secure window, airy shell                                         | ✅ Done |
| 1     | **Editor MVP** — canvas render, buffer, cursor, scroll, typing, fonts                                | ✅ Done |
| 2     | **Dockable workbench** ⭐ — drag/split/tabify/float/resize/persist                                   | ✅ Done |
| 3     | **Real editing** — selections, multi‑cursor, clipboard, undo/redo, word ops                          | ✅ Done |
| 4     | **Files & explorer** — open folder, file tree, open/save, tabs, dirty dots                           | ✅ Done |
| 5     | **Syntax highlighting** — stateful tokenizer, language defs, themed colors                           | ✅ Done |
| 6     | **Productivity** — find/replace + ⌘K command palette (keybindings/settings deferred)                 | ✅ Done |
| 7     | **Agentic AI** ⭐ — local agent loop, multi‑provider, tools over IDE services, approval              | ✅ Done |
| 8     | **Language intelligence** — IntelliSense (completion popup, auto‑pairs, bracket match); LSP deferred | ✅ Done |
| 9     | **Product** — layout presets, floating/multi‑window, perf, installers                                | ⏳ Next |

Each phase is a **usable milestone** — the app runs and is better after every one.

---

## 7. What's Built (Phases 0–5 detail)

### Phase 0 — Scaffold

- electron‑vite project; secure `BrowserWindow` (`contextIsolation`, `sandbox`, `autoHideMenuBar`).
- Airy themed shell: top bar, stage, status bar. Theme variables in `styles.css`.

### Phase 1 — Editor MVP

- `core/text-buffer.ts`: `ITextBuffer` + `LineArrayBuffer` (insert/delete by `{line, column}`).
- `editor/editor.ts`: canvas renderer with **viewport virtualization**, gutter/line numbers, blinking cursor, vertical scroll, hidden‑textarea input (typing/IME/paste), click‑to‑position.
- `editor/editor-settings.ts`: live font family + size, persisted to localStorage; pickers in status bar.

### Phase 2 — Dockable workbench ⭐

- `workbench/layout.ts`: serializable tree of `SplitNode` (row/col) + `TabGroupNode`; pure tree ops (find/parent/firstGroup/zone).
- `workbench/dock.ts`: `DockManager` — renders tree to nested flex; tab groups; **pointer‑based drag‑to‑dock** with live edge/center drop zones; splitter resize; panel close; **persistent panel instances re‑parented** across re‑layout (editor keeps state); localStorage persistence; `resetLayout`.
- Views are registered by `viewType` and declare _what_ they are, never _where_ they go.

### Phase 3 — Real editing

- `core/selection.ts`: `Selection` (anchor/active) model; multi‑cursor; position/word helpers.
- `editor/editor.ts` gained: selection highlights + multiple carets; drag‑select, shift‑click, double‑click word, triple‑click line, **Alt+click multi‑cursor**; shift/ctrl movement, word motion, Home/End/PageUp/Down, Ctrl+A; **clipboard** (native copy/cut/paste; line‑copy when collapsed; multi‑cursor paste distribution); Ctrl+Backspace word delete; **snapshot‑based undo/redo with typing coalescing**. Status bar shows cursor count + selected length.

### Phase 4 — Files & explorer

- **Main** `main/index.ts`: fs IPC — `fs:openFolder` (dialog), `fs:readDir`, `fs:readFile`, `fs:writeFile`.
- **Preload** `preload/index.ts`: typed `window.vidus.fs` (types in `env.d.ts`).
- **Renderer**: `services/file-service.ts`; `workbench/explorer.ts` (lazy file tree, Open Folder, persists root). Editor gained `getText/setText/markClean`, dirty tracking, `Ctrl+S`. DockManager gained `openFile` (tabs per file), dirty dots (●), `setPanelTitle/Dirty`, and a `ViewContext` passed to `mount(container, ctx)`. `PanelMeta.params` (e.g. `{path}`) persists; file editors reload on restore.

### Phase 5 — Syntax highlighting

- `lang/tokenizer.ts`: **stateful** line tokenizer (`LineState` carries block‑comment/template across lines), declarative `LanguageDef`.
- `lang/languages.ts`: defs for TS/JS, JSON, CSS, Python, generic C‑like, plaintext; `getLanguageId(path)` by extension.
- Editor: `languageId` option + `setLanguageId`; per‑line start‑state cache (`ensureStates`, rebuilt only when text changes); `drawLineText` paints each token in its theme color; `--tok-*` CSS variables for dark + light palettes.

### Phase 6 — Productivity

- **Find/replace** in the editor: `Ctrl+F` / `Ctrl+H`, incremental match scan, highlight render pass (`--find-match` / `--find-current`), counter, next/prev (Enter/Shift+Enter), case toggle, replace + replace‑all (bottom‑up). Per‑editor find bar overlay.
- **Command palette**: `services/commands.ts` (`CommandRegistry` + `fuzzyScore`), `workbench/command-palette.ts` (overlay, fuzzy filter, keyboard nav). Opened by `⌘K` / `Ctrl+Shift+P` / the `⌘K` chip. Commands: Open Folder, Reset Layout, Find, Replace, Increase/Decrease Font Size.
- Active‑editor tracking via editor `onFocus`; `ExplorerView.refreshAll` so palette "Open Folder" updates the tree.
- Deferred: configurable keybindings + full settings panel (the command registry is their foundation).

### Phase 7 — Agentic AI ⭐ (Pillar 3)

- **Provider abstraction**: `main/providers/` — `ModelProvider` interface + shared tools/system (`types.ts`), `AnthropicProvider` (streaming via `@anthropic-ai/sdk`, model `claude-opus-4-8`, adaptive thinking, `effort: xhigh`), `OpenAICompatibleProvider` (Chat Completions — OpenAI **and** Ollama/LM Studio by varying base URL + key, non‑streaming).
- **`main/agent.ts`**: provider catalog (anthropic/openai/ollama/custom), encrypted config + per‑provider keys via `safeStorage` (`agent-config.json`, `agent-keys.bin` in userData), 5 tools (`read_file`/`list_dir`/`search`/`write_file`/`edit_file`) with workspace path‑safety, approval gating for writes/edits, IPC (`agent:listProviders/getConfig/setConfig/send/approve/reset` + `agent:event` stream).
- **Renderer** `workbench/agent-panel.ts`: settings gate (provider/model/baseURL/key), streaming chat (user/assistant bubbles), tool cards with status, inline Approve/Deny + diff preview for edits.
- Loop runs **locally** (Claude API + tool use, NOT Managed Agents) so tools act on the user's real files. Key never reaches the renderer.
- Deferred: gated `bash`/terminal tool; streaming for OpenAI/Ollama; conversation persistence; stop button; MCP.

### Phase 8 — Language intelligence (IntelliSense)

- `lang/completion.ts` — `getCompletions(buffer, prefix, lang)`: language keywords/types/constants + buffer identifiers, prefix-matched, behind a stable shape an LSP source can replace.
- Editor: completion popup (show/navigate ↑↓/accept Enter‑Tab/Esc, `Ctrl+Space` force, click‑accept, flips above near bottom); auto-closing pairs `() [] {} "" '' \`\`` (insert pair, skip-over existing closer, backspace deletes empty pair); matching-bracket outline render pass (`scanBracket` depth-counts across lines).
- Deferred: real **LSP** (external language servers → semantic completion, diagnostics/squiggles, hover, go-to-def) — drops in behind the same popup UI.

---

## 8. Deferred / Future Upgrades (intentional, non‑breaking)

Thanks to interface‑first design, each of these is a clean drop‑in, not a rewrite:

| Item                    | Replaces                                   | Why deferred                                       |
| ----------------------- | ------------------------------------------ | -------------------------------------------------- |
| **Piece table**         | `LineArrayBuffer` (behind `ITextBuffer`)   | Editing features came first; swap is isolated.     |
| **Real LSP**            | IntelliSense popup (same UI)               | Needs external language servers; big integration.  |
| **node-pty (true PTY)** | command-runner terminal (same panel + IPC) | Native module needs VS Build Tools; not installed. |

### Power-ups delivered (beyond the core roadmap)

- **Integrated terminal** — xterm.js command runner + gated `run_terminal` agent tool (`main/terminal.ts`, `workbench/terminal-panel.ts`).
- **Tree-sitter highlighting** — `web-tree-sitter` (WASM) for TS/TSX/JS/Py/JSON/CSS/Go/Rust, overlaying the regex tokenizer with safe fallback (`lang/tree-sitter.ts`). Grammars from `tree-sitter-wasms`, loaded via Vite `?url` assets; per-line token spans feed the same render path; debounced re-parse with version guard.
  | Save‑prompt on closing a dirty tab | — | Polish pass. |
  | File watching (external changes) | — | Polish pass. |
  | Save‑As for the scratch buffer | — | Needs a save dialog. |
  | Custom title‑bar chrome (remove OS menu fully) | `autoHideMenuBar` | Part of later chrome work. |
  | Proportional (non‑monospace) fonts | monospace‑only render | Needs variable‑width measurement. |

---

## 9. Conventions

- **Verify every phase**: `npm run typecheck` + `npm run build` must pass before a phase is "done".
- **Main‑process changes require a full dev‑server restart** (HMR only reloads the renderer).
- **Theme via CSS variables only** — never hard‑code colors in components or canvas (read `--*` vars).
- **Persistence keys**: `vidus.layout` (dock), `vidus.workspace` (folder), `vidus.editor.settings` (font).
- **Views declare what, not where** — placement is the layout's job.

### Commands

```bash
npm run dev         # run the app (HMR)
npm run build       # bundle main + preload + renderer
npm run typecheck   # tsc --noEmit
```

---

## 10. Next Up — Phase 6 (Productivity)

Planned scope:

- **Find / replace** in the active editor (incremental, match highlighting, replace‑all).
- **⌘K command palette** — fuzzy command list; wire the existing `⌘K` chip.
- **Keybinding service** — configurable shortcuts (currently hard‑coded in the editor).
- **Settings panel** — surface font + theme + tab size (grows `editor-settings`).

Then **Phase 7 (Agentic AI)** — the headline pillar.
