import { describe, expect, it } from 'vitest'
import {
  clampScroll,
  scrollCaretIntoView,
  type CaretReveal,
  type ScrollMetrics
} from '../src/renderer/src/editor/viewport'
import { fontString, lineHeight, measureCharWidth } from '../src/renderer/src/editor/font-metrics'

const metrics = (over: Partial<ScrollMetrics> = {}): ScrollMetrics => ({
  scrollTop: 0,
  scrollLeft: 0,
  lineCount: 100,
  lineHeight: 20,
  viewH: 200,
  contentWidth: 1000,
  charWidth: 10,
  textViewW: 400,
  ...over
})

describe('clampScroll', () => {
  it('clamps negative offsets to zero', () => {
    expect(clampScroll(metrics({ scrollTop: -50, scrollLeft: -10 }))).toEqual({
      scrollTop: 0,
      scrollLeft: 0
    })
  })
  it('clamps top to content height minus viewport', () => {
    // 100 lines × 20 − 200 = 1800
    expect(clampScroll(metrics({ scrollTop: 9999 })).scrollTop).toBe(1800)
  })
  it('clamps left to content width (+2 char pad) minus text view', () => {
    // 1000 + 20 − 400 = 620
    expect(clampScroll(metrics({ scrollLeft: 9999 })).scrollLeft).toBe(620)
  })
  it('leaves in-range offsets untouched', () => {
    expect(clampScroll(metrics({ scrollTop: 100, scrollLeft: 50 }))).toEqual({
      scrollTop: 100,
      scrollLeft: 50
    })
  })
})

describe('scrollCaretIntoView', () => {
  const reveal = (over: Partial<CaretReveal>): CaretReveal => ({
    ...metrics(),
    caretLine: 0,
    caretX: 0,
    ...over
  })

  it('scrolls up when the caret is above the viewport', () => {
    expect(scrollCaretIntoView(reveal({ scrollTop: 400, caretLine: 5 })).scrollTop).toBe(100)
  })
  it('scrolls down when the caret is below the viewport', () => {
    // caret line 20 → bottom = 420; 420 − viewH 200 = 220
    expect(scrollCaretIntoView(reveal({ scrollTop: 0, caretLine: 20 })).scrollTop).toBe(220)
  })
  it('scrolls left when the caret is left of the viewport', () => {
    expect(scrollCaretIntoView(reveal({ scrollLeft: 300, caretX: 100 })).scrollLeft).toBe(100)
  })
  it('scrolls right when the caret is right of the viewport', () => {
    // caretX 500 + charWidth 10 = 510; 510 − textViewW 400 = 110
    expect(scrollCaretIntoView(reveal({ scrollLeft: 0, caretX: 500 })).scrollLeft).toBe(110)
  })
  it('does not move when the caret is already visible', () => {
    expect(scrollCaretIntoView(reveal({ scrollTop: 0, caretLine: 3, caretX: 50 }))).toEqual({
      scrollTop: 0,
      scrollLeft: 0
    })
  })
})

describe('font-metrics', () => {
  it('fontString builds the CSS shorthand', () => {
    expect(fontString(14, 'monospace')).toBe('14px monospace')
  })
  it('lineHeight is 1.5× rounded up', () => {
    expect(lineHeight(14)).toBe(21)
    expect(lineHeight(13)).toBe(20)
  })
  it('measureCharWidth sets ctx.font and returns the measured width', () => {
    let font = ''
    const ctx = {
      set font(v: string) {
        font = v
      },
      measureText: () => ({ width: 7.5 })
    } as unknown as CanvasRenderingContext2D
    expect(measureCharWidth(ctx, 12, 'Courier')).toBe(7.5)
    expect(font).toBe('12px Courier')
  })
  it('measureCharWidth falls back to 8 on zero width', () => {
    const ctx = {
      set font(_v: string) {},
      measureText: () => ({ width: 0 })
    } as unknown as CanvasRenderingContext2D
    expect(measureCharWidth(ctx, 12, 'Courier')).toBe(8)
  })
})
