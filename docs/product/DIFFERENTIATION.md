# What makes Vidus different

Last updated 2026-06-30.

The parity features (Git, search, folding, an AI chat panel) are table stakes —
we have to build them, but they don't win anyone over. This doc is about the
things that could actually make someone choose Vidus. Some are our own ideas, some
are us doing an existing idea properly. Each one notes how hard it is and what it
leans on that we already have.

A quick survey of the field so we're honest about prior art: the strong AI editors
today (Cursor and Windsurf being the obvious ones) are VS Code forks with good
inline completion, "tab to next edit," and agent modes; there's also a healthy set
of open-source AI coding tools doing deep context retrieval, codebase indexing, and
git-native automation. We should match the good parts and beat them where our
from-scratch + dock + agent-native position gives us room they don't have.

## The bets

### 1. The agent lives in the workbench, not a sidebar

Everyone else has a chat panel. Because we own the dock, an agent run can *be* a
panel: its plan, its tool calls, its diffs, its terminal — laid out however the work
needs, floated, split, or full-screen. Run two agents on two features and give each
its own column. This is the most direct payoff of the dock pillar and nobody with a
VS Code fork can copy it cleanly.

Leans on: the dock (done), the agent loop (done). Mostly a UX build.

### 2. AI you can actually let near production code

The trust story, made concrete:

- Every edit is a reviewable diff with per-hunk accept/reject — never a silent write.
- Every tool call is gated and logged; there's a full, exportable audit trail of what
  the agent did and why.
- Secret redaction before anything goes to a model.
- Org-level policy (later, enterprise): which models are allowed, which tools, where
  data may go.

This is the opposite of "accept-all and hope." It's slower in the demo and more
trustworthy in real life, and it's what unlocks teams that currently ban AI tools.

Leans on: approval gating (done), the diff viewer (shared with Git work).

### 3. Local-first / bring-your-own-model / air-gappable

Run entirely against local models (Ollama) or your own keys, no telemetry by
default, and eventually a fully air-gapped/on-prem mode. This is a hard requirement
for a lot of finance/health/gov/defense orgs that simply cannot use Cursor. It's
less a feature than a market we can serve that the cloud-first tools can't.

Leans on: provider-agnostic loop (done). Needs: Ollama provider polish, a "no egress"
mode, and the governance controls.

### 4. Persistent project memory + a real knowledge graph

Most tools are amnesiac — every session starts from zero. Vidus should remember the
project across sessions: its architecture, conventions, the decisions we made and
why. And retrieval shouldn't be pure vector similarity — a graph of
files↔symbols↔APIs↔decisions that the agent can *traverse* gives sharper context
than "here are 8 chunks that embed near your question."

This is genuinely differentiated. The best prior art out there is structural context
(rank symbols by how central they are in the code graph and pack the most relevant
into the budget) — but that's only half of it: it's not persistent and not semantic.
Combining structural + semantic + persistent memory is the moat.

Leans on: tree-sitter (done), the watcher (done). Needs: the index (segment X) and
the memory/graph (segment Y). Bigger build, highest payoff.

### 5. Deterministic, repeatable multi-agent workflows

Beyond a single chat agent: author workflows that fan out across the repo with
verification gates — "migrate every call site of this API, in parallel, and don't
mark it done until tests pass." Architect/Coder/Reviewer/Tester as roles. The point
is reproducibility and scale: an audit or a codebase-wide refactor as a thing you can
run, inspect, and re-run, not a one-off chat.

This suits enterprise (migrations, compliance sweeps) and plays to the "show the
work" principle — you watch the fan-out happen on the canvas.

Leans on: the agent loop. Needs: orchestration, segment Z. Ambitious; differentiating.

### 6. Verification-first agents

"Done" should mean *proven*, not *plausible*. The agent runs the tests/build and
must come back green before a task is considered complete — and you see the run. We
already built the debugger, task runner, and terminal, so the agent has real tools to
verify itself with. This directly attacks the "I don't trust the output" problem.

Leans on: tasks + terminal + debugger (all done). Needs: the agent terminal loop (K5).

### 7. Time-travel / checkpoints around agent runs

Snapshot the workspace before an agent touches it, so any run can be diffed as a
whole and rolled back in one move — not file-by-file undo. A few tools have a version
of this (Cursor's checkpoints); we make it first-class and visual — a timeline you can
scrub.

Leans on: we control the editor + can shell to git. Medium build, high comfort factor.

## Table-stakes AI we still have to match

Not differentiators, but we can't skip them — the mature tools go deep here and users
will expect it:

- **Inline completion (ghost text).** The everyday "tab to accept" autocomplete.
  We have none today; an AI editor without it feels broken.
- **Next-edit prediction.** "Tab to jump to the next edit" — capture the recent change,
  predict the next editable region, show it as a decoration, tab to accept / esc to
  reject. Worth doing after basic completion.
- **A rich context-provider system.** The good tools expose dozens of `@`-sources:
  file, folder, whole codebase (semantic), symbol, git diff/commit, problems, terminal,
  open files, docs, web/URL, clipboard, issue trackers, databases, MCP, and more. Our
  `@`-mentions (K2) should be a provider registry from day one so the list can grow.
- **MCP (Model Context Protocol) support.** First-class MCP for tools/resources/context
  is becoming the standard way to integrate — use it as both a context source and a tool
  source. Real enterprise integration story (wire in your internal tools); we should be
  MCP-native, not MCP-as-afterthought.
- **Rules / project prompt files.** A per-project file of conventions and custom
  prompts/commands the agent always respects. Cheap to add, big quality lift.

## How these sequence (rough)

The differentiators mostly ride on parity work, so the order isn't "fun stuff first":

1. Build the **diff viewer** (needed by Git *and* every AI edit) and **chat-with-codebase**.
2. Build **@-context as a provider registry** + the **codebase index** (parity, but it's
   the foundation for bets #4 and the context system).
3. **Inline completion** then **next-edit** (table stakes; high daily value).
4. Layer the differentiators: **agent-in-the-workbench** UX, **verification-first**,
   **checkpoints**, then the bigger **memory/graph** and **multi-agent workflows**.
5. **Governance / local-only mode / MCP** harden the enterprise + privacy story.

None of this is committed scope yet — it's the menu. The roadmap picks from it.
