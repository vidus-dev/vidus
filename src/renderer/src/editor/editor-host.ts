import type { ITextBuffer, Position } from '../core/text-buffer'
import type { Selection } from '../core/selection'

/**
 * The editing surface that buffer-mutating sub-systems (line operations, and in
 * future clipboard/movement) act through — the seam that lets them live outside
 * the `Editor` facade (DIP). It is deliberately the *editing core*: buffer +
 * cursors + the edit lifecycle. A future `Document` model will be the concrete
 * owner of this surface; for now the `Editor` adapts to it.
 */
export interface EditingHost {
  readonly buffer: ITextBuffer
  readonly tabSize: number
  readonly indentUnit: string
  /** The active language's line-comment token, if any. */
  lineComment(): string | undefined
  /** The live cursor list (mutating positions in place is allowed). */
  cursors(): Selection[]
  /** Replace the cursor list. */
  setCursors(cursors: Selection[]): void
  /** The primary (last) cursor. */
  primary(): Selection
  /** Begin an undo-tracked edit (also marks dirty / invalidates caches). */
  beginEdit(coalesceKey: string | null): void
  /** Finish an edit: re-render + emit status. */
  changed(): void
  /** Break undo coalescing (after a cursor/selection change). */
  breakCoalescing(): void
  lineLen(line: number): number
  wordSelection(pos: Position): Selection
  textBetween(a: Position, b: Position): string
  scrollCaretIntoView(): void
}
