/** A named, runnable action. Commands power the palette and keybindings. */
export interface Command {
  id: string
  title: string
  run: () => void
  /** Default keybinding chord (e.g. `Ctrl+P`); shown in the palette, used by the keybinding service. */
  key?: string
}

export class CommandRegistry {
  private commands = new Map<string, Command>()

  register(command: Command): void {
    this.commands.set(command.id, command)
  }

  all(): Command[] {
    return [...this.commands.values()]
  }

  get(id: string): Command | undefined {
    return this.commands.get(id)
  }

  has(id: string): boolean {
    return this.commands.has(id)
  }

  run(id: string): void {
    this.commands.get(id)?.run()
  }
}

/**
 * Tiny fuzzy subsequence matcher. Returns a score (higher = better) or -1 if
 * the query isn't a subsequence of the text. Consecutive and word-start hits
 * score higher, so "rl" ranks "Reset Layout" above incidental matches.
 */
export function fuzzyScore(query: string, text: string): number {
  if (!query) return 0
  const q = query.toLowerCase()
  const t = text.toLowerCase()
  let qi = 0
  let score = 0
  let streak = 0
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      streak++
      score += 1 + streak
      if (ti === 0 || t[ti - 1] === ' ') score += 3
      qi++
    } else {
      streak = 0
    }
  }
  return qi === q.length ? score : -1
}
