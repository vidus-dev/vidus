import { describe, expect, it } from 'vitest'
import { CommandRegistry } from '../src/renderer/src/services/commands'
import { eventToChord, KeybindingService } from '../src/renderer/src/services/keybindings'

/** Build a KeyboardEvent-like object good enough for the pure resolver. */
function ev(key: string, mods: Partial<KeyboardEvent> = {}): KeyboardEvent {
  return {
    key,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    ...mods
  } as KeyboardEvent
}

describe('eventToChord', () => {
  it('orders modifiers Ctrl, Alt, Shift and upper-cases letters', () => {
    expect(eventToChord(ev('p', { ctrlKey: true }))).toBe('Ctrl+P')
    expect(eventToChord(ev('P', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+P')
    expect(eventToChord(ev('ArrowUp', { altKey: true, shiftKey: true }))).toBe('Alt+Shift+ArrowUp')
  })

  it('folds Cmd (meta) to Ctrl for cross-platform parity', () => {
    expect(eventToChord(ev('s', { metaKey: true }))).toBe('Ctrl+S')
  })

  it('keeps named keys verbatim and maps space', () => {
    expect(eventToChord(ev('F5'))).toBe('F5')
    expect(eventToChord(ev(' ', { ctrlKey: true }))).toBe('Ctrl+Space')
    expect(eventToChord(ev('`', { ctrlKey: true }))).toBe('Ctrl+`')
  })

  it('returns null for a bare modifier press', () => {
    expect(eventToChord(ev('Control', { ctrlKey: true }))).toBeNull()
    expect(eventToChord(ev('Shift', { shiftKey: true }))).toBeNull()
  })
})

describe('KeybindingService', () => {
  function registry(): CommandRegistry {
    const reg = new CommandRegistry()
    reg.register({ id: 'file.new', title: 'New File', key: 'Ctrl+N', run: () => {} })
    reg.register({ id: 'file.run', title: 'Run', key: 'F5', run: () => {} })
    return reg
  }

  it('resolves an event to a command via the command default key', () => {
    const kb = new KeybindingService(registry())
    expect(kb.resolve(ev('n', { ctrlKey: true }))).toBe('file.new')
    expect(kb.resolve(ev('F5'))).toBe('file.run')
    expect(kb.resolve(ev('z', { ctrlKey: true }))).toBeNull()
  })

  it('applies extra default chords', () => {
    const kb = new KeybindingService(registry(), [{ chord: 'Ctrl+K', command: 'file.new' }])
    expect(kb.resolve(ev('k', { ctrlKey: true }))).toBe('file.new')
  })

  it('lets user overrides win over defaults', () => {
    const kb = new KeybindingService(registry())
    kb.set('Ctrl+N', 'file.run') // steal Ctrl+N
    expect(kb.resolve(ev('n', { ctrlKey: true }))).toBe('file.run')
    kb.reset()
    expect(kb.resolve(ev('n', { ctrlKey: true }))).toBe('file.new')
  })
})
