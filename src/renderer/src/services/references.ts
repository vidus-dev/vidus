/**
 * Store for the most recent "Find All References" result. Single responsibility:
 * hold the flat list of locations the language server returned (plus the symbol
 * label) and let the References panel read/observe them. A fresh search replaces
 * the previous result — there's only ever one active references view.
 */

export interface Reference {
  path: string
  line: number
  character: number
}

export interface FileReferences {
  path: string
  items: Reference[]
}

/**
 * Group a flat reference list by file, sorted by path then by position. Pure so
 * it can be unit-tested independently of the DOM/store.
 */
export function groupReferences(refs: Reference[]): FileReferences[] {
  const byPath = new Map<string, Reference[]>()
  for (const r of refs) {
    const list = byPath.get(r.path)
    if (list) list.push(r)
    else byPath.set(r.path, [r])
  }
  return [...byPath.entries()]
    .map(([path, items]) => ({
      path,
      items: items
        .slice()
        .sort((a, b) => a.line - b.line || a.character - b.character)
    }))
    .sort((a, b) => a.path.localeCompare(b.path))
}

export class ReferencesStore {
  private refs: Reference[] = []
  private sym = ''
  private listeners = new Set<() => void>()

  /** Replace the current result with a new search. */
  set(symbol: string, refs: Reference[]): void {
    this.sym = symbol
    this.refs = refs
    this.emit()
  }

  /** The symbol that was searched for (may be empty). */
  symbol(): string {
    return this.sym
  }

  /** Total number of references found. */
  total(): number {
    return this.refs.length
  }

  /** References grouped by file, sorted. */
  byFile(): FileReferences[] {
    return groupReferences(this.refs)
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private emit(): void {
    for (const cb of this.listeners) cb()
  }
}
