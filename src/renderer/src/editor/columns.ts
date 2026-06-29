/**
 * Column ↔ visual-cell mapping for the canvas editor.
 *
 * The buffer addresses text by UTF-16 column index, but on screen we lay out in
 * fixed-width *cells*: a tab expands to the next tab stop, a wide glyph (CJK /
 * fullwidth / astral incl. most emoji) takes two cells, everything else one.
 * Centralizing the mapping here lets the editor place carets, selections, and
 * the mouse correctly for real-world files instead of assuming 1 column == 1 cell.
 *
 * Pure and DOM-free so it can be unit tested.
 */

/** True for code points that occupy two monospace cells. */
export function isWide(cp: number): boolean {
  return (
    cp > 0xffff || // astral plane: most emoji, rare CJK
    (cp >= 0x1100 && cp <= 0x115f) || // Hangul Jamo
    (cp >= 0x2e80 && cp <= 0x303e) || // CJK radicals, Kangxi, symbols
    (cp >= 0x3041 && cp <= 0x33ff) || // Hiragana..CJK compatibility
    (cp >= 0x3400 && cp <= 0x4dbf) || // CJK Ext A
    (cp >= 0x4e00 && cp <= 0x9fff) || // CJK Unified
    (cp >= 0xa000 && cp <= 0xa4cf) || // Yi
    (cp >= 0xac00 && cp <= 0xd7a3) || // Hangul syllables
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK compatibility ideographs
    (cp >= 0xfe30 && cp <= 0xfe4f) || // CJK compatibility forms
    (cp >= 0xff00 && cp <= 0xff60) || // Fullwidth forms
    (cp >= 0xffe0 && cp <= 0xffe6)
  )
}

/** Cells consumed by the code point `cp` starting at visual column `at`. */
function cells(cp: number, at: number, tabSize: number): number {
  if (cp === 0x09) return tabSize - (at % tabSize) // tab → next stop
  return isWide(cp) ? 2 : 1
}

/** Visual cell offset of UTF-16 index `col` within `text`. */
export function visualWidth(text: string, col: number, tabSize: number): number {
  let v = 0
  const end = Math.min(col, text.length)
  for (let i = 0; i < end; ) {
    const cp = text.codePointAt(i) ?? 0
    v += cells(cp, v, tabSize)
    i += cp > 0xffff ? 2 : 1
  }
  return v
}

/** Total visual width of a line. */
export function lineWidth(text: string, tabSize: number): number {
  return visualWidth(text, text.length, tabSize)
}

/** The UTF-16 column nearest to visual cell `target` (for mouse → caret). */
export function columnFromVisual(text: string, target: number, tabSize: number): number {
  if (target <= 0) return 0
  let v = 0
  let i = 0
  while (i < text.length) {
    const cp = text.codePointAt(i) ?? 0
    const w = cells(cp, v, tabSize)
    if (v + w / 2 > target) break // target falls in the first half of this cell
    v += w
    i += cp > 0xffff ? 2 : 1
  }
  return i
}

/** Next caret column after `col`, stepping over a surrogate pair as one unit. */
export function nextColumn(text: string, col: number): number {
  if (col >= text.length) return text.length
  const cp = text.codePointAt(col) ?? 0
  return col + (cp > 0xffff ? 2 : 1)
}

/** Previous caret column before `col`, stepping over a surrogate pair as one unit. */
export function prevColumn(text: string, col: number): number {
  if (col <= 0) return 0
  const lo = text.charCodeAt(col - 1)
  if (lo >= 0xdc00 && lo <= 0xdfff && col >= 2) {
    const hi = text.charCodeAt(col - 2)
    if (hi >= 0xd800 && hi <= 0xdbff) return col - 2
  }
  return col - 1
}

/** Expand tabs in `slice` to spaces given the slice begins at visual column `startVisual`. */
export function expandTabs(slice: string, startVisual: number, tabSize: number): string {
  if (!slice.includes('\t')) return slice
  let out = ''
  let v = startVisual
  for (const ch of slice) {
    if (ch === '\t') {
      const n = tabSize - (v % tabSize)
      out += ' '.repeat(n)
      v += n
    } else {
      out += ch
      v += isWide(ch.codePointAt(0) ?? 0) ? 2 : 1
    }
  }
  return out
}
