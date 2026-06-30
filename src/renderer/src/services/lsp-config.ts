/**
 * Parse language-server overrides from a workspace's `vidus.lsp.json`. Pure
 * (string in → overrides out) so it's unit-testable; the renderer hands the
 * result to the main process, which uses it when launching servers.
 *
 * Shape: { "servers": { "<languageId>": { "command": "...", "args": ["..."] } } }
 *   e.g. { "servers": { "rust": { "command": "rust-analyzer" } } }
 */

export interface ServerLaunch {
  cmd: string
  args: string[]
}

/** Parse `vidus.lsp.json` text into a languageId → launch-command map. */
export function parseLspServers(text: string | null): Record<string, ServerLaunch> {
  if (!text) return {}
  let parsed: { servers?: unknown }
  try {
    parsed = JSON.parse(text) as { servers?: unknown }
  } catch {
    return {} // malformed JSON
  }
  const servers = parsed.servers
  if (!servers || typeof servers !== 'object') return {}

  const out: Record<string, ServerLaunch> = {}
  for (const [languageId, raw] of Object.entries(servers as Record<string, unknown>)) {
    const o = raw as { command?: unknown; args?: unknown }
    if (typeof o.command !== 'string' || !o.command.trim()) continue
    const args =
      Array.isArray(o.args) && o.args.every((a) => typeof a === 'string') ? (o.args as string[]) : []
    out[languageId] = { cmd: o.command, args }
  }
  return out
}
