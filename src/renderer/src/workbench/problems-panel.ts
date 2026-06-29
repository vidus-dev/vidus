import type { DiagnosticsStore } from '../services/diagnostics'

export interface ProblemsOptions {
  store: DiagnosticsStore
  /** Open a file (by uri) at a position. */
  open: (uri: string, line: number, character: number) => void
  /** Display label for a uri (usually the file name). */
  label: (uri: string) => string
}

const SEVERITY = ['', '✕', '⚠', 'ℹ', '·'] // index by LSP severity (1..4)
const SEV_CLASS = ['', 'is-error', 'is-warning', 'is-info', 'is-hint']

/**
 * Problems panel: the workspace-wide list of LSP diagnostics, grouped by file,
 * click-to-navigate. Single responsibility: render the diagnostics store.
 */
export class ProblemsPanel {
  private el: HTMLElement
  private listEl!: HTMLElement
  private unsub: () => void

  constructor(
    container: HTMLElement,
    private opts: ProblemsOptions
  ) {
    container.classList.add('problems')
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
    this.listEl.className = 'problems__list'
    this.el.appendChild(this.listEl)
    this.renderList()
  }

  private renderList(): void {
    if (!this.listEl) return
    this.listEl.replaceChildren()
    const files = this.opts.store.all()
    if (!files.length) {
      const empty = document.createElement('div')
      empty.className = 'problems__empty muted'
      empty.textContent = 'No problems detected.'
      this.listEl.appendChild(empty)
      return
    }

    for (const file of files) {
      const head = document.createElement('div')
      head.className = 'problems__file'
      head.textContent = `${this.opts.label(file.uri)} (${file.items.length})`
      this.listEl.appendChild(head)

      for (const d of file.items) {
        const sev = d.severity ?? 1
        const row = document.createElement('div')
        row.className = `problems__item ${SEV_CLASS[sev] ?? ''}`

        const icon = document.createElement('span')
        icon.className = 'problems__icon'
        icon.textContent = SEVERITY[sev] ?? '·'

        const msg = document.createElement('span')
        msg.className = 'problems__msg'
        msg.textContent = d.message

        const loc = document.createElement('span')
        loc.className = 'problems__loc muted'
        loc.textContent = `${d.range.start.line + 1}:${d.range.start.character + 1}`

        row.append(icon, msg, loc)
        row.addEventListener('click', () =>
          this.opts.open(file.uri, d.range.start.line, d.range.start.character)
        )
        this.listEl.appendChild(row)
      }
    }
  }
}
