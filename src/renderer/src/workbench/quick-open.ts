import { fuzzyScore } from '../services/commands'
import { baseName, dirName } from '../services/file-service'

export interface QuickOpenOptions {
  /** Workspace-relative file paths to choose from. */
  listFiles: () => Promise<string[]>
  /** Open the chosen workspace-relative path. */
  openFile: (rel: string) => void
}

const MAX_RESULTS = 200

/**
 * Quick Open (Ctrl+P): a fuzzy file picker. Single responsibility: pick a file
 * from the workspace index and open it. Reuses `fuzzyScore` and the palette CSS.
 */
export class QuickOpen {
  private overlay: HTMLDivElement
  private input: HTMLInputElement
  private listEl: HTMLDivElement
  private files: string[] = []
  private filtered: string[] = []
  private selected = 0
  private visible = false

  constructor(private opts: QuickOpenOptions) {
    this.overlay = document.createElement('div')
    this.overlay.className = 'palette-overlay'

    const box = document.createElement('div')
    box.className = 'palette'

    this.input = document.createElement('input')
    this.input.className = 'palette__input'
    this.input.type = 'text'
    this.input.placeholder = 'Go to file…'
    this.input.addEventListener('input', () => this.refresh())
    this.input.addEventListener('keydown', (e) => this.onKeyDown(e))

    this.listEl = document.createElement('div')
    this.listEl.className = 'palette__list'

    box.append(this.input, this.listEl)
    this.overlay.appendChild(box)
    document.body.appendChild(this.overlay)
    this.overlay.addEventListener('mousedown', (e) => {
      if (e.target === this.overlay) this.close()
    })
  }

  async toggle(): Promise<void> {
    if (this.visible) this.close()
    else await this.open()
  }

  async open(): Promise<void> {
    try {
      this.files = await this.opts.listFiles()
    } catch {
      this.files = []
    }
    this.visible = true
    this.overlay.classList.add('is-open')
    this.input.value = ''
    this.refresh()
    this.input.focus()
  }

  close(): void {
    this.visible = false
    this.overlay.classList.remove('is-open')
  }

  private refresh(): void {
    const q = this.input.value.trim()
    if (!q) {
      this.filtered = this.files.slice(0, MAX_RESULTS)
    } else {
      this.filtered = this.files
        .map((f) => ({ f, score: fuzzyScore(q, f) }))
        .filter((x) => x.score >= 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_RESULTS)
        .map((x) => x.f)
    }
    this.selected = 0
    this.renderList()
  }

  private renderList(): void {
    this.listEl.replaceChildren()
    this.filtered.forEach((rel, i) => {
      const row = document.createElement('div')
      row.className = 'palette__item' + (i === this.selected ? ' is-selected' : '')

      const name = document.createElement('span')
      name.textContent = baseName(rel)
      const dir = document.createElement('span')
      dir.className = 'muted'
      dir.style.marginLeft = '8px'
      dir.style.fontSize = '12px'
      dir.textContent = dirName(rel)

      row.append(name, dir)
      row.addEventListener('mousemove', () => {
        if (this.selected !== i) {
          this.selected = i
          this.renderList()
        }
      })
      row.addEventListener('click', () => this.runSelected())
      this.listEl.appendChild(row)
    })
    if (!this.filtered.length) {
      const empty = document.createElement('div')
      empty.className = 'palette__empty'
      empty.textContent = this.files.length ? 'No matching files' : 'No folder open'
      this.listEl.appendChild(empty)
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    switch (e.key) {
      case 'ArrowDown':
        this.move(1)
        e.preventDefault()
        break
      case 'ArrowUp':
        this.move(-1)
        e.preventDefault()
        break
      case 'Enter':
        this.runSelected()
        e.preventDefault()
        break
      case 'Escape':
        this.close()
        e.preventDefault()
        break
    }
  }

  private move(dir: number): void {
    if (!this.filtered.length) return
    this.selected = (this.selected + dir + this.filtered.length) % this.filtered.length
    this.renderList()
    this.listEl.children[this.selected]?.scrollIntoView({ block: 'nearest' })
  }

  private runSelected(): void {
    const rel = this.filtered[this.selected]
    if (!rel) return
    this.close()
    this.opts.openFile(rel)
  }
}
