import type { ReferencesStore } from '../services/references'

export interface ReferencesOptions {
  store: ReferencesStore
  /** Open a file (by path) at a position. */
  open: (path: string, line: number, character: number) => void
  /** Display label for a path (usually the file name). */
  label: (path: string) => string
}

/**
 * References panel: the result of a "Find All References" search, grouped by
 * file, click-to-navigate. Single responsibility: render the references store.
 * Mirrors the Problems panel.
 */
export class ReferencesPanel {
  private el: HTMLElement
  private listEl!: HTMLElement
  private unsub: () => void

  constructor(
    container: HTMLElement,
    private opts: ReferencesOptions
  ) {
    container.classList.add('references')
    this.el = container
    this.render()
    this.unsub = this.opts.store.onChange(() => this.renderList())
  }

  dispose(): void {
    this.unsub()
  }

  private render(): void {
    this.el.replaceChildren()
    this.listEl = document.createElement('div')
    this.listEl.className = 'references__list'
    this.el.appendChild(this.listEl)
    this.renderList()
  }

  private renderList(): void {
    if (!this.listEl) return
    this.listEl.replaceChildren()
    const files = this.opts.store.byFile()
    const total = this.opts.store.total()

    if (!total) {
      const empty = document.createElement('div')
      empty.className = 'references__empty muted'
      empty.textContent = 'No references to show. Place the caret on a symbol and press Shift+F12.'
      this.listEl.appendChild(empty)
      return
    }

    const summary = document.createElement('div')
    summary.className = 'references__summary muted'
    const sym = this.opts.store.symbol()
    summary.textContent = `${total} reference${total === 1 ? '' : 's'}${sym ? ` to “${sym}”` : ''} in ${files.length} file${files.length === 1 ? '' : 's'}`
    this.listEl.appendChild(summary)

    for (const file of files) {
      const head = document.createElement('div')
      head.className = 'references__file'
      head.textContent = `${this.opts.label(file.path)} (${file.items.length})`
      this.listEl.appendChild(head)

      for (const r of file.items) {
        const row = document.createElement('div')
        row.className = 'references__item'

        const loc = document.createElement('span')
        loc.className = 'references__loc muted'
        loc.textContent = `${r.line + 1}:${r.character + 1}`

        row.append(loc)
        row.addEventListener('click', () => this.opts.open(file.path, r.line, r.character))
        this.listEl.appendChild(row)
      }
    }
  }
}
