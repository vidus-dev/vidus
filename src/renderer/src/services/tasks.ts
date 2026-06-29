/**
 * Task discovery: turn a workspace's `package.json` scripts and an optional
 * `vidus.tasks.json` into a flat list of runnable tasks. Pure (string in →
 * tasks out) so it's unit-testable; the renderer reads the files and runs the
 * chosen task's `command` in a terminal.
 */

export interface Task {
  /** Display name (the npm script name, or the custom task label). */
  label: string
  /** Shell command run in the workspace terminal. */
  command: string
  /** Optional secondary text (the npm script body, or a custom detail). */
  detail?: string
  /** Where the task came from. */
  source: 'npm' | 'vidus'
}

/** Parse runnable tasks from `package.json` text + optional `vidus.tasks.json` text. */
export function parseTasks(packageJson: string | null, vidusTasks: string | null): Task[] {
  const tasks: Task[] = []

  // npm scripts → `npm run <name>`
  if (packageJson) {
    try {
      const pkg = JSON.parse(packageJson) as { scripts?: Record<string, unknown> }
      const scripts = pkg.scripts
      if (scripts && typeof scripts === 'object') {
        for (const name of Object.keys(scripts).sort()) {
          const body = scripts[name]
          tasks.push({
            label: name,
            command: `npm run ${name}`,
            detail: typeof body === 'string' ? body : undefined,
            source: 'npm'
          })
        }
      }
    } catch {
      /* malformed package.json — skip npm tasks */
    }
  }

  // Custom tasks: { "tasks": [{ "label", "command", "detail"? }] }
  if (vidusTasks) {
    try {
      const parsed = JSON.parse(vidusTasks) as { tasks?: unknown }
      const list = Array.isArray(parsed.tasks) ? parsed.tasks : []
      for (const t of list) {
        const o = t as { label?: unknown; command?: unknown; detail?: unknown }
        if (typeof o.label === 'string' && typeof o.command === 'string') {
          tasks.push({
            label: o.label,
            command: o.command,
            detail: typeof o.detail === 'string' ? o.detail : undefined,
            source: 'vidus'
          })
        }
      }
    } catch {
      /* malformed vidus.tasks.json — skip custom tasks */
    }
  }

  return tasks
}
