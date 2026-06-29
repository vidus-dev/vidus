import { fuzzyScore } from '../services/commands'
import type { LaunchConfig } from '../services/launch'

export interface LaunchPickerOptions {
  /** Start the chosen launch configuration. */
  onPick: (config: LaunchConfig) => void
}

/**
 * Launch-configuration picker: a fuzzy list of debug/run targets. Single
 * responsibility: pick a config and hand it back. Reuses `fuzzyScore` and the
 * palette CSS (mirrors the task picker).
 */
export class LaunchPicker {
  private overlay: HTMLDivElement
  private input: HTMLInputElement
  private listEl: HTMLDivElement
  private configs: LaunchConfig[] = []
  private filtered: LaunchConfig[] = []
  private selected = 0

  constructor(private opts: LaunchPickerOptions) {
    this.overlay = document.createElement('div')
    this.overlay.className = 'palette-overlay'

    const box = document.createElement('div')
    box.className = 'palette'

    this.input = document.createElement('input')
    this.input.className = 'palette__input'
    this.input.type = 'text'
    this.input.placeholder = 'Start configuration…'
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

  /** Open the picker over the given configurations. */
  open(configs: LaunchConfig[]): void {
    this.configs = configs
    this.overlay.classList.add('is-open')
    this.input.value = ''
    this.refresh()
    this.input.focus()
  }

  close(): void {
    this.overlay.classList.remove('is-open')
  }

  private refresh(): void {
    const q = this.input.value.trim()
    if (!q) {
      this.filtered = this.configs.slice()
    } else {
      this.filtered = this.configs
        .map((c) => ({ c, score: fuzzyScore(q, c.name) }))
        .filter((x) => x.score >= 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.c)
    }
    this.selected = 0
    this.renderList()
  }

  private renderList(): void {
    this.listEl.replaceChildren()
    this.filtered.forEach((config, i) => {
      const row = document.createElement('div')
      row.className = 'palette__item' + (i === this.selected ? ' is-selected' : '')

      const name = document.createElement('span')
      name.textContent = config.name

      const detail = document.createElement('span')
      detail.className = 'muted'
      detail.style.marginLeft = '8px'
      detail.style.fontSize = '12px'
      detail.style.overflow = 'hidden'
      detail.style.textOverflow = 'ellipsis'
      detail.style.whiteSpace = 'nowrap'
      detail.textContent = [config.program, ...(config.args ?? [])].join(' ')

      row.append(name, detail)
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
      empty.textContent = this.configs.length ? 'No matching configurations' : 'No configurations'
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
    const config = this.filtered[this.selected]
    if (!config) return
    this.close()
    this.opts.onPick(config)
  }
}
