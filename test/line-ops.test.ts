import { describe, expect, it } from 'vitest'
import { LineArrayBuffer } from '../src/renderer/src/core/text-buffer'
import { caret, type Selection } from '../src/renderer/src/core/selection'
import type { EditingHost } from '../src/renderer/src/editor/editor-host'
import {
  changeIndent,
  deleteLines,
  duplicateLines,
  moveLines,
  toggleComment
} from '../src/renderer/src/editor/line-ops'

/** A minimal in-memory EditingHost — proves line-ops are testable with no DOM. */
function makeHost(text: string, cursors: Selection[]): EditingHost {
  const buffer = new LineArrayBuffer(text)
  let curs = cursors
  return {
    buffer,
    tabSize: 2,
    indentUnit: '  ',
    lineComment: () => '//',
    cursors: () => curs,
    setCursors: (c) => {
      curs = c
    },
    primary: () => curs[curs.length - 1],
    beginEdit: () => {},
    changed: () => {},
    breakCoalescing: () => {},
    lineLen: (l) => buffer.getLine(l).length,
    wordSelection: (pos) => caret(pos),
    textBetween: () => '',
    scrollCaretIntoView: () => {}
  }
}

const span = (l0: number, c0: number, l1: number, c1: number): Selection => ({
  anchor: { line: l0, column: c0 },
  active: { line: l1, column: c1 },
  desiredColumn: c1
})

describe('changeIndent', () => {
  it('indents every covered line by one level', () => {
    const host = makeHost('a\nb', [span(0, 0, 1, 1)])
    changeIndent(host, false)
    expect(host.buffer.getText()).toBe('  a\n  b')
  })

  it('outdents up to one level', () => {
    const host = makeHost('    a\n  b', [span(0, 0, 1, 1)])
    changeIndent(host, true)
    expect(host.buffer.getText()).toBe('  a\nb')
  })
})

describe('toggleComment', () => {
  it('comments uncommented lines and uncomments commented ones', () => {
    const host = makeHost('a\nb', [span(0, 0, 1, 1)])
    toggleComment(host)
    expect(host.buffer.getText()).toBe('// a\n// b')
    toggleComment(host)
    expect(host.buffer.getText()).toBe('a\nb')
  })
})

describe('moveLines', () => {
  it('moves the caret line down past its neighbor', () => {
    const host = makeHost('a\nb\nc', [caret({ line: 0, column: 0 })])
    moveLines(host, 1)
    expect(host.buffer.getText()).toBe('b\na\nc')
  })

  it('does nothing at the top edge when moving up', () => {
    const host = makeHost('a\nb', [caret({ line: 0, column: 0 })])
    moveLines(host, -1)
    expect(host.buffer.getText()).toBe('a\nb')
  })
})

describe('duplicateLines', () => {
  it('duplicates the caret line below', () => {
    const host = makeHost('a\nb', [caret({ line: 0, column: 0 })])
    duplicateLines(host, true)
    expect(host.buffer.getText()).toBe('a\na\nb')
  })
})

describe('deleteLines', () => {
  it('deletes a middle line', () => {
    const host = makeHost('a\nb\nc', [caret({ line: 1, column: 0 })])
    deleteLines(host)
    expect(host.buffer.getText()).toBe('a\nc')
  })

  it('clears to a single empty line when deleting everything', () => {
    const host = makeHost('a\nb', [span(0, 0, 1, 1)])
    deleteLines(host)
    expect(host.buffer.getText()).toBe('')
  })
})
