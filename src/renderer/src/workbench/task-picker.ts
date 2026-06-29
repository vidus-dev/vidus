import { fuzzyScore } from '../services/commands'
import type { Task } from '../services/tasks'

export interface TaskPickerOptions {
  /** Run the chosen task. */
  onPick: (task: Task) => void
}

/**
 * Task picker: a fuzzy list of runnable tasks (npm scripts + custom). Single
 * responsibility: pick a task and hand it back. Reuses `fuzzyScore` and the
 * palette CSS (mirrors Quick Open).
 */
export class TaskPicker {
  private overlay: HTMLDivElement
  private input: HTMLInputElement
  private listEl: HTMLDivElement
  private tasks: Task[] = []
  private filtered: Task[] = []
  private selected = 0

  constructor(private opts: TaskPickerOptions) {
    this.overlay = document.createElement('div')
    this.overlay.className = 'palette-overlay'

    const box = document.createElement('div')
    box.className = 'palette'

    this.input = document.createElement('input')
    this.input.className = 'palette__input'
    this.input.type = 'text'
    this.input.placeholder = 'Run task…'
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

  /** Open the picker over the given tasks. */
  open(tasks: Task[]): void {
    this.tasks = tasks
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
      this.filtered = this.tasks.slice()
    } else {
      this.filtered = this.tasks
        .map((t) => ({ t, score: fuzzyScore(q, t.label) }))
        .filter((x) => x.score >= 0)
        .sort((a, b) => b.score - a.score)
        .map((x) => x.t)
    }
    this.selected = 0
    this.renderList()
  }

  private renderList(): void {
    this.listEl.replaceChildren()
    this.filtered.forEach((task, i) => {
      const row = document.createElement('div')
      row.className = 'palette__item' + (i === this.selected ? ' is-selected' : '')

      const name = document.createElement('span')
      name.textContent = task.label

      const badge = document.createElement('span')
      badge.className = 'muted'
      badge.style.marginLeft = '8px'
      badge.style.fontSize = '12px'
      badge.textContent = task.source === 'npm' ? 'npm' : 'task'

      const detail = document.createElement('span')
      detail.className = 'muted'
      detail.style.marginLeft = '8px'
      detail.style.fontSize = '12px'
      detail.style.overflow = 'hidden'
      detail.style.textOverflow = 'ellipsis'
      detail.style.whiteSpace = 'nowrap'
      detail.textContent = task.detail ?? task.command

      row.append(name, badge, detail)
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
      empty.textContent = this.tasks.length ? 'No matching tasks' : 'No tasks found'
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
    const task = this.filtered[this.selected]
    if (!task) return
    this.close()
    this.opts.onPick(task)
  }
}
