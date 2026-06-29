import type { Position } from './text-buffer'

/**
 * A selection is an anchor (where it started) and an active end (where the
 * caret is). When anchor === active it's a plain caret. The editor holds an
 * array of these — one per cursor — so multi-cursor is just "more than one".
 */
export interface Selection {
  anchor: Position
  active: Position
  /** Preferred column, preserved across vertical motion over short lines. */
  desiredColumn: number
}

export function clonePos(p: Position): Position {
  return { line: p.line, column: p.column }
}

export function cloneSelection(s: Selection): Selection {
  return { anchor: clonePos(s.anchor), active: clonePos(s.active), desiredColumn: s.desiredColumn }
}

export function posEqual(a: Position, b: Position): boolean {
  return a.line === b.line && a.column === b.column
}

export function posCompare(a: Position, b: Position): number {
  return a.line !== b.line ? a.line - b.line : a.column - b.column
}

export function posMin(a: Position, b: Position): Position {
  return posCompare(a, b) <= 0 ? a : b
}

export function posMax(a: Position, b: Position): Position {
  return posCompare(a, b) >= 0 ? a : b
}

export function isCollapsed(s: Selection): boolean {
  return posEqual(s.anchor, s.active)
}

export function selStart(s: Selection): Position {
  return posMin(s.anchor, s.active)
}

export function selEnd(s: Selection): Position {
  return posMax(s.anchor, s.active)
}

export function caret(pos: Position): Selection {
  return { anchor: clonePos(pos), active: clonePos(pos), desiredColumn: pos.column }
}

const WORD_CHAR = /[A-Za-z0-9_]/

export function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && WORD_CHAR.test(ch)
}
