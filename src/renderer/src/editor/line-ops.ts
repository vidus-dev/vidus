import { caret, isCollapsed, selEnd, selStart, type Selection } from '../core/selection'
import type { Position } from '../core/text-buffer'
import { outdentWidth } from './indent'
import type { EditingHost } from './editor-host'

/**
 * Whole-line editing operations (indent/outdent, comment toggle, move, duplicate,
 * delete, add-next-occurrence, go-to-line). Single responsibility: line-level
 * edits. They act on the editor only through `EditingHost`, so they carry no
 * canvas/DOM/render coupling.
 */

/** The sorted, unique set of line indices any cursor touches. */
function coveredLines(host: EditingHost): number[] {
  const set = new Set<number>()
  for (const sel of host.cursors()) {
    const a = selStart(sel)
    const b = selEnd(sel)
    // a multi-line selection ending at column 0 doesn't really touch its last line
    const end = b.line > a.line && b.column === 0 ? b.line - 1 : b.line
    for (let l = a.line; l <= end; l++) set.add(l)
  }
  return [...set].sort((x, y) => x - y)
}

export function hasMultilineSelection(host: EditingHost): boolean {
  return host.cursors().some((s) => selStart(s).line !== selEnd(s).line)
}

/** Shift cursor endpoints on each line by the line's column delta (clamped ≥0). */
function shiftColumns(host: EditingHost, deltas: Map<number, number>): void {
  const apply = (p: Position): void => {
    const d = deltas.get(p.line)
    if (d) p.column = Math.max(0, Math.min(p.column + d, host.lineLen(p.line)))
  }
  for (const sel of host.cursors()) {
    apply(sel.anchor)
    apply(sel.active)
    sel.desiredColumn = sel.active.column
  }
}

/** Shift every cursor by `delta` lines (clamped), keeping columns. */
function shiftLines(host: EditingHost, delta: number): void {
  const max = host.buffer.getLineCount() - 1
  const move = (p: Position): void => {
    p.line = Math.max(0, Math.min(p.line + delta, max))
    p.column = Math.min(p.column, host.lineLen(p.line))
  }
  for (const sel of host.cursors()) {
    move(sel.anchor)
    move(sel.active)
  }
}

/** Replace buffer lines [start, end] with `newLines` (used by move/duplicate). */
function replaceLines(host: EditingHost, start: number, end: number, newLines: string[]): void {
  host.buffer.delete({ line: start, column: 0 }, { line: end, column: host.lineLen(end) })
  host.buffer.insert({ line: start, column: 0 }, newLines.join('\n'))
}

/** Block indent (add one level) or outdent (remove up to one level) of covered lines. */
export function changeIndent(host: EditingHost, outdent: boolean): void {
  const lines = coveredLines(host)
  if (!lines.length) return
  host.beginEdit(null)
  const deltas = new Map<number, number>()
  for (const line of lines) {
    const text = host.buffer.getLine(line)
    if (outdent) {
      const n = outdentWidth(text, host.tabSize)
      if (n > 0) {
        host.buffer.delete({ line, column: 0 }, { line, column: n })
        deltas.set(line, -n)
      }
    } else {
      if (text.length === 0 && lines.length > 1) continue // skip blank lines in a block
      host.buffer.insert({ line, column: 0 }, host.indentUnit)
      deltas.set(line, host.indentUnit.length)
    }
  }
  shiftColumns(host, deltas)
  host.changed()
}

/** Toggle the language's line comment on every covered line. */
export function toggleComment(host: EditingHost): void {
  const lc = host.lineComment()
  if (!lc) return
  const lines = coveredLines(host).filter((l) => host.buffer.getLine(l).trim() !== '')
  if (!lines.length) return
  const allCommented = lines.every((l) => host.buffer.getLine(l).trimStart().startsWith(lc))
  host.beginEdit(null)
  const deltas = new Map<number, number>()
  for (const line of lines) {
    const text = host.buffer.getLine(line)
    const indent = text.length - text.trimStart().length
    if (allCommented) {
      const idx = text.indexOf(lc)
      let len = lc.length
      if (text[idx + len] === ' ') len++
      host.buffer.delete({ line, column: idx }, { line, column: idx + len })
      deltas.set(line, -len)
    } else {
      host.buffer.insert({ line, column: indent }, `${lc} `)
      deltas.set(line, lc.length + 1)
    }
  }
  shiftColumns(host, deltas)
  host.changed()
}

