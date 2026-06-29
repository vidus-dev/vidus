import { describe, expect, it } from 'vitest'
import {
  caret,
  isCollapsed,
  isWordChar,
  posCompare,
  posEqual,
  posMax,
  posMin,
  selEnd,
  selStart
} from '../src/renderer/src/core/selection'

describe('position helpers', () => {
  const a = { line: 1, column: 2 }
  const b = { line: 3, column: 0 }

  it('posCompare / posEqual', () => {
    expect(posCompare(a, b)).toBeLessThan(0)
    expect(posEqual(a, { line: 1, column: 2 })).toBe(true)
    expect(posEqual(a, b)).toBe(false)
  })

  it('posMin / posMax', () => {
    expect(posMin(a, b)).toBe(a)
    expect(posMax(a, b)).toBe(b)
  })
})

describe('selection helpers', () => {
  it('a caret is collapsed and starts == ends', () => {
    const c = caret({ line: 2, column: 4 })
    expect(isCollapsed(c)).toBe(true)
    expect(selStart(c)).toEqual(selEnd(c))
  })

  it('selStart/selEnd normalize a reversed selection', () => {
    const sel = { anchor: { line: 5, column: 1 }, active: { line: 2, column: 3 }, desiredColumn: 3 }
    expect(selStart(sel)).toEqual({ line: 2, column: 3 })
    expect(selEnd(sel)).toEqual({ line: 5, column: 1 })
    expect(isCollapsed(sel)).toBe(false)
  })
})

describe('isWordChar', () => {
  it('accepts identifier characters and rejects others', () => {
    for (const ch of ['a', 'Z', '0', '_']) expect(isWordChar(ch)).toBe(true)
    for (const ch of [' ', '.', '-', '(', undefined]) expect(isWordChar(ch)).toBe(false)
  })
})
