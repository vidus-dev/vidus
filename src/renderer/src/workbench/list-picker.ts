import { fuzzyScore } from '../services/commands'

/**
 * Configuration for a {@link ListPicker}. The picker depends only on these narrow
 * callbacks (DIP/ISP) — it knows nothing about files, tasks, or launch configs.
 */
export interface ListPickerOptions<T> {
  /** Placeholder text for the input. */
  placeholder: string
  /** The string each item is fuzzy-matched against. */
  match: (item: T) => string
  /** Primary label shown for an item. */
  primary: (item: T) => string
  /** Optional muted secondary text (path, detail, command…). */
  secondary?: (item: T) => string
  /** Shown when there are no items at all. */
  emptyNoItems?: string
  /** Shown when items exist but none match the query. */
  emptyNoMatch?: string
  /** Called with the chosen item. */
  onPick: (item: T) => void
}

const MAX_RESULTS = 200

/**
 * A generic fuzzy overlay picker: owns the overlay/input/list DOM, fuzzy
 * filtering, and keyboard/mouse navigation. Single responsibility — selecting one
 * item from a list. Quick Open, Run Task, and Start Configuration are all just
 * different `ListPickerOptions`. Reuses `fuzzyScore` and the palette CSS.
 */
export class ListPicker<T> {
  private overlay: HTMLDivElement
  private input: HTMLInputElement
  private listEl: HTMLDivElement
  private items: T[] = []
  private filtered: T[] = []
  private selected = 0
  private open = false

  constructor(private opts: ListPickerOptions<T>) {
    this.overlay = document.createElement('div')
    this.overlay.className = 'palette-overlay'

    const box = document.createElement('div')
    box.className = 'palette'

    this.input = document.createElement('input')
    this.input.className = 'palette__input'
    this.input.type = 'text'
    this.input.placeholder = opts.placeholder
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

  get visible(): boolean {
    return this.open
  }

  /** Open the picker over `items`. */
  show(items: T[]): void {
    this.items = items
    this.open = true
    this.overlay.classList.add('is-open')
    this.input.value = ''
    this.refresh()
    this.input.focus()
  }

  /** Open if closed, close if already open. */
  toggle(items: T[]): void {
    if (this.open) this.close()
    else this.show(items)
  }

  close(): void {
    this.open = false
    this.overlay.classList.remove('is-open')
  }

  private refresh(): void {
    const q = this.input.value.trim()
    if (!q) {
      this.filtered = this.items.slice(0, MAX_RESULTS)
    } else {
      this.filtered = this.items
        .map((item) => ({ item, score: fuzzyScore(q, this.opts.match(item)) }))
        .filter((x) => x.score >= 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_RESULTS)
        .map((x) => x.item)
    }
    this.selected = 0
    this.renderList()
  }

  private renderList(): void {
    this.listEl.replaceChildren()
    this.filtered.forEach((item, i) => {
      const row = document.createElement('div')
      row.className = 'palette__item' + (i === this.selected ? ' is-selected' : '')

      const name = document.createElement('span')
      name.textContent = this.opts.primary(item)
      row.append(name)

      const secondary = this.opts.secondary?.(item)
      if (secondary) {
        const detail = document.createElement('span')
        detail.className = 'palette__detail muted'
        detail.textContent = secondary
        row.append(detail)
      }

      row.addEventListener('mousemove', () => {
        if (this.selected !== i) {
          this.selected = i
          this.renderList()
        }
      })
      row.addEventListener('click', () => this.pickSelected())
      this.listEl.appendChild(row)
    })
    if (!this.filtered.length) {
      const empty = document.createElement('div')
      empty.className = 'palette__empty'
      empty.textContent = this.items.length
        ? (this.opts.emptyNoMatch ?? 'No matches')
        : (this.opts.emptyNoItems ?? 'Nothing to show')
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
        this.pickSelected()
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

  private pickSelected(): void {
    const item = this.filtered[this.selected]
    if (item === undefined) return
    this.close()
    this.opts.onPick(item)
  }
}
