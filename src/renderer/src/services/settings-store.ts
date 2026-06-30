/**
 * The single source of truth for persisted user settings. Single responsibility:
 * hold the settings object, expose typed get/set, and persist changes to the
 * on-disk `settings.json` (via the preload bridge) — debounced.
 *
 * The initial value is read **synchronously** at construction so callers (theme,
 * font, keybindings) can read their values immediately, the same as the old
 * localStorage code did. Node/test environments (no `window`) get an in-memory
 * store, so this stays unit-testable and dependency-free.
 */

type SettingsData = Record<string, unknown>

export class SettingsStore {
  private data: SettingsData
  private listeners = new Set<() => void>()
  private writeTimer: ReturnType<typeof setTimeout> | null = null
  private readonly bridge =
    typeof window !== 'undefined' ? window.vidus?.settings : undefined

  constructor() {
    let initial: unknown
    try {
      initial = this.bridge?.readSync()
    } catch {
      initial = undefined
    }
    this.data = initial && typeof initial === 'object' ? (initial as SettingsData) : {}
  }

  /** Read a setting by key, returning `fallback` when it's absent. */
  get<T>(key: string, fallback: T): T {
    const v = this.data[key]
    return v === undefined ? fallback : (v as T)
  }

  /** Write a setting and persist (debounced). Notifies listeners. */
  set(key: string, value: unknown): void {
    this.data[key] = value
    this.scheduleWrite()
    this.emit()
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private emit(): void {
    for (const cb of this.listeners) cb()
  }

  private scheduleWrite(): void {
    if (!this.bridge) return // no disk in tests — stay in-memory
    if (this.writeTimer) clearTimeout(this.writeTimer)
    this.writeTimer = setTimeout(() => void this.bridge!.write(this.data), 150)
  }
}