/** Move the covered block of lines up (-1) or down (+1). */
export function moveLines(host: EditingHost, dir: number): void {
  const lines = coveredLines(host)
  const first = lines[0]
  const last = lines[lines.length - 1]
  const count = host.buffer.getLineCount()
  if (dir < 0 ? first === 0 : last === count - 1) return
  const block: string[] = []
  for (let l = first; l <= last; l++) block.push(host.buffer.getLine(l))
  host.beginEdit(null)
  if (dir < 0) {
    const above = host.buffer.getLine(first - 1)
    replaceLines(host, first - 1, last, [...block, above])
  } else {
    const below = host.buffer.getLine(last + 1)
    replaceLines(host, first, last + 1, [below, ...block])
  }
  shiftLines(host, dir)
  host.changed()
}

/** Duplicate the covered block of lines below (or above) the originals. */
export function duplicateLines(host: EditingHost, down: boolean): void {
  const lines = coveredLines(host)
  const first = lines[0]
  const last = lines[lines.length - 1]
  const block: string[] = []
  for (let l = first; l <= last; l++) block.push(host.buffer.getLine(l))
  host.beginEdit(null)
  host.buffer.insert({ line: last, column: host.lineLen(last) }, `\n${block.join('\n')}`)
  if (down) shiftLines(host, block.length) // move carets onto the new copy
  host.changed()
}

/** Delete every covered line outright. */
export function deleteLines(host: EditingHost): void {
  const lines = coveredLines(host)
  const first = lines[0]
  const last = lines[lines.length - 1]
  const count = host.buffer.getLineCount()
  host.beginEdit(null)
  if (last - first + 1 >= count) {
    host.buffer.delete({ line: 0, column: 0 }, { line: count - 1, column: host.lineLen(count - 1) })
    host.setCursors([caret({ line: 0, column: 0 })])
  } else if (last < count - 1) {
    host.buffer.delete({ line: first, column: 0 }, { line: last + 1, column: 0 })
    host.setCursors([caret({ line: first, column: 0 })])
  } else {
    host.buffer.delete(
      { line: first - 1, column: host.lineLen(first - 1) },
      { line: last, column: host.lineLen(last) }
    )
    host.setCursors([caret({ line: first - 1, column: 0 })])
  }
  host.changed()
}

/**
 * Ctrl+D: if the primary cursor is a caret, select the word under it; else add the
 * next occurrence of the selected text as an additional cursor.
 */
export function addNextOccurrence(host: EditingHost): void {
  const sel = host.primary()
  if (isCollapsed(sel)) {
    const cursors = host.cursors()
    cursors[cursors.length - 1] = host.wordSelection(sel.active)
    host.breakCoalescing()
    host.changed()
    return
  }
  const needle = host.textBetween(selStart(sel), selEnd(sel))
  if (!needle || needle.includes('\n')) return

  const cursors = host.cursors()
  const taken = new Set(cursors.map((s) => `${selStart(s).line}:${selStart(s).column}`))
  const from = selEnd(sel)
  const lineCount = host.buffer.getLineCount()
  for (let step = 0; step <= lineCount; step++) {
    // scan forward from the primary's end, wrapping once through the document
    for (let line = from.line; line < lineCount; line++) {
      const text = host.buffer.getLine(line)
      const startCol = line === from.line ? from.column : 0
      const idx = text.indexOf(needle, startCol)
      if (idx !== -1 && !taken.has(`${line}:${idx}`)) {
        const next: Selection = {
          anchor: { line, column: idx },
          active: { line, column: idx + needle.length },
          desiredColumn: idx + needle.length
        }
        cursors.push(next)
        host.breakCoalescing()
        host.scrollCaretIntoView()
        host.changed()
        return
      }
    }
    from.line = 0 // wrap to the top for a second pass
    from.column = 0
  }
}

/** Ctrl+G: jump to a 1-based line number entered by the user. */
export function gotoLine(host: EditingHost): void {
  const input = window.prompt(`Go to line (1–${host.buffer.getLineCount()}):`)
  if (input === null) return
  const n = parseInt(input.trim(), 10)
  if (!Number.isFinite(n)) return
  const line = Math.max(0, Math.min(host.buffer.getLineCount() - 1, n - 1))
  host.setCursors([caret({ line, column: 0 })])
  host.breakCoalescing()
  host.changed()
}
