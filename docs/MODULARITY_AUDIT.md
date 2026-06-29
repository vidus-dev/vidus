# Vidus — Modularity Audit & Decomposition Plan

> Snapshot of how modular the codebase actually is, plus concrete plans to fix the
> weak spots. Written to be resumable after context loss. Companions:
> `ARCHITECTURE.md` (the rules — SOLID/layers/host-interfaces this plan applies),
> `ROADMAP.md` (phase plan), `PRODUCTION_GAPS.md` (triage). Last updated: 2026-06-16.
>
> **Verification gate (every change):** `npm run typecheck && npm run lint && npm test && npm run build`
> must pass. All refactors here are **behavior-preserving**.

---

## 1. Audit result — "is it completely modular?"

**Verdict: the boundaries are clean; the weak spot is file size, not coupling.**

### What's healthy ✅

- **No circular imports.** DFS cycle-check over all 54 renderer TS files (resolving
  every relative import to its target): _"No circular imports — module graph is a
  clean DAG."_ Dependencies flow strictly downward:
  `core ← lang ← editor/services ← workbench ← main.ts`.
- **Layer boundaries hold.** Renderer never imports from `src/main` directly; the
  `electron` module never leaks into the renderer. All cross-process traffic goes
  through the preload IPC bridge. This is the single most important modularity
  property in an Electron app, and it is intact.
- **Abstraction seams already exist.** `ModelProvider` (Anthropic/OpenAI behind
  `providers/types.ts`), `EditingHost` interface for `line-ops`, and extracted
  `CompletionController` / `FindController`. The right patterns are established —
  they just aren't applied everywhere yet.
- **Tests mirror modules** — 14 test files map 1:1 onto units, which is only
  possible because those units are decoupled enough to test in isolation.

### What breaks the `~300-line` SRP cap (ARCHITECTURE.md §2) ⚠️

| File | Lines | Problem |
|------|------:|---------|
| `src/renderer/src/editor/editor.ts` | 1,934 | God object — render + input + mouse + history + hover + highlight in one class |
| `src/renderer/src/main.ts` | 1,199 | Composition root mixed with business logic |
| `src/renderer/src/workbench/dock.ts` | 952 | Layout engine concentrated in one file |
| `src/main/agent.ts` | 467 | Agent loop + tool dispatch together |
| `src/main/lsp.ts` | 458 | Client + protocol + lifecycle together |

Two module-level singletons export shared mutable state (`debugService`,
`toasts`) — acceptable at current scale, noted for awareness.

---

## 2. Decomposition plan — `editor.ts` (priority 1)

1,934 lines / ~95 methods on one `Editor` class. The plan **finishes applying the
existing controller pattern** (`CompletionController`/`FindController`) to the rest
of the class. No new patterns invented.

### Target modules

| Proposed module | Methods to move | ~Lines |
|---|---|---|
| `editor/render/renderer.ts` | `render`, `drawLineText`, `gutterWidth`, diagnostic/squiggle painting | ~250 |
| `editor/render/minimap.ts` | `drawMinimap`, `minimapMetrics`, `onMinimapDown` | ~70 |
| `editor/render/font-metrics.ts` | `measureFont`, `fontString`, `computeLineHeight` | ~30 |
| `editor/controllers/hover-controller.ts` | `onHoverMove`, `fireHover`, `showHover`, `hideHover` | ~50 |
| `editor/controllers/mouse-controller.ts` | `onMouseDown`, `startMouseDrag`, `startScrollbarDrag`, `posFromXY`, `lineSelection`, `wordSelection` | ~170 |
| `editor/highlighter.ts` | `scheduleHighlight`, `doHighlight`, `ensureStates`, `ensureBracketDepth`, `bracketMatch`, `scanBracket` | ~130 |
| `editor/clipboard.ts` | `onCopy`, `onCut`, `onPaste`, `collectClipboardText`, `textBetween` | ~80 |
| `editor/cursor-motion.ts` (pure fns) | `computeMove`, `left`, `right`, `vertical`, `wordLeft`, `wordRight` | ~100 |
| `editor/viewport.ts` | `scrollCaretIntoView`, `clampScroll`, `scrollGeom`, `contentWidth`, `positionTextarea` | ~90 |

Result: ~900–1,000 lines extracted, leaving `editor.ts` as a ~900-line coordinator
(lifecycle, public API, `onKeyDown` dispatch, controller wiring).

### Key constraint — keep the DAG acyclic

