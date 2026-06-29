// Pure viewport/scroll geometry, extracted from editor.ts (see docs/MODULARITY_AUDIT.md §2).
// The editor owns the scroll state; these functions compute new offsets from it.
// Mirrors the params-object style of computeScrollbars in scrollbars.ts.

export interface ScrollOffset {
  scrollTop: number
  scrollLeft: number
}

export interface ScrollMetrics extends ScrollOffset {
  lineCount: number
  lineHeight: number
  viewH: number
  /** Pixel width of the widest line. */
  contentWidth: number
  charWidth: number
  /** Width of the text area (viewW minus the gutter/text inset). */
  textViewW: number
}

/** Clamp scroll offsets so the viewport never scrolls past the content bounds. */
export function clampScroll(m: ScrollMetrics): ScrollOffset {
  const maxTop = Math.max(0, m.lineCount * m.lineHeight - m.viewH)
  const maxLeft = Math.max(0, m.contentWidth + m.charWidth * 2 - m.textViewW)
  return {
    scrollTop: Math.max(0, Math.min(m.scrollTop, maxTop)),
    scrollLeft: Math.max(0, Math.min(m.scrollLeft, maxLeft))
  }
}

export interface CaretReveal extends ScrollMetrics {
  /** Caret line index. */
  caretLine: number
  /** Caret horizontal pixel offset within the text area (visual cells × charWidth). */
  caretX: number
}

/**
 * Scroll the minimum amount needed to bring the caret into view (vertically and
 * horizontally), then clamp to content bounds.
 */
export function scrollCaretIntoView(m: CaretReveal): ScrollOffset {
  const top = m.caretLine * m.lineHeight
  const bottom = top + m.lineHeight
  let scrollTop = m.scrollTop
  if (top < scrollTop) scrollTop = top
  else if (bottom > scrollTop + m.viewH) scrollTop = bottom - m.viewH

  let scrollLeft = m.scrollLeft
  if (m.caretX < scrollLeft) scrollLeft = m.caretX
  else if (m.caretX + m.charWidth > scrollLeft + m.textViewW)
    scrollLeft = m.caretX + m.charWidth - m.textViewW

  return clampScroll({ ...m, scrollTop, scrollLeft })
}
