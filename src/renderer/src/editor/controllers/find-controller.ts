import type { ITextBuffer, Position } from '../../core/text-buffer'
import { compileQuery, type Matcher } from '../find-matcher'

/** A single match span within one line. */
export interface FindMatch {
  line: number
  start: number
  end: number
}

/** A replacement edit: a span and the text to put there (per-match for regex groups). */
export interface ReplaceEdit {
  line: number
  start: number
  end: number
  text: string
}

/** The narrow seam the find/replace bar needs from the editor (DIP + ISP). */
export interface FindHost {
  readonly container: HTMLElement
  readonly buffer: ITextBuffer
  /** Primary caret position (for "nearest match" and seeding). */
  caret(): Position
  /** Single-line selection text to seed the query, or null. */
  selectionSeed(): string | null
  /** Select [start,end) and scroll it into view. */
  reveal(start: Position, end: Position): void
  /** Replace one span and place the caret after it (one undo step). */
  replaceOne(start: Position, end: Position, text: string): void
  /** Apply many replacement edits in one undo step (caller passes them in any order). */
  replaceMany(edits: ReplaceEdit[]): void
  requestRender(): void
  refocus(): void
}

const MAX_MATCHES = 10000

/**
 * Find / replace. Single responsibility: the search bar DOM, the match set, and
 * navigation/replacement over it. The editor renders the highlights by reading
 * `active`/`matches`/`index`; everything else the controller owns.
 */
export class FindController {
  private bar: HTMLDivElement | null = null
  private input!: HTMLInputElement
  private replaceInput!: HTMLInputElement
  private replaceRow!: HTMLDivElement
  private countEl!: HTMLSpanElement

  private open = false
  private query = ''
  private caseSensitive = false
  private regex = false
  private wholeWord = false
  private found: FindMatch[] = []
  private current = -1
  private matcher: Matcher | null = null
  private error: string | null = null

  constructor(private host: FindHost) {}

  // ── state the renderer reads ──
  get active(): boolean {
    return this.open
  }
  get matches(): FindMatch[] {
    return this.found
  }
  get index(): number {
    return this.current
  }

  show(replace: boolean): void {
    if (!this.bar) this.build()
    this.open = true
    this.bar!.style.display = 'flex'
    this.replaceRow.style.display = replace ? 'flex' : 'none'

    const seed = this.host.selectionSeed()
    if (seed) this.input.value = seed
    this.query = this.input.value
    this.recompute()
    this.current = this.found.length ? this.nearestIndex() : -1
    this.updateCount()
    if (this.current >= 0) this.revealCurrent()
    this.host.requestRender()
    this.input.focus()
    this.input.select()
  }

  close(): void {
    this.open = false
    if (this.bar) this.bar.style.display = 'none'
    this.host.requestRender()
    this.host.refocus()
  }

  /** Recompute matches against the current buffer (called after any edit while open). */
  recompute(): void {
    this.found = []
    this.error = null
    this.matcher = null
    if (this.query) {
      const result = compileQuery(this.query, {
        caseSensitive: this.caseSensitive,
        regex: this.regex,
        wholeWord: this.wholeWord
      })
      if ('error' in result) {
        this.error = result.error
      } else {
        this.matcher = result.matcher
        const lineCount = this.host.buffer.getLineCount()
        for (let line = 0; line < lineCount && this.found.length < MAX_MATCHES; line++) {
          for (const m of this.matcher.find(this.host.buffer.getLine(line))) {
            this.found.push({ line, start: m.start, end: m.end })
            if (this.found.length >= MAX_MATCHES) break
          }
        }
      }
    }
    if (this.current >= this.found.length) this.current = this.found.length - 1
  }

  /** The replacement text for a given match (resolves regex groups). */
  private replacementFor(m: FindMatch): string {
    const matched = this.host.buffer.getLine(m.line).slice(m.start, m.end)
    return this.matcher
      ? this.matcher.replace(matched, this.replaceInput.value)
      : this.replaceInput.value
  }

  private onQueryChanged(): void {
    this.query = this.input.value
    this.recompute()
    this.current = this.found.length ? this.nearestIndex() : -1
    this.updateCount()
    if (this.current >= 0) this.revealCurrent()
    this.host.requestRender()
  }

  private nearestIndex(): number {
    const p = this.host.caret()
    for (let i = 0; i < this.found.length; i++) {
      const m = this.found[i]
      if (m.line > p.line || (m.line === p.line && m.start >= p.column)) return i
    }
    return 0
  }

