/**
 * Scrollbar geometry — pure math, no DOM. Given the viewport and content sizes,
 * computes the thumb rects and the scroll ranges. The editor draws the thumbs and
 * handles dragging; this just answers "where do they go". Pure ⇒ unit-testable.
 */

export interface ScrollViewport {
  viewW: number
  viewH: number
  gutter: number
  textX: number
  sbSize: number
  charWidth: number
  scrollTop: number
  scrollLeft: number
  /** Total document height in px (lineCount × lineHeight). */
  contentH: number
  /** Widest line in px (visual). */
  contentW: number
}

export interface Scrollbars {
  /** Vertical thumb (right edge), or null when there's no vertical overflow. */
  v: { y: number; h: number; trackH: number } | null
  /** Horizontal thumb (bottom edge), or null when there's no horizontal overflow. */
  h: { x: number; w: number; trackW: number; gutter: number } | null
  maxTop: number
  maxLeft: number
}

const MIN_THUMB = 24

export function computeScrollbars(vp: ScrollViewport): Scrollbars {
  const maxTop = Math.max(0, vp.contentH - vp.viewH)
  const textViewW = Math.max(0, vp.viewW - vp.textX)
  const totalW = vp.contentW + vp.charWidth * 2
  const maxLeft = Math.max(0, totalW - textViewW)
  const vShown = maxTop > 0
  const hShown = maxLeft > 0
  const trackH = vp.viewH - (hShown ? vp.sbSize : 0)
  const trackW = vp.viewW - vp.gutter - (vShown ? vp.sbSize : 0)

  let v: Scrollbars['v'] = null
  let h: Scrollbars['h'] = null
  if (vShown && vp.contentH > 0) {
    const thumbH = Math.max(MIN_THUMB, (trackH * vp.viewH) / vp.contentH)
    v = { y: (vp.scrollTop / maxTop) * (trackH - thumbH), h: thumbH, trackH }
  }
  if (hShown && totalW > 0) {
    const thumbW = Math.max(MIN_THUMB, (trackW * textViewW) / totalW)
    h = {
      x: vp.gutter + (vp.scrollLeft / maxLeft) * (trackW - thumbW),
      w: thumbW,
      trackW,
      gutter: vp.gutter
    }
  }
  return { v, h, maxTop, maxLeft }
}
