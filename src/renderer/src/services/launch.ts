/**
 * Launch configurations: named run/debug targets read from a workspace's
 * `vidus.launch.json`. Pure (string in → configs out) so it's unit-testable; the
 * renderer resolves paths and starts the Node debugger on the chosen config.
 *
 * Shape (loosely mirrors VS Code's launch.json):
 *   { "configurations": [{ "name", "program", "args"?, "cwd"? }] }
 */

export interface LaunchConfig {
  /** Display name. */
  name: string
  /** Path to the JS entry file (absolute, or relative to the workspace root). */
  program: string
  /** Arguments passed to the program. */
  args?: string[]
  /** Working directory (absolute, or relative to the root); defaults to the root. */
  cwd?: string
}

/** Parse launch configurations from `vidus.launch.json` text, skipping invalid entries. */
export function parseLaunchConfigs(text: string | null): LaunchConfig[] {
  if (!text) return []
  let parsed: { configurations?: unknown }
  try {
    parsed = JSON.parse(text) as { configurations?: unknown }
  } catch {
    return [] // malformed JSON
  }
  const list = Array.isArray(parsed.configurations) ? parsed.configurations : []
  const out: LaunchConfig[] = []
  for (const c of list) {
    const o = c as { name?: unknown; program?: unknown; args?: unknown; cwd?: unknown }
    if (typeof o.name !== 'string' || typeof o.program !== 'string') continue
    const cfg: LaunchConfig = { name: o.name, program: o.program }
    if (Array.isArray(o.args) && o.args.every((a) => typeof a === 'string')) {
      cfg.args = o.args as string[]
    }
    if (typeof o.cwd === 'string') cfg.cwd = o.cwd
    out.push(cfg)
  }
  return out
}
