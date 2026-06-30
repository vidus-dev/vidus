# What Vidus is

Last updated 2026-06-30. This is the "why we're building this" doc — the thing to
re-read when a feature decision feels ambiguous.

## The one-liner

An AI-native code editor, built from scratch, where the agent is part of the
workbench instead of a chat box bolted onto the side.

## Why build another editor at all

The honest starting point: VS Code is excellent and Cursor/Windsurf are good AI
layers on top of it. So why not just fork VS Code like everyone else?

Because every AI IDE today is shaped by the thing it was bolted onto. They're a
chat sidebar next to an editor that was designed years before LLMs existed. The
agent can read your files and suggest edits, but it's a guest in someone else's
house — it can't restructure the workspace around what it's doing, the diffs live
in a cramped panel, and "what is the agent actually doing" is mostly hidden.

We own the editor and the layout, so we can do the opposite: make the agent a
first-class citizen of the workbench. That's the bet. It's slower to reach VS Code
feature parity (we're rebuilding folding and word-wrap by hand), but it's the only
way to build an editor that's genuinely *designed around* agents rather than
retrofitted for them.

The two things we already have that make this credible:

- **A dock that puts anything anywhere.** Panels split, tab, float, persist. An
  agent run can own a panel; a diff can be a real editor tab; parallel agents can
  each have their own space. This isn't a feature we're hoping to add — it's done.
- **An agent loop that's ours.** Provider-agnostic, tools are path-sandboxed, every
  action is approval-gated and streamed. The plumbing exists; what's missing is the
  experience on top of it.

## Who it's for

In order of who we build for first:

1. **Engineers who want an AI pair that they can trust near real code.** Not "accept
   the diff and pray" — every change reviewable, every tool call visible, nothing
   written silently. This is the wedge.
2. **Teams with code they can't send to a cloud.** Bring-your-own-model, local
   models via Ollama, no telemetry by default, eventually air-gapped/on-prem. A lot
   of serious engineering orgs are locked out of Cursor for exactly this reason.
3. **People who live in their editor and want it to bend to them.** The dock-anywhere
   layout is genuinely nicer than fixed panels once you've used it.

We are *not* chasing the casual "autocomplete is magic" user first — they're well
served already. We're going after the people for whom trust, control, and privacy
are the blockers.

## Principles

These are the tie-breakers when two designs are otherwise close:

- **Show the work.** The agent never edits silently. Diffs, tool calls, and reasoning
  are visible and reversible. If we have to choose between "magic" and "legible," pick
  legible.
- **The user is always in the loop, but never in the way.** Approval gates exist, but
  the common path should be fast. Don't make people click through obvious things.
- **Local-first and provider-agnostic.** Your code and your model choice are yours.
  No lock-in to one vendor, no required cloud round-trip.
- **From scratch where it matters, boring where it doesn't.** We hand-build the editor
  and agent integration because that's the product. We use normal libraries for
  everything else (no reinventing a terminal protocol or a diff algorithm for ego).
- **It has to actually work.** Verification gate on every change, real tests. An IDE
  that loses your file once is dead. (This is why Phase 1 was "make it solid" before
  any AI.)

## What we're deliberately not doing (for now)

- Not competing on extension-marketplace size. We'll have an extension API, but the
  pitch is never "we have more plugins than VS Code."
- Not a cloud-only / web-first product. Desktop, local-first.
- Not a thin VS Code fork. We accept the cost of building from scratch.
- Not shipping AI features that can't be reviewed or undone, however impressive the demo.

## How we'll know it's working

Early, qualitative: can a skeptical senior engineer let the agent make a real
multi-file change on their actual repo and *trust the review*, without falling back
to doing it by hand? If yes, the core bet is real. Everything else (parity features,
polish, scale) is in service of getting there and then widening the audience.
