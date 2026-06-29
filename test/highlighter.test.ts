import { describe, expect, it } from 'vitest'
import {
  computeBracketDepths,
  matchBracket,
  type HighlightBuffer
} from '../src/renderer/src/editor/highlighter'
import { caret, type Selection } from '../src/renderer/src/core/selection'

const buf = (lines: string[]): HighlightBuffer => ({
  getLine: (line) => lines[line],
  getLineCount: () => lines.length
})

// A collapsed selection at the given position.
const at = (line: number, column: number): Selection => caret({ line, column })

describe('computeBracketDepths', () => {
  it('reports the depth at the START of each line', () => {
    // line 0 opens two brackets → lines 1 and 2 both START at depth 2
    // (line 2's own closers only affect what a line 3 would start at)
    expect(computeBracketDepths(buf(['foo({', 'bar', '})']))).toEqual([0, 2, 2])
  })
  it('never goes negative on unbalanced closers', () => {
    expect(computeBracketDepths(buf([')))', 'x']))).toEqual([0, 0])
  })
  it('handles a flat, bracket-free document', () => {
    expect(computeBracketDepths(buf(['abc', 'def']))).toEqual([0, 0])
  })
})

describe('matchBracket', () => {
  it('matches an opening bracket forward on the same line', () => {
    // caret on '(' at column 1
    expect(matchBracket(buf(['a(b)c']), at(0, 1))).toEqual([
      { line: 0, column: 1 },
      { line: 0, column: 3 }
    ])
  })
  it('matches a closing bracket just before the caret', () => {
    // caret at column 4 (just after the ')' at column 3)
    expect(matchBracket(buf(['a(b)c']), at(0, 4))).toEqual([
      { line: 0, column: 3 },
      { line: 0, column: 1 }
    ])
  })
  it('matches across multiple lines', () => {
    const m = matchBracket(buf(['foo(', '  bar', ')']), at(0, 3))
    expect(m).toEqual([
      { line: 0, column: 3 },
      { line: 2, column: 0 }
    ])
  })
  it('returns null when the caret is not on a bracket', () => {
    expect(matchBracket(buf(['abc']), at(0, 1))).toBeNull()
  })
  it('returns null for an unmatched bracket', () => {
    expect(matchBracket(buf(['(a']), at(0, 0))).toBeNull()
  })
  it('returns null when the selection is not collapsed', () => {
    const sel: Selection = { anchor: { line: 0, column: 0 }, active: { line: 0, column: 2 }, desiredColumn: 2 }
    expect(matchBracket(buf(['(a)']), sel)).toBeNull()
  })
})
