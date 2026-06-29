# Vidus — Target UI / Design Direction

> The visual north star, captured from the reference mockup (2026-06-14). Build
> order decision: **functionality first, restyle later** — this is a dedicated
> later phase (see ROADMAP "Phase 1.6"). When built, **adopt the style with a
> simpler layout**: take the visual language, but only show panels that have real
> content; add the richer panels (Graph, Memory Lane, Context, Diff) as their
> features land in Phase 2/3.
>
> ⚠️ This **supersedes** the earlier "minimal / no activity bar / Linear-Arc"
> design language. The new direction is a polished, **denser, Cursor-class** UI
> (activity bars allowed).

## Visual language / design tokens

- Dark, rich surface palette with subtle gradients; one strong accent (indigo→blue).
- Rounded panel surfaces (8px), soft shadows, 1px hairline borders.
- Distinct elevation for: app chrome > panels > floating.
- Tighter, information-dense typography; monospace in code/terminal only.
- Status colors: modified (M) amber, added green, removed red, "thinking"/active accent.
- A friendly mascot (bottom-right) with occasional speech bubble (cosmetic, last).
- Keep everything theme-variable driven (already the case) so light/other themes work.

## Regions (from the mockup) — component inventory + status

**Top bar**

- Logo + **mode badge** ("AGENT MODE") · centered **⌘K omnibox** ("Ask Vidus anything") ·
  right nav (Memory / Graph / Agents) · "+" · avatar with presence dot.
- Status: have a basic topbar; omnibox≈command palette/quick-open exist. Mode/Memory/Graph/Agents are Phase 2/3 entry points.

**Activity bars (left + right icon rails)**

- Left: explorer / search / scm / run / agent. Right: Chat / Edit / Search / Memory / Terminal / Review.
- Status: ⬜ new chrome. Each icon focuses/toggles a panel (`dock.focusOrOpenView`).

**Explorer (left panel)**

- Workspace name + add · **Smart View** (AI) · **Open Editors** · **Recent** · **Files** tree (with M/dirty badges) · **Symbols** outline + search.
- Status: Files ✅; Open Editors (have data) 🟦; Recent ⬜ (session state, segment R); Symbols ⬜ (code index, Phase 2 X); Smart View ⬜ (Phase 2).

**Editor**

- Tabs with modified dots + split · code + line numbers · **minimap** (⬜, P1 editor) · breadcrumbs (⬜).

**Below editor: Diff Viewer / AI Review / Test Results** (tabbed, Accept/Reject)

- Status: Diff viewer ⬜ Phase 2 (K3); AI review ⬜ Phase 2; Test results ⬜ P1.4.

**Vidus Agent (right panel)**

- Prompt/response · **plan checklist** (steps with status) · **"Editing N files"** cards with +/- stats · **@-mention composer** · "Thinking" status.
- Status: basic chat ✅; plan/checklist, multi-file edit cards, @-refs, streaming-status ⬜ Phase 2 (K2/K3/K5).

**Bottom docked panels**

- **Project Graph** ⬜ Phase 3 (Y) · **Context Window** (files/tokens/selected/deps) ⬜ Phase 2 (K6/K2) ·
  **Terminal / Problems(n)** — terminal ✅, Problems ⬜ P1.4 · **Memory Lane** timeline ⬜ Phase 3 (Y).

**Status bar**

- branch (git, ⬜ seg I) · problems n/n (⬜ P1.4) · **Indexed %** (⬜ Phase 2 X) · **Model** (have config) · **Context tokens** (⬜ K6) · Connected.
- Status: have pos/lang/EOL/font; add the rest as features land.

## Build approach when Phase 1.6 starts (adopt-style, simpler-layout)

1. **Design tokens pass** — refine `styles.css` variables (palette, gradients, radii, shadows, spacing scale); no structural change. Instant uplift, low risk.
2. **Chrome** — redesigned top bar (omnibox front-and-center) + a **left activity bar** that toggles dock panels; refined tabs, panel headers, status bar.
3. **Panel shells, only where real** — Explorer (add Open Editors + Recent), polished Agent panel, Terminal/Problems. Leave Graph/Memory/Context/Diff/Symbols out until their Phase 2/3 features exist (then drop them into the styled shells).
4. Mascot + presence + micro-animations last (cosmetic).

- Keep it modular per `ARCHITECTURE.md` (each region a component; activity bar drives `dock`).

## Layout flexibility — CORE PRINCIPLE (user, 2026-06-14)

**Everything is a placeable panel.** Any tab, any view, any future extension panel,
and external-tool UIs (e.g. a "Claude Code UI" view instead of its terminal) must be
dockable into **any box** — split, tabbed, floated, moved, reordered. This is the
product's identity; never hardcode a view to a region.

- ✅ The architecture already supports this: `ViewRegistry` + the split/tabs/float
  dock tree. A new view = register a `viewType`; it's instantly placeable anywhere.
- **Open decision (defer to UI phase):** always-flexible vs a separate "edit layout"
  mode. **Recommendation:** keep drag **always-on**, add a **"Lock Layout" toggle**
  (prevent accidental drags) + **named layout presets** (save/apply: Code / Review /
  Agent). No separate editor screen.
- **Known drag-drop quality bugs to fix** (P1.2 polish — "dragging the Explorer messes
  the layout"): edge-drops always create a fresh 30/70 split so nesting deepens and
  never re-merges; adjacent same-direction splits aren't coalesced; sizes drift;
  drop zones (25% edges) may be too aggressive. Fix: after tree mutations, **normalize**
  — collapse single-child splits (have) AND **merge adjacent same-direction splits**,
  clamp/renormalize sizes, and tune drop-zone thresholds. Make drag feel predictable.

## Reality check

~the visual shell is buildable in a focused pass; **~60–70% of the panel _contents_ are Phase 2/3 features** (diff, agent plan, graph, memory, context, symbols, indexing). So Phase 1.6 makes it _look_ right; Phases 2–3 make those panels _work_.