Several targets touch shared mutable state (`scrollX/Y`, `selections`, canvas
`ctx`, `states` cache). To avoid recreating a god object via back-references,
extend the existing `EditingHost` pattern: pass each module a **narrow host
interface** exposing only what it needs (e.g. renderer gets
`{ ctx, theme, buffer, scroll, viewportLines() }`), not the whole `Editor`. New
modules depend on an interface, never on `editor.ts` — preserving the DAG.

### Sequencing (lowest-risk first)

1. ~~**`cursor-motion.ts`** — pure position math, zero state.~~ ✅ done 2026-06-16.
2. ~~**`font-metrics.ts`** + **`viewport.ts`** — small, self-contained geometry.~~ ✅ done 2026-06-16 (testability win; editor.ts line count flat — see changelog).
3. ~~**`highlighter.ts`** — pure kernels extracted; caches/async stay in editor.~~ ✅ done 2026-06-16 (−60 lines).
4. ~~**`hover-controller.ts`** + selection geometry — done via the host pattern.~~ ✅ done 2026-06-16 (−51). Mouse *gesture* handlers intentionally kept in editor (input-dispatch core).
5. **`renderer.ts`** + **`minimap.ts`** — biggest, most canvas/theme-coupled; do last
   (these are where the real line-count reduction lands). ← **next**

Each step ends green on the verification gate before the next begins.

---

## 3. Decomposition plan — `main.ts` & `dock.ts` (priority 2)

- **`main.ts` (1,199):** separate the **composition root** (allowed to know all
  wiring) from **business logic** that leaked in. Extract per-feature wiring into
  `workbench/*-view.ts` factories (the pattern ARCHITECTURE.md §1 already names),
  leaving `main.ts` as thin bootstrap.
- **`dock.ts` (952):** split the layout *model* (tree of splits/tabs, serialization)
  from the *DOM/drag controller*. The model becomes pure + testable
  (`test/layout.test.ts` already exists as a target).

Deferred until `editor.ts` lands — listed so the work is resumable.

---

## 4. Progress log

| Date | Change | Gate |
|------|--------|------|
| 2026-06-16 | Audit completed (clean DAG, layer boundaries intact, 5 oversized files identified); plan authored | n/a |
| 2026-06-16 | **Step 1 done** — extracted pure caret motion to `editor/cursor-motion.ts` (95 lines) behind narrow `MotionBuffer` interface; `editor.ts` 1934→1873; +17 unit tests (`test/cursor-motion.test.ts`). Removed `left`/`right`/`vertical`/`wordLeft`/`wordRight`; `computeMove` now delegates. | ✅ typecheck + lint + 118 tests + build |
| 2026-06-16 | **Step 2 done** — extracted pure font/scroll math to `editor/font-metrics.ts` (25) + `editor/viewport.ts` (55, params-object style mirroring `scrollbars.ts`); +13 unit tests (`test/viewport.test.ts`). `editor.ts` 1873→1889 (**+16**: a shared `scrollMetrics()` builder + thin wrappers cost more lines than the inline math). Win is testability/SRP, not line count — scroll behavior is now unit-testable in isolation. | ✅ typecheck + lint + 131 tests + build |
| 2026-06-16 | **Step 3 done** — extracted pure highlighting kernels to `editor/highlighter.ts` (107): `computeLineStates`, `computeBracketDepths`, `matchBracket`/`scanBracket`, and the `BRACKET_OPEN/CLOSE` tables. +9 unit tests (`test/highlighter.test.ts`). `editor.ts` 1889→1829 (**−60**). Async Tree-sitter scheduling + dirty-flag caches stay in editor (controller territory, deferred). | ✅ typecheck + lint + 140 tests + build |
| 2026-06-16 | **Step 4 done** — (a) pure pointer/selection geometry → `editor/selection-geometry.ts` (72): `positionFromPoint`, `lineSelection`, `wordSelection` (+8 tests); (b) `controllers/hover-controller.ts` (73) following the `createCompletion()`/`createFind()` host pattern (debounce timer + popup DOM, narrow `HoverHost`). `editor.ts` 1829→1778 (**−51**). **Scope note:** the mouse *gesture* handlers (`onMouseDown`/`startMouseDrag`/`startScrollbarDrag`) stay in editor — they mutate selection/drag/focus state directly and are input-dispatch core, like `onKeyDown`. | ✅ typecheck + lint + 148 tests + build |

> Append one row per landed step. Keep `editor.ts` line count in the note so
> shrinkage is visible.
