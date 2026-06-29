import { cloneSelection, type Selection } from '../core/selection'

/** A point-in-time document state for undo/redo. */
export interface EditorSnapshot {
  text: string
  selections: Selection[]
}

const MAX_HISTORY = 300

/**
 * Undo/redo history with typing coalescing. Single responsibility: remembering
 * past document states. It owns no buffer and does no rendering — the editor
 * hands it snapshots and applies what it returns.
 */
export class UndoHistory {
  private undoStack: EditorSnapshot[] = []
  private redoStack: EditorSnapshot[] = []
  private lastCoalesceKey: string | null = null

  /**
   * Record `snapshot` (the pre-edit state) before applying an edit. Consecutive
   * edits with the same non-null `coalesceKey` collapse into one undo step.
   */
  record(snapshot: EditorSnapshot, coalesceKey: string | null): void {
    if (coalesceKey === null || coalesceKey !== this.lastCoalesceKey) {
      this.undoStack.push(snapshot)
      if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift()
    }
    this.redoStack.length = 0
    this.lastCoalesceKey = coalesceKey
  }

  /** Returns the state to restore, or null if nothing to undo. `current` is pushed onto redo. */
  undo(current: EditorSnapshot): EditorSnapshot | null {
    const prev = this.undoStack.pop()
    if (!prev) return null
    this.redoStack.push(current)
    this.lastCoalesceKey = null
    return clone(prev)
  }

  /** Returns the state to restore, or null if nothing to redo. `current` is pushed onto undo. */
  redo(current: EditorSnapshot): EditorSnapshot | null {
    const next = this.redoStack.pop()
    if (!next) return null
    this.undoStack.push(current)
    this.lastCoalesceKey = null
    return clone(next)
  }

  /** Break the coalescing run (after cursor moves, selection changes, etc.). */
  breakCoalescing(): void {
    this.lastCoalesceKey = null
  }

  /** Drop all history (e.g. when loading a new document). */
  clear(): void {
    this.undoStack = []
    this.redoStack = []
    this.lastCoalesceKey = null
  }
}

function clone(s: EditorSnapshot): EditorSnapshot {
  return { text: s.text, selections: s.selections.map(cloneSelection) }
}
