# Vidus docs

Everything we write down about the product and how it's built lives here. It's all
public on purpose — the architecture and plans being open is a feature, not a leak.
The only things that don't belong in this folder are the business bits (pricing,
go-to-market, fundraising, anything customer-specific) and unpatched security
issues. Those go in `docs/internal/` (gitignored) or a private repo, and security
reports follow `SECURITY.md` once we add it.

## What's where

Product / the "why":

- `product/VISION.md` — what Vidus is, who it's for, and why it should exist
- `product/DIFFERENTIATION.md` — the bets that make it different from VS Code / Cursor

Planning / status:

- `ROADMAP.md` — the sequenced, resumable plan (phases, what's next)
- `FEATURE_INVENTORY.md` — running checklist of what a real IDE needs vs. what we have
- `ARCHITECTURE_SEGMENTS.md` — the work split into segments (A–W + AI)
- `PRODUCTION_GAPS.md` — triage of the gap to production + the changelog

How we build:

- `ARCHITECTURE.md` — layers, SOLID, the host-interface pattern (read before adding code)
- `MODULARITY_AUDIT.md` — module-size audit + the editor decomposition plan
- `DESIGN.md` — the visual target
- `IMPLEMENTATION_PLAN.md` — historical; superseded by `ROADMAP.md`

## A note on tone

These read like notes the team keeps for itself — prose with the occasional list,
opinions where they help. We're not writing marketing copy or exhaustive spec
tables. If a doc starts feeling like a generated artifact, it's drifted.
