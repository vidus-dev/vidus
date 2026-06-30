/**
 * Theme service. Single responsibility: own the active color theme — persist the
 * choice, apply it to the document, and notify the rest of the app to repaint.
 *
 * Themes are pure CSS: each theme is a `:root[data-theme='<id>']` block of custom
 * properties in `styles.css`. Switching is just swapping the `data-theme`
 * attribute — no reload. `'auto'` follows the OS via a media query.
 *
 * Notification is decoupled: we dispatch a `vidus:theme` window event. Anything
 * that paints from CSS variables (every `EditorTheme`, the terminals) listens for
 * it and re-reads, so we never have to enumerate live views from here.
 */

import type { SettingsStore } from './settings-store'

export interface ThemeDef {
  id: string
  label: string
  /** Hint for pickers: does this theme read as dark? (`auto` is unknown → omit.) */
  dark?: boolean
}

export const THEMES: ThemeDef[] = [
  { id: 'auto', label: 'Auto (System)' },
  { id: 'dark', label: 'Dark', dark: true },
  { id: 'light', label: 'Light', dark: false },
  { id: 'midnight', label: 'Midnight', dark: true },
  { id: 'solarized-light', label: 'Solarized Light', dark: false }
]

const SETTING_KEY = 'theme'
export const THEME_EVENT = 'vidus:theme'

export class ThemeService {
  constructor(private settings: SettingsStore) {
    this.apply(this.current())
  }

  /** The persisted theme id (defaults to `auto`). */
  current(): string {
    const id = this.settings.get(SETTING_KEY, 'auto')
    return THEMES.some((t) => t.id === id) ? id : 'auto'
  }

  currentLabel(): string {
    const id = this.current()
    return THEMES.find((t) => t.id === id)?.label ?? id
  }

  /** Switch to a theme, persist it, and notify listeners. */
  set(id: string): void {
    if (!THEMES.some((t) => t.id === id)) return
    this.settings.set(SETTING_KEY, id)
    this.apply(id)
    window.dispatchEvent(new Event(THEME_EVENT))
  }

  /** Advance to the next theme in the list (for a status-bar click / shortcut). */
  cycle(): void {
    const ids = THEMES.map((t) => t.id)
    const next = ids[(ids.indexOf(this.current()) + 1) % ids.length]
    this.set(next)
  }

  private apply(id: string): void {
    document.documentElement.setAttribute('data-theme', id)
  }
}
