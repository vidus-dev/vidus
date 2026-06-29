/**
 * Apply LSP `TextEdit[]` to a document string. Pure + standalone so it can be
 * used both for the open editor (format/rename) and for closed files on disk
 * (rename across the workspace), and unit-tested without a DOM.
 *
 * LSP positions are zero-based (line, character) in UTF-16 code units — which is
 * exactly how JS strings index, so no encoding conversion is needed.
 */

export interface LspPosition {
  line: number
  character: number
}

export interface LspTextEdit {
  range: { start: LspPosition; end: LspPosition }
  newText: string
}

/** Returns `text` with all edits applied. Edits may be in any order. */
export function applyLspEdits(text: string, edits: LspTextEdit[]): string {
  if (!edits.length) return text

  // Offset of the start of each line.
  const lineStarts = [0]
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') lineStarts.push(i + 1)
  }
  const offset = (p: LspPosition): number => {
    if (p.line < 0) return 0
    if (p.line >= lineStarts.length) return text.length
    return Math.min(text.length, lineStarts[p.line] + Math.max(0, p.character))
  }

  // Apply from the end backwards so earlier offsets stay valid. Ties: later end first.
  const mapped = edits
    .map((e) => ({ start: offset(e.range.start), end: offset(e.range.end), newText: e.newText }))
    .sort((a, b) => b.start - a.start || b.end - a.end)

  let out = text
  for (const e of mapped) {
    out = out.slice(0, e.start) + e.newText + out.slice(e.end)
  }
  return out
}
