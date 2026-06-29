// Pure font/text metrics, extracted from editor.ts (see docs/MODULARITY_AUDIT.md §2).

/** The CSS `font` shorthand the canvas context expects. */
export function fontString(fontSize: number, fontFamily: string): string {
  return `${fontSize}px ${fontFamily}`
}

/** Line height derived from font size (1.5× leading, rounded up). */
export function lineHeight(fontSize: number): number {
  return Math.ceil(fontSize * 1.5)
}

/**
 * Measure the width of a single character cell. Sets `ctx.font` as a side effect
 * (the caller relies on the canvas being in the right font afterwards). Falls back
 * to 8px if the platform reports a zero width.
 */
export function measureCharWidth(
  ctx: CanvasRenderingContext2D,
  fontSize: number,
  fontFamily: string
): number {
  ctx.font = fontString(fontSize, fontFamily)
  return ctx.measureText('0').width || 8
}
