import { describe, expect, it } from 'vitest'
import {
  lineSelection,
  positionFromPoint,
  wordSelection,
  type GeometryBuffer,
  type PointGeometry
} from '../src/renderer/src/editor/selection-geometry'

const buf = (lines: string[]): GeometryBuffer => ({
  getLine: (line) => lines[line],
  getLineCount: () => lines.length
})

const geom = (over: Partial<PointGeometry> = {}): PointGeometry => ({
  scrollTop: 0,
  scrollLeft: 0,
  lineHeight: 20,
  charWidth: 10,
  textX: 50,
  tabSize: 2,
  ...over
})

describe('positionFromPoint', () => {
  it('maps a point to line and column', () => {
    // y 25 → line 1; x 80 → (80−50)/10 = 3 cols into the line
    expect(positionFromPoint(buf(['hello', 'world']), 80, 25, geom())).toEqual({
      line: 1,
      column: 3
    })
  })
  it('accounts for scroll offsets', () => {
    // y 5 + scrollTop 40 = 45 → line 2; x 60 + scrollLeft 20 − textX 50 = 30 → 3 cols
    expect(
      positionFromPoint(buf(['a', 'b', 'cccc']), 60, 5, geom({ scrollTop: 40, scrollLeft: 20 }))
    ).toEqual({ line: 2, column: 3 })
  })
  it('clamps the line to the last line', () => {
    expect(positionFromPoint(buf(['only']), 0, 9999, geom()).line).toBe(0)
  })
  it('clamps negative x to column 0', () => {
    expect(positionFromPoint(buf(['hello']), 0, 0, geom()).column).toBe(0)
  })
})

describe('lineSelection', () => {
  it('selects through the start of the next line when one follows', () => {
    expect(lineSelection(buf(['ab', 'cd']), 0)).toEqual({
      anchor: { line: 0, column: 0 },
      active: { line: 1, column: 0 },
      desiredColumn: 0
    })
  })
  it('selects to end of line on the last line', () => {
    expect(lineSelection(buf(['ab', 'cd']), 1)).toEqual({
      anchor: { line: 1, column: 0 },
      active: { line: 1, column: 2 },
      desiredColumn: 2
    })
  })
})

describe('wordSelection', () => {
  it('expands to the full word on a word char', () => {
    expect(wordSelection(buf(['foo bar']), { line: 0, column: 5 })).toEqual({
      anchor: { line: 0, column: 4 },
      active: { line: 0, column: 7 },
      desiredColumn: 7
    })
  })
  it('selects a single char on a non-word char', () => {
    expect(wordSelection(buf(['a + b']), { line: 0, column: 2 })).toEqual({
      anchor: { line: 0, column: 2 },
      active: { line: 0, column: 3 },
      desiredColumn: 3
    })
  })
})
