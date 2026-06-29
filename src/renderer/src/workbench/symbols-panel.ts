import { extractSymbols, type CodeSymbol } from '../lang/tree-sitter'

export interface SymbolsOptions {
  /** Current active editor's text + tree-sitter grammar (or null if none/unsupported). */
  getActive: () => { text: string; grammar: string | null } | null
  /** Subscribe to active-editor changes/edits; returns an unsubscribe. */
  subscribe: (cb: () => void) => () => void
  /** Reveal a position in the active editor. */
  reveal: (line: number, column: number) => void
}

const KIND_ICON: Record<string, string> = {
  function: 'ƒ',
  method: 'ƒ',
  class: 'C',
  variable: 'v'
}

/**
 * Symbols outline: a tree-sitter-derived list of the active file's
 * functions/classes/methods, click-to-navigate. Zero external deps (uses the
 * bundled grammars), so it works offline without a language server.
 */
export class SymbolsPanel {
  private el: HTMLElement
  private listEl!: HTMLElement
  private unsub: () => void
  private timer: number | undefined
  private version = 0

  constructor(
    container: HTMLElement,
    private opts: SymbolsOptions
  ) {
    container.classList.add('symbols')
    this.el = container
    this.render()
    this.unsub = this.opts.subscribe(() => this.scheduleRefresh())
    this.refresh()
  }

  dispose(): void {
    this.unsub()
    if (this.timer !== undefined) window.clearTimeout(this.timer)
  }

  private render(): void {
    this.el.replaceChildren()
    this.listEl = document.createElement('div')
    this.listEl.className = 'symbols__list'
    this.el.appendChild(this.listEl)
  }

  private scheduleRefresh(): void {
    if (this.timer !== undefined) window.clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.refresh(), 250)
  }

  private refresh(): void {
    const active = this.opts.getActive()
    const version = ++this.version
    if (!active || !active.grammar) {
      this.show([])
      return
    }
    void extractSymbols(active.text, active.grammar).then((symbols) => {
      if (version !== this.version) return // a newer refresh superseded this one
      this.show(symbols ?? [])
    })
  }

  private show(symbols: CodeSymbol[]): void {
    this.listEl.replaceChildren()
    if (!symbols.length) {
      const empty = document.createElement('div')
      empty.className = 'symbols__empty muted'
      empty.textContent = 'No symbols.'
      this.listEl.appendChild(empty)
      return
    }
    for (const s of symbols) {
      const row = document.createElement('div')
      row.className = 'symbols__item'
      const icon = document.createElement('span')
      icon.className = `symbols__icon kind--${s.kind}`
      icon.textContent = KIND_ICON[s.kind] ?? '·'
      const name = document.createElement('span')
      name.className = 'symbols__name'
      name.textContent = s.name
      row.append(icon, name)
      row.addEventListener('click', () => this.opts.reveal(s.line, s.column))
      this.listEl.appendChild(row)
    }
  }
}
