import { describe, it, expect } from 'vitest'
import { SettingsStore } from '../src/renderer/src/services/settings-store'

// No `window` in the node test env, so the store is purely in-memory here.
describe('SettingsStore', () => {
  it('returns the fallback for an absent key', () => {
    const s = new SettingsStore()
    expect(s.get('theme', 'auto')).toBe('auto')
    expect(s.get('editor.fontSize', 14)).toBe(14)
  })

  it('reads back a value that was set', () => {
    const s = new SettingsStore()
    s.set('theme', 'midnight')
    expect(s.get('theme', 'auto')).toBe('midnight')
  })

  it('preserves value types (objects, numbers)', () => {
    const s = new SettingsStore()
    s.set('keybindings', { 'Ctrl+N': 'file.run' })
    s.set('editor.fontSize', 16)
    expect(s.get<Record<string, string>>('keybindings', {})).toEqual({ 'Ctrl+N': 'file.run' })
    expect(s.get('editor.fontSize', 14)).toBe(16)
  })

  it('notifies listeners on change and stops after unsubscribe', () => {
    const s = new SettingsStore()
    let count = 0
    const off = s.onChange(() => count++)
    s.set('a', 1)
    s.set('b', 2)
    off()
    s.set('c', 3)
    expect(count).toBe(2)
  })
})