  private next(dir: number): void {
    if (!this.found.length) return
    const n = this.found.length
    this.current = (this.current + dir + n) % n
    this.revealCurrent()
    this.updateCount()
    this.host.requestRender()
  }

  private revealCurrent(): void {
    const m = this.found[this.current]
    if (!m) return
    this.host.reveal({ line: m.line, column: m.start }, { line: m.line, column: m.end })
  }

  private updateCount(): void {
    if (!this.countEl) return
    this.countEl.textContent = this.error
      ? '⚠ invalid'
      : this.found.length
        ? `${this.current + 1} of ${this.found.length}`
        : this.query
          ? 'No results'
          : ''
    this.countEl.title = this.error ?? ''
    this.countEl.classList.toggle('is-error', !!this.error)
  }

  private replaceCurrent(): void {
    if (this.current < 0 || !this.found.length) return
    const m = this.found[this.current]
    // replaceOne triggers an edit → the editor calls recompute() via changed()
    this.host.replaceOne(
      { line: m.line, column: m.start },
      { line: m.line, column: m.end },
      this.replacementFor(m)
    )
    if (this.found.length) {
      this.current = this.current % this.found.length
      this.revealCurrent()
      this.updateCount()
      this.host.requestRender()
    }
  }

  private replaceAll(): void {
    if (!this.query || !this.found.length) return
    // Resolve each match's replacement (group-aware) before applying.
    this.host.replaceMany(
      this.found.map((m) => ({
        line: m.line,
        start: m.start,
        end: m.end,
        text: this.replacementFor(m)
      }))
    )
    this.current = -1
    this.updateCount()
  }

  private build(): void {
    const bar = document.createElement('div')
    bar.className = 'editor__find'

    const findRow = document.createElement('div')
    findRow.className = 'editor__find-row'
    this.input = document.createElement('input')
    this.input.type = 'text'
    this.input.placeholder = 'Find'
    this.input.addEventListener('input', () => this.onQueryChanged())
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        this.next(e.shiftKey ? -1 : 1)
        e.preventDefault()
      } else if (e.key === 'Escape') {
        this.close()
        e.preventDefault()
      }
    })

    this.countEl = document.createElement('span')
    this.countEl.className = 'editor__find-count'

    const caseBtn = mkBtn('Aa', 'Match case', () => {
      this.caseSensitive = !this.caseSensitive
      caseBtn.classList.toggle('is-on', this.caseSensitive)
      this.onQueryChanged()
    })
    const wordBtn = mkBtn('⁠ab⁠', 'Whole word', () => {
      this.wholeWord = !this.wholeWord
      wordBtn.classList.toggle('is-on', this.wholeWord)
      this.onQueryChanged()
    })
    const regexBtn = mkBtn('.*', 'Use regular expression', () => {
      this.regex = !this.regex
      regexBtn.classList.toggle('is-on', this.regex)
      this.input.placeholder = this.regex ? 'Find (regex)' : 'Find'
      this.onQueryChanged()
    })
    const prevBtn = mkBtn('↑', 'Previous (Shift+Enter)', () => this.next(-1))
    const nextBtn = mkBtn('↓', 'Next (Enter)', () => this.next(1))
    const closeBtn = mkBtn('✕', 'Close (Esc)', () => this.close())

    findRow.append(this.input, this.countEl, caseBtn, wordBtn, regexBtn, prevBtn, nextBtn, closeBtn)

    this.replaceRow = document.createElement('div')
    this.replaceRow.className = 'editor__find-row'
    this.replaceInput = document.createElement('input')
    this.replaceInput.type = 'text'
    this.replaceInput.placeholder = 'Replace'
    this.replaceInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        this.replaceCurrent()
        e.preventDefault()
      } else if (e.key === 'Escape') {
        this.close()
        e.preventDefault()
      }
    })
    const replaceBtn = mkBtn('Replace', 'Replace', () => this.replaceCurrent())
    const replaceAllBtn = mkBtn('All', 'Replace all', () => this.replaceAll())
    this.replaceRow.append(this.replaceInput, replaceBtn, replaceAllBtn)

    bar.append(findRow, this.replaceRow)
    this.host.container.appendChild(bar)
    this.bar = bar
  }
}

function mkBtn(label: string, title: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'editor__find-btn'
  b.textContent = label
  b.title = title
  b.addEventListener('click', onClick)
  return b
}
