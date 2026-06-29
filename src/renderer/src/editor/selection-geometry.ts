// Pure selection/pointer geometry, extracted from editor.ts (see docs/MODULARITY_AUDIT.md §2).
// Maps points to buffer positions and builds line/word selections. No DOM, no state.

import type { Position } from '../core/text-buffer'
import { isWordChar, type Selection } from '../core/selection'
import { columnFromVisual } from './columns'

/** The slice of a text buffer this module needs — read-only line access. */
export interface GeometryBuffer {
  getLine(line: number): string
  getLineCount(): number
}

/** Viewport geometry needed to map a canvas point to a buffer position. */
export interface PointGeometry {
  scrollTop: number
  scrollLeft: number
  lineHeight: number
  charWidth: number
  /** Left edge of the text area (after the gutter). */
  textX: number
  tabSize: number
}

/**
 * Map a canvas-relative point (x, y) to a buffer position, clamping the line to
 * bounds and resolving the column from visual width (tabs included).
 */
export function positionFromPoint(
  buf: GeometryBuffer,
  x: number,
  y: number,
  g: PointGeometry
): Position {
  const line = Math.max(
    0,
    Math.min(buf.getLineCount() - 1, Math.floor((y + g.scrollTop) / g.lineHeight))
  )
  const targetVisual = Math.max(0, (x - g.textX + g.scrollLeft) / g.charWidth)
  const column = columnFromVisual(buf.getLine(line), targetVisual, g.tabSize)
  return { line, column }
}

/** Select a whole line, including its trailing newline when one follows. */
export function lineSelection(buf: GeometryBuffer, line: number): Selection {
  const hasNext = line < buf.getLineCount() - 1
  const active: Position = hasNext
    ? { line: line + 1, column: 0 }
    : { line, column: buf.getLine(line).length }
  return { anchor: { line, column: 0 }, active, desiredColumn: active.column }
}

/**
 * Select the word under `pos`. On a word char, expands to the full word; on a
 * non-word char, selects that single character.
 */
export function wordSelection(buf: GeometryBuffer, pos: Position): Selection {
  const text = buf.getLine(pos.line)
  let s = pos.column
  let e = pos.column
  if (isWordChar(text[pos.column])) {
    while (s > 0 && isWordChar(text[s - 1])) s--
    while (e < text.length && isWordChar(text[e])) e++
  } else if (e < text.length) {
    e = pos.column + 1
  }
  return {
    anchor: { line: pos.line, column: s },
    active: { line: pos.line, column: e },
    desiredColumn: e
  }
}
