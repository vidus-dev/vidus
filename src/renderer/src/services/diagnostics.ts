/**
 * Central store of LSP diagnostics across all open files. Single responsibility:
 * collect `lsp:diagnostics` broadcasts and let the Problems panel + status bar
 * read/observe them. (Editors still apply their own squiggles per-uri; this is the
 * workspace-wide view.)
 */

export interface Diagnostic {
  range: { start: { line: number; character: number }; end: { line: number; character: number } }
  severity?: number // 1=error, 2=warning, 3=info, 4=hint
  message: string
}

export interface FileDiagnostics {
  uri: string
  items: Diagnostic[]
}

export class DiagnosticsStore {
  private byUri = new Map<string, Diagnostic[]>()
  private listeners = new Set<() => void>()

  constructor() {
    window.vidus?.lsp.onDiagnostics((p) => {
      const items = (p.diagnostics as Diagnostic[]) ?? []
      if (items.length) this.byUri.set(p.uri, items)
      else this.byUri.delete(p.uri)
      this.emit()
    })
  }

  /** All files with diagnostics, sorted by uri. */
  all(): FileDiagnostics[] {
    return [...this.byUri.entries()]
      .map(([uri, items]) => ({ uri, items }))
      .sort((a, b) => a.uri.localeCompare(b.uri))
  }

  /** Total error / warning counts across the workspace. */
  counts(): { errors: number; warnings: number } {
    let errors = 0
    let warnings = 0
    for (const items of this.byUri.values()) {
      for (const d of items) {
        if (d.severity === 2) warnings++
        else if (d.severity === 1 || d.severity === undefined) errors++
      }
    }
    return { errors, warnings }
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private emit(): void {
    for (const cb of this.listeners) cb()
  }
}
