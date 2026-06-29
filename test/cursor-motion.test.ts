import { describe, expect, it } from 'vitest'
import {
  computeMove,
  moveLeft,
  moveRight,
  moveVertical,
  moveWordLeft,
  moveWordRight,
  type MotionBuffer
} from '../src/renderer/src/editor/cursor-motion'

// Minimal MotionBuffer over an array of lines — exactly the slice the module needs.
const buf = (lines: string[]): MotionBuffer => ({
  getLine: (line) => lines[line],
  getLineCount: () => lines.length
})

describe('moveLeft', () => {
  it('moves one column left within a line', () => {
    expect(moveLeft(buf(['hello']), { line: 0, column: 3 })).toEqual({ line: 0, column: 2 })
  })
  it('wraps to the end of the previous line at column 0', () => {
    expect(moveLeft(buf(['ab', 'cd']), { line: 1, column: 0 })).toEqual({ line: 0, column: 2 })
  })
  it('stays put at document start', () => {
    expect(moveLeft(buf(['ab']), { line: 0, column: 0 })).toEqual({ line: 0, column: 0 })
  })
})

describe('moveRight', () => {
  it('moves one column right within a line', () => {
    expect(moveRight(buf(['hello']), { line: 0, column: 1 })).toEqual({ line: 0, column: 2 })
  })
  it('wraps to the start of the next line at line end', () => {
    expect(moveRight(buf(['ab', 'cd']), { line: 0, column: 2 })).toEqual({ line: 1, column: 0 })
  })
  it('stays put at document end', () => {
    expect(moveRight(buf(['ab']), { line: 0, column: 2 })).toEqual({ line: 0, column: 2 })
  })
})

describe('moveVertical', () => {
  it('keeps the desired column when the target line is long enough', () => {
    expect(moveVertical(buf(['hello', 'world']), { line: 0, column: 4 }, 1, 4)).toEqual({
      line: 1,
      column: 4
    })
  })
  it('clamps the column to a shorter target line', () => {
    expect(moveVertical(buf(['hello', 'hi']), { line: 0, column: 4 }, 1, 4)).toEqual({
      line: 1,
      column: 2
    })
  })
  it('clamps to bounds (page up past the top)', () => {
    expect(moveVertical(buf(['a', 'b', 'c']), { line: 1, column: 0 }, -10, 0)).toEqual({
      line: 0,
      column: 0
    })
  })
})

describe('moveWordLeft / moveWordRight', () => {
  it('jumps to the start of the previous word', () => {
    expect(moveWordLeft(buf(['foo bar']), { line: 0, column: 7 })).toEqual({ line: 0, column: 4 })
  })
  it('skips trailing whitespace then the word', () => {
    expect(moveWordLeft(buf(['foo  bar']), { line: 0, column: 5 })).toEqual({ line: 0, column: 0 })
  })
  it('wraps to the previous line end at column 0', () => {
    expect(moveWordLeft(buf(['ab', 'cd']), { line: 1, column: 0 })).toEqual({ line: 0, column: 2 })
  })
  it('jumps to the end of the next word', () => {
    expect(moveWordRight(buf(['foo bar']), { line: 0, column: 0 })).toEqual({ line: 0, column: 3 })
  })
  it('wraps to the next line start at line end', () => {
    expect(moveWordRight(buf(['ab', 'cd']), { line: 0, column: 2 })).toEqual({ line: 1, column: 0 })
  })
})

describe('computeMove dispatch', () => {
  const b = buf(['hello', 'world'])
  it('home / end', () => {
    expect(computeMove(b, 'home', { line: 0, column: 3 }, 3, 10)).toEqual({ line: 0, column: 0 })
    expect(computeMove(b, 'end', { line: 0, column: 0 }, 0, 10)).toEqual({ line: 0, column: 5 })
  })
  it('pageDown uses the supplied pageLines count', () => {
    expect(computeMove(b, 'pageDown', { line: 0, column: 0 }, 0, 1)).toEqual({ line: 1, column: 0 })
  })
  it('unknown kind returns the position unchanged', () => {
    expect(computeMove(b, 'wat', { line: 0, column: 2 }, 2, 10)).toEqual({ line: 0, column: 2 })
  })
})
