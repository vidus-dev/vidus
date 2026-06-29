import type { CommandRegistry } from './commands'

/**
 * Keybinding service. Single responsibility: turn a keyboard event into a command
 * id, using each command's default `key` plus user overrides.
 *
 * Scope is deliberately the *workbench* (command-bound) shortcuts — palette, quick
 * open, new file, run, etc. The editor keeps owning its text-editing keys (typing,
 * caret movement, indent) internally; routing those through here would be a much
 * larger, riskier change for no real benefit.
 *
 * Chord format is normalized so defaults and live events compare equal:
 *   `Ctrl+Shift+P`, `F5`, `Ctrl+\`` — modifier order is always Ctrl, Alt, Shift.
 *   `Ctrl` means ctrl-or-cmd (Cmd is folded to Ctrl for cross-platform parity).
 */

const STORAGE_KEY = 'vidus.keybindings'

/** Normalize a keyboard event to a canonical chord string. */
export function eventToChord(e: KeyboardEvent): string | null {
  const key = e.key
  // A bare modifier press isn't a chord on its own.
  if (key === 'Control' || key === 'Shift' || key === 'Alt' || key === 'Meta') return null

  const parts: string[] = []
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  parts.push(normalizeKey(key))
  return parts.join('+')
}

function normalizeKey(key: string): string {
  if (key === ' ') return 'Space'
  // Single printable chars compare case-insensitively (Shift is already a part).
  if (key.length === 1) return key.toUpperCase()
  return key // F5, Enter, Escape, Tab, ArrowUp, `, etc. kept verbatim
}

export class KeybindingService {
  /** chord → commandId */
  private map = new Map<string, string>()
  /** chord → commandId overrides persisted by the user (win over defaults). */
  private overrides: Record<string, string> = {}

  /**
   * @param extraDefaults additional chords beyond each command's own `key`
   *   (e.g. a second accelerator like Ctrl+K for the palette). Overrides still win.
   */
  constructor(
    private commands: CommandRegistry,
    private extraDefaults: Array<{ chord: string; command: string }> = []
  ) {
    this.overrides = this.loadOverrides()
    this.rebuild()
  }

  /** Recompute the chord→command map from command defaults + user overrides. */
  rebuild(): void {
    this.map.clear()
    for (const cmd of this.commands.all()) {
      if (cmd.key) this.map.set(cmd.key, cmd.id)
    }
    for (const { chord, command } of this.extraDefaults) {
      this.map.set(chord, command)
    }
    for (const [chord, id] of Object.entries(this.overrides)) {
      this.map.set(chord, id)
    }
  }

  /** The command id bound to this event, or null. */
  resolve(e: KeyboardEvent): string | null {
    const chord = eventToChord(e)
    return chord ? (this.map.get(chord) ?? null) : null
  }

  /** All active bindings as chord→commandId (defaults merged with overrides). */
  list(): Array<{ chord: string; command: string }> {
    return [...this.map.entries()].map(([chord, command]) => ({ chord, command }))
  }

  /** Rebind a chord to a command (or remove with command=null) and persist. */
  set(chord: string, command: string | null): void {
    if (command) this.overrides[chord] = command
    else delete this.overrides[chord]
    this.saveOverrides()
    this.rebuild()
  }

  /** Drop all user overrides, reverting to command defaults. */
  reset(): void {
    this.overrides = {}
    this.saveOverrides()
    this.rebuild()
  }

  private loadOverrides(): Record<string, string> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      const parsed = raw ? JSON.parse(raw) : {}
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }

  private saveOverrides(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.overrides))
    } catch {
      /* storage unavailable (e.g. tests) — keep in-memory only */
    }
  }
}
