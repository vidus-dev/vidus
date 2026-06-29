// Pure caret-motion geometry, extracted from editor.ts (see docs/MODULARITY_AUDIT.md §2).
// No view/selection state — given a buffer and a position, return the next position.
// Depends only on a narrow read-only buffer interface so it is trivially testable.

import type { Position } from '../core/text-buffer'
import { isWordChar } from '../core/selection'
import { nextColumn, prevColumn } from './columns'

/** The slice of a text buffer caret motion needs — read-only line access. */
export interface MotionBuffer {
  getLine(line: number): string
  getLineCount(): number
}

const lineLen = (buf: MotionBuffer, line: number): number => buf.getLine(line).length

/** Move one grapheme left, wrapping to the end of the previous line at column 0. */
export function moveLeft(buf: MotionBuffer, p: Position): Position {
  if (p.column > 0) return { line: p.line, column: prevColumn(buf.getLine(p.line), p.column) }
  if (p.line > 0) return { line: p.line - 1, column: lineLen(buf, p.line - 1) }
  return p
}

/** Move one grapheme right, wrapping to the start of the next line at line end. */
export function moveRight(buf: MotionBuffer, p: Position): Position {
  if (p.column < lineLen(buf, p.line))
    return { line: p.line, column: nextColumn(buf.getLine(p.line), p.column) }
  if (p.line < buf.getLineCount() - 1) return { line: p.line + 1, column: 0 }
  return p
}

/** Move `delta` lines, clamping to bounds and snapping column to the desired column. */
export function moveVertical(buf: MotionBuffer, p: Position, delta: number, desired: number): Position {
  const line = Math.max(0, Math.min(buf.getLineCount() - 1, p.line + delta))
  return { line, column: Math.min(desired, lineLen(buf, line)) }
}

/** Move to the start of the previous word, wrapping to the prior line's end at column 0. */
export function moveWordLeft(buf: MotionBuffer, p: Position): Position {
  if (p.column === 0)
    return p.line > 0 ? { line: p.line - 1, column: lineLen(buf, p.line - 1) } : p
  const text = buf.getLine(p.line)
  let i = p.column
  while (i > 0 && !isWordChar(text[i - 1])) i--
  while (i > 0 && isWordChar(text[i - 1])) i--
  return { line: p.line, column: i }
}

/** Move to the end of the next word, wrapping to the next line's start at line end. */
export function moveWordRight(buf: MotionBuffer, p: Position): Position {
  const text = buf.getLine(p.line)
  if (p.column >= text.length)
    return p.line < buf.getLineCount() - 1 ? { line: p.line + 1, column: 0 } : p
  let i = p.column
  while (i < text.length && !isWordChar(text[i])) i++
  while (i < text.length && isWordChar(text[i])) i++
  return { line: p.line, column: i }
}

/**
 * Resolve a named motion to its next position. Pure: view-dependent inputs
 * (`desired` column and `pageLines` count) are passed in by the caller.
 */
export function computeMove(
  buf: MotionBuffer,
  kind: string,
  p: Position,
  desired: number,
  pageLines: number
): Position {
  switch (kind) {
    case 'left':
      return moveLeft(buf, p)
    case 'right':
      return moveRight(buf, p)
    case 'up':
      return moveVertical(buf, p, -1, desired)
    case 'down':
      return moveVertical(buf, p, 1, desired)
    case 'pageUp':
      return moveVertical(buf, p, -pageLines, desired)
    case 'pageDown':
      return moveVertical(buf, p, pageLines, desired)
    case 'home':
      return { line: p.line, column: 0 }
    case 'end':
      return { line: p.line, column: lineLen(buf, p.line) }
    case 'wordLeft':
      return moveWordLeft(buf, p)
    case 'wordRight':
      return moveWordRight(buf, p)
    default:
      return p
  }
}
