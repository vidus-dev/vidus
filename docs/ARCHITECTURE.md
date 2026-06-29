# Vidus — Architecture & Code Conventions

> The pattern every module must follow. Read this before adding code. Goal:
> modular, SOLID, testable — so the codebase scales without becoming a ball of mud.
> Companion docs: `ARCHITECTURE_SEGMENTS.md` (what to build) · `PRODUCTION_GAPS.md`
> (triage). This file is **how** we build.

## 1. Layers & the dependency rule

Dependencies point **one direction only** — downward. A layer may import from
layers below it, never above.

```
main (Electron) ─────────────┐  separate process; talks to renderer only via IPC
preload (typed bridge) ──────┘
─────────────────────────────────────────────────────────────
renderer/
  core/        pure data + algorithms (text-buffer, selection)      ← no DOM, no imports from above
  lang/        tokenizer, languages, completion, tree-sitter        ← may use core
  editor/      the editor (canvas view + sub-systems)               ← may use core, lang
  services/    file-service, commands (renderer-side wrappers)      ← may use core
  workbench/   dock, explorer, panels, menu-bar                     ← may use editor, services, core
  main.ts      composition root: wires everything together          ← may use all
```

Rules:

- **No upward imports.** `core/` must not import from `editor/`; `editor/` must not import from `workbench/`.
- **No cross-imports between siblings** unless one is clearly lower-level. When two peers need to talk, they talk through an **interface** owned by the consumer (see §4).
- The **composition root** (`main.ts`, and per-feature factories like `workbench/editor-view.ts`) is the _only_ place that knows concrete wiring. Everything else depends on abstractions.

## 2. SOLID, applied here

- **S — Single Responsibility.** One module = one reason to change. Soft cap **~300 lines**; past that, split. A class that renders _and_ handles input _and_ tracks history is three classes.
- **O — Open/Closed.** Extend through **registries**, not edits: `CommandRegistry`, `ViewRegistry`, `LanguageDef` table, `ModelProvider`. Adding a language/command/provider/panel = add data/impl, don't modify the engine.
- **L — Liskov.** Interface implementations are interchangeable: any `ITextBuffer` (LineArray today, piece-table later), any `ModelProvider` (Anthropic/OpenAI). Tests target the interface.
- **I — Interface Segregation.** Depend on the **narrowest** interface that does the job. A find controller needs "read buffer, get/set cursors, request render" — not the whole `Editor`. Define small host interfaces (§4), not god-objects.
- **D — Dependency Inversion.** High-level code depends on abstractions; concretes are injected at construction. No `new ConcreteThing()` deep inside logic — pass it in.

## 3. Module conventions

- **One public class/concern per file**, named for its job (`UndoHistory`, `FindController`, `EditorTheme`).
- **Pure logic in pure modules** (no DOM/Electron) so it's unit-testable: `core/`, `lang/`, `editor/columns.ts`, `editor/indent.ts`. Every pure module gets a `test/*.test.ts`.
- **Side-effectful UI** (DOM, canvas, IPC) lives in classes that receive their dependencies via the constructor.
- **No singletons** except the composition root. Shared state is owned by one object and passed where needed.
- Constructor injection over imports for anything swappable or testable.

## 4. The host-interface pattern (how sub-systems avoid god-objects)

When a sub-system needs to act on the editor, it depends on a **narrow interface
it declares**, and the `Editor` implements it. This is DIP + ISP in practice.

```ts
// editor/editor-host.ts  — the seams sub-systems depend on
export interface EditingHost {
  readonly buffer: ITextBuffer
  getCursors(): Selection[]
  setCursors(s: Selection[]): void
  beginEdit(coalesceKey: string | null): void // history + dirty + invalidate
  changed(): void // re-render + emit status
  tabSize: number
}

// editor/controllers/find-controller.ts
export class FindController {
  constructor(private host: FindHost) {} // FindHost ⊆ what it actually needs
}
```

The controller never imports `Editor`; `Editor` constructs the controller and
passes `this` (structurally satisfying the interface). Swap/test by passing a fake host.

## 5. Target structure for the editor (the refactor in progress)

`editor.ts` is being decomposed from a 2.1k-line god-class into a thin **facade**
that owns the DOM and composes focused units:

```
editor/
  editor.ts            facade: owns canvas+textarea, composes the parts, public API
  editor-host.ts       host interfaces sub-systems depend on (DIP/ISP)
  editor-host.ts       EditingHost interface (the editing-core seam)      [done]
  theme.ts             EditorTheme — reads + caches CSS-var colors        [done]
  history.ts           UndoHistory — undo/redo stacks + coalescing        [done, tested]
  columns.ts           visual-column math (tabs/wide chars)        [done, pure, tested]
  indent.ts            indent helpers                              [done, pure, tested]
  scrollbars.ts        scrollbar geometry (pure)                   [done, pure, tested]
  line-ops.ts          indent/comment/move/dup/delete over EditingHost [done, tested]
  controllers/
    find-controller.ts        find/replace bar + match logic (owns its DOM) [done]
    completion-controller.ts  completion popup (owns its DOM)             [done]
```

Result: `editor.ts` went **2,131 → 1,631 lines** (−23%). What stays is the
**render loop**, **selection/movement**, **clipboard**, and DOM ownership — the
genuinely cohesive core. We did _not_ over-split the hot path.

> Next architectural step (deliberate, separate refactor): promote `EditingHost`
> into a concrete **`Document`/`EditingCore`** model that owns buffer + cursors +
> history + edit primitives. Then `Editor` becomes a pure view over it, and
> line-ops/movement/clipboard become methods on the model (no adapter needed).

## 6. How to add a feature (decision tree)

1. Pure algorithm (no DOM)? → a function/class in `core/`, `lang/`, or `editor/*.ts` + a test.
2. A new command/language/provider/panel? → register it (Open/Closed); don't edit the engine.
3. New editor sub-system? → its own file under `editor/` depending on a narrow host interface; `Editor` wires it.
4. Cross-process? → add a typed method to the preload bridge + a `main/` handler; never widen the IPC surface loosely.
5. > ~300 lines or a second responsibility creeping in? → split before committing.

## 7. Verification (every change)

`npm run typecheck && npm run lint && npm test && npm run build` must pass.
Refactors are **behavior-preserving** — the test suite is the safety net; add tests
for any logic you extract.
