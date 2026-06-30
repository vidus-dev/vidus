/**
 * Editor preferences (font family + size), persisted to localStorage so the
 * user's choice survives restarts. This is the seed of a fuller settings
 * service later; for now it covers fonts.
 *
 * Fonts are monospace stacks: if the first family isn't installed, the browser
 * falls back down the list to a generic `monospace`, so selection always
 * "works" even when a given font is missing on the machine.
 */

import type { SettingsStore } from '../services/settings-store'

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

const FAMILY_KEY = 'editor.fontFamily'
const SIZE_KEY = 'editor.fontSize'

export function loadSettings(store: SettingsStore): EditorSettings {
  const fontFamily = store.get(FAMILY_KEY, DEFAULT_SETTINGS.fontFamily)
  const fontSize = store.get(SIZE_KEY, DEFAULT_SETTINGS.fontSize)
  return {
    fontFamily: typeof fontFamily === 'string' ? fontFamily : DEFAULT_SETTINGS.fontFamily,
    fontSize: typeof fontSize === 'number' ? fontSize : DEFAULT_SETTINGS.fontSize
  }
}

export function saveSettings(store: SettingsStore, settings: EditorSettings): void {
  store.set(FAMILY_KEY, settings.fontFamily)
  store.set(SIZE_KEY, settings.fontSize)
}
