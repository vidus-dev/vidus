import { describe, expect, it } from 'vitest'
import {
  columnFromVisual,
  expandTabs,
  isWide,
  lineWidth,
  nextColumn,
  prevColumn,
  visualWidth
} from '../src/renderer/src/editor/columns'

const EMOJI = '😀' // astral, surrogate pair (length 2 in UTF-16)

describe('visualWidth — tabs', () => {
  it('expands a leading tab to the tab stop', () => {
    expect(visualWidth('\tx', 1, 4)).toBe(4) // tab → 4 cells
    expect(visualWidth('\tx', 2, 4)).toBe(5) // + the 'x'
  })

  it('tab advances to the NEXT stop, not a fixed width', () => {
    expect(visualWidth('ab\tc', 3, 4)).toBe(4) // 'ab' = 2, tab fills to 4
    expect(visualWidth('abcd\te', 5, 4)).toBe(8) // already at a stop → full tab
  })
})

describe('visualWidth — wide glyphs & surrogates', () => {
  it('counts wide CJK as two cells', () => {
    expect(visualWidth('中x', 1, 4)).toBe(2)
    expect(visualWidth('中x', 2, 4)).toBe(3)
  })

  it('counts an astral emoji (2 UTF-16 units) as two cells', () => {
    expect(visualWidth(`${EMOJI}x`, 2, 4)).toBe(2)
  })

  it('plain ASCII is one cell each', () => {
    expect(lineWidth('hello', 4)).toBe(5)
  })
})

describe('columnFromVisual (mouse → caret)', () => {
  it('maps a click past a tab to the right column', () => {
    // 'a\tb' visual: a@0, tab fills 1..4, b@4
    expect(columnFromVisual('a\tb', 0, 4)).toBe(0)
    expect(columnFromVisual('a\tb', 4, 4)).toBe(2) // at 'b'
  })

  it('clamps within the line', () => {
    expect(columnFromVisual('abc', 99, 4)).toBe(3)
    expect(columnFromVisual('abc', -5, 4)).toBe(0)
  })
})

describe('code-point stepping', () => {
  it('nextColumn steps over a surrogate pair as one unit', () => {
    expect(nextColumn(`${EMOJI}x`, 0)).toBe(2) // skip the whole emoji
    expect(nextColumn(`${EMOJI}x`, 2)).toBe(3)
  })

  it('prevColumn steps back over a surrogate pair as one unit', () => {
    expect(prevColumn(`${EMOJI}x`, 2)).toBe(0)
    expect(prevColumn('ab', 2)).toBe(1)
  })
})

describe('expandTabs (rendering)', () => {
  it('replaces tabs with the right number of spaces for the tab stop', () => {
    expect(expandTabs('\tx', 0, 4)).toBe('    x')
    expect(expandTabs('ab\tc', 0, 4)).toBe('ab  c') // 'ab' then 2 spaces to stop 4
  })

  it('leaves tab-free text untouched', () => {
    expect(expandTabs('hello', 0, 4)).toBe('hello')
  })
})

describe('isWide', () => {
  it('flags CJK and astral, not ASCII', () => {
    expect(isWide('中'.codePointAt(0)!)).toBe(true)
    expect(isWide(EMOJI.codePointAt(0)!)).toBe(true)
    expect(isWide('a'.codePointAt(0)!)).toBe(false)
  })
})
