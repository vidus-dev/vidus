/**
 * Pure indentation helpers, factored out of the editor so they can be unit
 * tested without pulling in the canvas/DOM/tree-sitter machinery.
 */

/**
 * The indentation a new line should inherit when Enter is pressed: the leading
 * whitespace of the current line, clipped to the caret so splitting inside the
 * indentation doesn't over-indent.
 */
export function newlineIndent(line: string, column: number): string {
  const lead = line.match(/^[ \t]*/)?.[0] ?? ''
  return lead.slice(0, column)
}

/** How many leading characters to remove to outdent one level: a leading tab, or up to `tabSize` spaces. */
export function outdentWidth(line: string, tabSize: number): number {
  if (line[0] === '\t') return 1
  let n = 0
  while (n < tabSize && line[n] === ' ') n++
  return n
}
