import { describe, expect, it } from 'vitest'
import { computeScrollbars, type ScrollViewport } from '../src/renderer/src/editor/scrollbars'

const base: ScrollViewport = {
  viewW: 400,
  viewH: 200,
  gutter: 40,
  textX: 50,
  sbSize: 10,
  charWidth: 8,
  scrollTop: 0,
  scrollLeft: 0,
  contentH: 100, // fits
  contentW: 100 // fits
}

describe('computeScrollbars', () => {
  it('shows no thumbs when content fits', () => {
    const s = computeScrollbars(base)
    expect(s.v).toBeNull()
    expect(s.h).toBeNull()
    expect(s.maxTop).toBe(0)
    expect(s.maxLeft).toBe(0)
  })

  it('shows a vertical thumb when content is taller than the viewport', () => {
    const s = computeScrollbars({ ...base, contentH: 1000 })
    expect(s.v).not.toBeNull()
    expect(s.maxTop).toBe(800)
    expect(s.v!.h).toBeGreaterThanOrEqual(24) // min thumb size
    expect(s.v!.h).toBeLessThan(base.viewH)
  })

  it('positions the vertical thumb proportionally to scrollTop', () => {
    const top = computeScrollbars({ ...base, contentH: 1000, scrollTop: 0 }).v!.y
    const mid = computeScrollbars({ ...base, contentH: 1000, scrollTop: 400 }).v!.y
    expect(mid).toBeGreaterThan(top)
  })

  it('shows a horizontal thumb when the widest line overflows', () => {
    const s = computeScrollbars({ ...base, contentW: 5000 })
    expect(s.h).not.toBeNull()
    expect(s.maxLeft).toBeGreaterThan(0)
    expect(s.h!.gutter).toBe(base.gutter)
  })
})
