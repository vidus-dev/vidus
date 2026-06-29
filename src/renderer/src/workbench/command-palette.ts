import { fuzzyScore, type Command, type CommandRegistry } from '../services/commands'

/**
 * The ⌘K command palette: a centered overlay with a fuzzy-filtered command list
 * and full keyboard navigation. Opened by ⌘K / Ctrl+Shift+P.
 */
export class CommandPalette {
  private overlay: HTMLDivElement
  private input: HTMLInputElement
  private listEl: HTMLDivElement
  private filtered: Command[] = []
  private selected = 0
  private visible = false

  constructor(private registry: CommandRegistry) {
    this.overlay = document.createElement('div')
    this.overlay.className = 'palette-overlay'

    const box = document.createElement('div')
    box.className = 'palette'

    this.input = document.createElement('input')
    this.input.className = 'palette__input'
    this.input.type = 'text'
    this.input.placeholder = 'Type a command…'
    this.input.addEventListener('input', () => this.refresh())
    this.input.addEventListener('keydown', (e) => this.onKeyDown(e))

    this.listEl = document.createElement('div')
    this.listEl.className = 'palette__list'

    box.append(this.input, this.listEl)
    this.overlay.appendChild(box)
    document.body.appendChild(this.overlay)

    // click outside closes
    this.overlay.addEventListener('mousedown', (e) => {
      if (e.target === this.overlay) this.close()
    })
  }

  toggle(): void {
    if (this.visible) this.close()
    else this.open()
  }

  open(): void {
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
    const query = this.input.value.trim()
    const scored = this.registry
      .all()
      .map((cmd) => ({ cmd, score: fuzzyScore(query, cmd.title) }))
      .filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score)
    this.filtered = scored.map((x) => x.cmd)
    this.selected = 0
    this.renderList()
  }

  private renderList(): void {
    this.listEl.replaceChildren()
    this.filtered.forEach((cmd, i) => {
      const row = document.createElement('div')
      row.className = 'palette__item' + (i === this.selected ? ' is-selected' : '')
      const title = document.createElement('span')
      title.textContent = cmd.title
      row.appendChild(title)
      if (cmd.key) {
        const kbd = document.createElement('span')
        kbd.className = 'palette__key'
        kbd.textContent = cmd.key
        row.appendChild(kbd)
      }
      row.addEventListener('mousemove', () => {
        if (this.selected !== i) {
          this.selected = i
          this.renderList()
        }
      })
      row.addEventListener('click', () => this.runSelected())
      this.listEl.appendChild(row)
    })
    if (this.filtered.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'palette__empty'
      empty.textContent = 'No matching commands'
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
    const cmd = this.filtered[this.selected]
    if (!cmd) return
    this.close()
    cmd.run()
  }
}
