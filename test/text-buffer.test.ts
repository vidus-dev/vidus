import { describe, expect, it } from 'vitest'
import { LineArrayBuffer, comparePositions, detectEol } from '../src/renderer/src/core/text-buffer'

describe('detectEol', () => {
  it('defaults to LF when there is no CRLF', () => {
    expect(detectEol('')).toBe('\n')
    expect(detectEol('a\nb\nc')).toBe('\n')
  })

  it('detects CRLF when the first newline is part of one', () => {
    expect(detectEol('a\r\nb\r\nc')).toBe('\r\n')
  })

  it('treats a leading lone LF as LF even if a later CRLF exists', () => {
    expect(detectEol('a\nb\r\nc')).toBe('\n')
  })
})

describe('LineArrayBuffer line endings', () => {
  it('strips CR when splitting so lines carry no stray \\r', () => {
    const b = new LineArrayBuffer('alpha\r\nbeta\r\ngamma')
    expect(b.getLineCount()).toBe(3)
    expect(b.getLine(0)).toBe('alpha')
    expect(b.getLine(1)).toBe('beta')
  })

  it('round-trips a CRLF file unchanged via getText()', () => {
    const text = 'one\r\ntwo\r\nthree'
    expect(new LineArrayBuffer(text).getText()).toBe(text)
  })

  it('round-trips an LF file unchanged via getText()', () => {
    const text = 'one\ntwo\nthree'
    expect(new LineArrayBuffer(text).getText()).toBe(text)
  })

  it('preserves the original EOL after an edit (no mixed endings)', () => {
    const b = new LineArrayBuffer('one\r\ntwo')
    b.insert({ line: 1, column: 3 }, '\nmid') // type a new line with LF
    // getText must re-emit every separator as CRLF, not a mix
    expect(b.getText()).toBe('one\r\ntwo\r\nmid')
    expect(b.getEol()).toBe('\r\n')
  })

  it('normalizes pasted CRLF text on insert (no embedded \\r)', () => {
    const b = new LineArrayBuffer('') // LF buffer
    b.insert({ line: 0, column: 0 }, 'x\r\ny')
    expect(b.getLine(0)).toBe('x')
    expect(b.getLine(1)).toBe('y')
    expect(b.getText()).toBe('x\ny')
  })

  it('handles lone CR (old Mac) as a line separator', () => {
    const b = new LineArrayBuffer('a\rb')
    expect(b.getLineCount()).toBe(2)
  })
})

describe('LineArrayBuffer insert/delete', () => {
  it('inserts within a line and returns the end position', () => {
    const b = new LineArrayBuffer('hello')
    const end = b.insert({ line: 0, column: 5 }, ' world')
    expect(b.getLine(0)).toBe('hello world')
    expect(end).toEqual({ line: 0, column: 11 })
  })

  it('inserts a multi-line block and reports the trailing position', () => {
    const b = new LineArrayBuffer('ab')
    const end = b.insert({ line: 0, column: 1 }, 'X\nY')
    expect(b.getText()).toBe('aX\nYb')
    expect(end).toEqual({ line: 1, column: 1 })
  })

  it('deletes a range spanning lines, order-independent', () => {
    const b = new LineArrayBuffer('one\ntwo\nthree')
    const at = b.delete({ line: 2, column: 2 }, { line: 0, column: 1 })
    expect(b.getText()).toBe('oree')
    expect(at).toEqual({ line: 0, column: 1 })
  })

  it('always keeps at least one line', () => {
    const b = new LineArrayBuffer('')
    expect(b.getLineCount()).toBe(1)
    expect(b.getLine(0)).toBe('')
  })

  it('clamps out-of-range positions instead of throwing', () => {
    const b = new LineArrayBuffer('hi')
    expect(() => b.insert({ line: 99, column: 99 }, '!')).not.toThrow()
    expect(b.getLine(0)).toBe('hi!')
  })
})

describe('comparePositions', () => {
  it('orders by line then column', () => {
    expect(comparePositions({ line: 0, column: 5 }, { line: 1, column: 0 })).toBeLessThan(0)
    expect(comparePositions({ line: 1, column: 2 }, { line: 1, column: 2 })).toBe(0)
    expect(comparePositions({ line: 2, column: 0 }, { line: 1, column: 9 })).toBeGreaterThan(0)
  })
})
