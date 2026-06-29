import { describe, expect, it } from 'vitest'
import { applyLspEdits, type LspTextEdit } from '../src/renderer/src/lang/lsp-edits'

const edit = (sl: number, sc: number, el: number, ec: number, newText: string): LspTextEdit => ({
  range: { start: { line: sl, character: sc }, end: { line: el, character: ec } },
  newText
})

describe('applyLspEdits', () => {
  it('returns the text unchanged for no edits', () => {
    expect(applyLspEdits('hello', [])).toBe('hello')
  })

  it('applies a single replacement', () => {
    // replace "world" on line 0 with "there"
    expect(applyLspEdits('hello world', [edit(0, 6, 0, 11, 'there')])).toBe('hello there')
  })

  it('applies multiple edits regardless of order (last-to-first)', () => {
    const text = 'let a = 1\nlet b = 2\n'
    // rename a→x (line 0) and b→y (line 1), given out of order
    const edits = [edit(1, 4, 1, 5, 'y'), edit(0, 4, 0, 5, 'x')]
    expect(applyLspEdits(text, edits)).toBe('let x = 1\nlet y = 2\n')
  })

  it('handles insertions (empty range)', () => {
    expect(applyLspEdits('ab', [edit(0, 1, 0, 1, 'X')])).toBe('aXb')
  })

  it('handles multi-line replacements', () => {
    const text = 'a\nb\nc\n'
    // replace from line 0 col 0 to line 2 col 0 with "Z\n"
    expect(applyLspEdits(text, [edit(0, 0, 2, 0, 'Z\n')])).toBe('Z\nc\n')
  })
})
