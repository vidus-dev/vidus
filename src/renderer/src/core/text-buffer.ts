/**
 * Text storage for the editor.
 *
 * Positions are zero-based: { line, column }. The buffer always has at least
 * one line. This is the ONLY contract the rest of the editor depends on — the
 * `LineArrayBuffer` below is a simple first implementation that we can later
 * swap for a piece table (Phase 3) without changing any caller.
 */

export interface Position {
  /** Zero-based line index. */
  line: number
  /** Zero-based column (character offset within the line). */
  column: number
}

export interface ITextBuffer {
  getLineCount(): number
  getLine(line: number): string
  getText(): string
  /** The line ending this buffer round-trips with on `getText()` ('\n' or '\r\n'). */
  getEol(): string
  /** Insert `text` at `pos`. Returns the position immediately after the inserted text. */
  insert(pos: Position, text: string): Position
  /** Delete everything in [start, end). Order-independent. Returns the start position. */
  delete(start: Position, end: Position): Position
}

/** Split on any newline flavor (CRLF, lone CR, LF) so no stray `\r` ends up in a line. */
const NEWLINE = /\r\n|\r|\n/

/** Detect the dominant line ending so a file is saved back with the one it came with. */
export function detectEol(text: string): '\n' | '\r\n' {
  const crlf = text.indexOf('\r\n')
  if (crlf === -1) return '\n'
  const lf = text.indexOf('\n')
  // CRLF wins only if the first '\n' is part of a '\r\n'.
  return crlf === lf - 1 ? '\r\n' : '\n'
}

export function comparePositions(a: Position, b: Position): number {
  if (a.line !== b.line) return a.line - b.line
  return a.column - b.column
}

/**
 * Simplest correct implementation: one string per line.
 * Fine for typical files; we'll graduate to a piece table for large files.
 */
export class LineArrayBuffer implements ITextBuffer {
  private lines: string[]
  private eol: '\n' | '\r\n'

  constructor(text = '') {
    this.eol = detectEol(text)
    this.lines = text.split(NEWLINE)
    if (this.lines.length === 0) this.lines = ['']
  }

  getLineCount(): number {
    return this.lines.length
  }

  getLine(line: number): string {
    return this.lines[line] ?? ''
  }

  getText(): string {
    return this.lines.join(this.eol)
  }

  getEol(): string {
    return this.eol
  }

  insert(pos: Position, text: string): Position {
    const line = this.clampLine(pos.line)
    const col = this.clampColumn(line, pos.column)
    const current = this.lines[line]
    const before = current.slice(0, col)
    const after = current.slice(col)

    const parts = text.split(NEWLINE)
    if (parts.length === 1) {
      this.lines[line] = before + parts[0] + after
      return { line, column: col + parts[0].length }
    }

    const inserted: string[] = [before + parts[0]]
    for (let i = 1; i < parts.length - 1; i++) inserted.push(parts[i])
    const last = parts[parts.length - 1]
    inserted.push(last + after)

    this.lines.splice(line, 1, ...inserted)
    return { line: line + parts.length - 1, column: last.length }
  }

  delete(start: Position, end: Position): Position {
    if (comparePositions(start, end) > 0) [start, end] = [end, start]

    const sLine = this.clampLine(start.line)
    const eLine = this.clampLine(end.line)
    const sCol = this.clampColumn(sLine, start.column)
    const eCol = this.clampColumn(eLine, end.column)

    if (sLine === eLine) {
      const l = this.lines[sLine]
      this.lines[sLine] = l.slice(0, sCol) + l.slice(eCol)
    } else {
      const head = this.lines[sLine].slice(0, sCol)
      const tail = this.lines[eLine].slice(eCol)
      this.lines.splice(sLine, eLine - sLine + 1, head + tail)
    }

    return { line: sLine, column: sCol }
  }

  private clampLine(line: number): number {
    return Math.max(0, Math.min(line, this.lines.length - 1))
  }

  private clampColumn(line: number, col: number): number {
    return Math.max(0, Math.min(col, this.lines[line].length))
  }
}
