import { describe, expect, it } from 'vitest'
import { UndoHistory, type EditorSnapshot } from '../src/renderer/src/editor/history'

const snap = (text: string): EditorSnapshot => ({
  text,
  selections: [{ anchor: { line: 0, column: 0 }, active: { line: 0, column: 0 }, desiredColumn: 0 }]
})

describe('UndoHistory', () => {
  it('returns null when there is nothing to undo/redo', () => {
    const h = new UndoHistory()
    expect(h.undo(snap('a'))).toBeNull()
    expect(h.redo(snap('a'))).toBeNull()
  })

  it('undo restores the recorded pre-edit state; redo replays it', () => {
    const h = new UndoHistory()
    h.record(snap('v1'), null) // before editing to v2
    const undone = h.undo(snap('v2'))
    expect(undone?.text).toBe('v1')
    const redone = h.redo(snap('v1'))
    expect(redone?.text).toBe('v2')
  })

  it('coalesces consecutive edits sharing a non-null key into one step', () => {
    const h = new UndoHistory()
    h.record(snap('a'), 'type') // recorded
    h.record(snap('ab'), 'type') // coalesced — NOT recorded
    expect(h.undo(snap('abc'))?.text).toBe('a')
    expect(h.undo(snap('a'))).toBeNull() // only one step existed
  })

  it('a null key always starts a new step', () => {
    const h = new UndoHistory()
    h.record(snap('a'), 'type')
    h.record(snap('ab'), null) // distinct step
    expect(h.undo(snap('ab\n'))?.text).toBe('ab')
    expect(h.undo(snap('ab'))?.text).toBe('a')
  })

  it('a new edit clears the redo stack', () => {
    const h = new UndoHistory()
    h.record(snap('a'), null)
    h.undo(snap('b')) // redo now has 'b'
    h.record(snap('a'), null) // new edit → redo cleared
    expect(h.redo(snap('a'))).toBeNull()
  })

  it('clear() drops everything', () => {
    const h = new UndoHistory()
    h.record(snap('a'), null)
    h.clear()
    expect(h.undo(snap('b'))).toBeNull()
  })
})
