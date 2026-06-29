/**
 * Editor preferences (font family + size), persisted to localStorage so the
 * user's choice survives restarts. This is the seed of a fuller settings
 * service later; for now it covers fonts.
 *
 * Fonts are monospace stacks: if the first family isn't installed, the browser
 * falls back down the list to a generic `monospace`, so selection always
 * "works" even when a given font is missing on the machine.
 */

export interface FontOption {
  label: string
  value: string
}

export const FONT_OPTIONS: FontOption[] = [
  {
    label: 'System Mono',
    value: `ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace`
  },
  { label: 'JetBrains Mono', value: `'JetBrains Mono', monospace` },
  { label: 'Fira Code', value: `'Fira Code', monospace` },
  { label: 'Cascadia Code', value: `'Cascadia Code', 'Cascadia Mono', monospace` },
  { label: 'Source Code Pro', value: `'Source Code Pro', monospace` },
  { label: 'Consolas', value: `Consolas, monospace` },
  { label: 'Menlo', value: `Menlo, monospace` },
  { label: 'Courier New', value: `'Courier New', monospace` }
]

export const FONT_SIZES = [11, 12, 13, 14, 15, 16, 18, 20, 22, 24]

export interface EditorSettings {
  fontFamily: string
  fontSize: number
}

export const DEFAULT_SETTINGS: EditorSettings = {
  fontFamily: FONT_OPTIONS[0].value,
  fontSize: 14
}

const KEY = 'vidus.editor.settings'

export function loadSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<EditorSettings>
    return {
      fontFamily:
        typeof parsed.fontFamily === 'string' ? parsed.fontFamily : DEFAULT_SETTINGS.fontFamily,
      fontSize: typeof parsed.fontSize === 'number' ? parsed.fontSize : DEFAULT_SETTINGS.fontSize
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: EditorSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    /* storage unavailable — ignore */
  }
}
