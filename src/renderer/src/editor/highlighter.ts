// Pure highlighting computations, extracted from editor.ts (see docs/MODULARITY_AUDIT.md §2).
// The editor owns the dirty-flag caches and the async Tree-sitter lifecycle; these
// functions do the stateless work: per-line tokenizer states, bracket nesting
// depths, and bracket-pair matching.

import type { Position } from '../core/text-buffer'
import { isCollapsed, type Selection } from '../core/selection'
import { LineState, tokenizeLine, type LanguageDef } from '../lang/tokenizer'

/** The slice of a text buffer the highlighter needs — read-only line access. */
export interface HighlightBuffer {
  getLine(line: number): string
  getLineCount(): number
}

export const BRACKET_OPEN: Record<string, string> = { '(': ')', '[': ']', '{': '}' }
export const BRACKET_CLOSE: Record<string, string> = { ')': '(', ']': '[', '}': '{' }

/** Each line's starting tokenizer state (for the regex highlighter). */
export function computeLineStates(buf: HighlightBuffer, lang: LanguageDef): number[] {
  const count = buf.getLineCount()
  const states = new Array<number>(count)
  let state = LineState.Default
  for (let i = 0; i < count; i++) {
    states[i] = state
    state = tokenizeLine(buf.getLine(i), state, lang).endState
  }
  return states
}

/**
 * Bracket nesting depth at the start of each line. Drives bracket-pair
 * colorization. Approximate: counts `()[]{}` without excluding those in
 * strings/comments (cheap, and miscounts are purely cosmetic).
 */
export function computeBracketDepths(buf: HighlightBuffer): number[] {
  const count = buf.getLineCount()
  const depths = new Array<number>(count)
  let depth = 0
  for (let i = 0; i < count; i++) {
    depths[i] = depth
    const line = buf.getLine(i)
    for (let k = 0; k < line.length; k++) {
      const ch = line[k]
      if (BRACKET_OPEN[ch]) depth++
      else if (BRACKET_CLOSE[ch]) depth = Math.max(0, depth - 1)
    }
  }
  return depths
}

/**
 * If a collapsed caret sits on (or just after) a bracket, return the
 * `[bracket, match]` pair; otherwise null.
 */
export function matchBracket(buf: HighlightBuffer, sel: Selection): [Position, Position] | null {
  if (!isCollapsed(sel)) return null
  const p = sel.active
  const candidates: Position[] = [
    { line: p.line, column: p.column },
    { line: p.line, column: p.column - 1 }
  ]
  for (const c of candidates) {
    if (c.column < 0) continue
    const ch = buf.getLine(c.line)[c.column]
    if (ch && (BRACKET_OPEN[ch] || BRACKET_CLOSE[ch])) {
      const match = scanBracket(buf, c, ch)
      if (match) return [c, match]
    }
  }
  return null
}

const lineLen = (buf: HighlightBuffer, line: number): number => buf.getLine(line).length

/** Scan outward from a bracket to find its matching partner (cap: 20k chars). */
function scanBracket(buf: HighlightBuffer, pos: Position, ch: string): Position | null {
  const forward = ch in BRACKET_OPEN
  const want = forward ? BRACKET_OPEN[ch] : BRACKET_CLOSE[ch]
  let depth = 0
  let { line, column } = pos
  for (let steps = 0; steps < 20000; steps++) {
    // advance one character in the scan direction
    if (forward) {
      column++
      if (column > lineLen(buf, line)) {
        line++
        column = 0
        if (line >= buf.getLineCount()) return null
      }
    } else {
      column--
      if (column < 0) {
        line--
        if (line < 0) return null
        column = lineLen(buf, line)
      }
    }
    const cur = buf.getLine(line)[column]
    if (cur === ch) depth++
    else if (cur === want) {
      if (depth === 0) return { line, column }
      depth--
    }
  }
  return null
}
