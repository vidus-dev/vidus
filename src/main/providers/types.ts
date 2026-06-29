/**
 * Provider abstraction for the Vidus agent.
 *
 * The agent loop, tools, and approval flow are provider‑agnostic. Each provider
 * (Claude, OpenAI, Ollama, …) implements `ModelProvider` — it owns its native
 * conversation history and translates our neutral tools to its wire format.
 */

export const SYSTEM = `You are Vidus's built-in coding agent, embedded in the user's IDE.

You can read, search, and edit files in the user's open workspace using the provided tools.
Guidelines:
- Keep edits minimal and targeted. Prefer edit_file over rewriting whole files.
- Read a file before editing it so your edits are accurate.
- Briefly explain what you're doing and why, in plain language.
- When you finish a task, give a short summary of what changed.
- All paths are relative to the workspace root.`

/** A tool described once, mapped by each provider to its own format. */
export interface NeutralTool {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface ToolExecution {
  content: string
  isError: boolean
}

export type AgentEvent =
  | { type: 'assistant-start' }
  | { type: 'text'; delta: string }
  | { type: 'tool'; id: string; name: string; input: unknown; needsApproval: boolean }
  | { type: 'tool-result'; id: string; ok: boolean }
  | { type: 'done' }
  | { type: 'error'; message: string }

export interface ProviderContext {
  tools: NeutralTool[]
  system: string
  /** Aborted when the user presses Stop; providers pass it to the network call. */
  signal: AbortSignal
  emit(ev: AgentEvent): void
  /** Emits the tool event, handles approval, executes, emits the result. */
  executeTool(id: string, name: string, input: Record<string, unknown>): Promise<ToolExecution>
}

export interface ModelProvider {
  runTurn(userText: string, ctx: ProviderContext): Promise<void>
  reset(): void
}
