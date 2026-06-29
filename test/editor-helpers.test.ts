import { describe, expect, it } from 'vitest'
import { newlineIndent, outdentWidth } from '../src/renderer/src/editor/indent'

describe('newlineIndent', () => {
  it('carries the leading whitespace of the current line', () => {
    expect(newlineIndent('    foo()', 9)).toBe('    ')
    expect(newlineIndent('\t\tbar', 5)).toBe('\t\t')
    expect(newlineIndent('nostart', 3)).toBe('')
  })

  it('clips to the caret so splitting inside the indent does not over-indent', () => {
    expect(newlineIndent('      x', 3)).toBe('   ')
  })
})

describe('outdentWidth', () => {
  it('removes a single leading tab', () => {
    expect(outdentWidth('\tfoo', 4)).toBe(1)
  })

  it('removes up to tabSize leading spaces', () => {
    expect(outdentWidth('    foo', 2)).toBe(2)
    expect(outdentWidth('   foo', 4)).toBe(3)
    expect(outdentWidth('foo', 4)).toBe(0)
  })

  it('stops at the first non-space', () => {
    expect(outdentWidth(' \tfoo', 4)).toBe(1)
  })
})
