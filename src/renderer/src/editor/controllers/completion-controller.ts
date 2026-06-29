import { getCompletions, type CompletionItem } from '../../lang/completion'
import { isWordChar } from '../../core/selection'
import type { ITextBuffer, Position } from '../../core/text-buffer'
import type { LanguageDef } from '../../lang/tokenizer'

/** Pixel placement for the popup, supplied by the editor. */
export interface CompletionAnchor {
  left: number
  lineTop: number
  lineHeight: number
  viewH: number
}

/** The narrow seam the completion popup needs from the editor (DIP + ISP). */
export interface CompletionHost {
  readonly container: HTMLElement
  readonly buffer: ITextBuffer
  readonly lang: LanguageDef
  /** Primary caret if it's a collapsed caret, else null (no completions for ranges). */
  caret(): Position | null
  /** Pixel anchor for the popup at `startColumn` on `line`. */
  anchor(line: number, startColumn: number): CompletionAnchor
  /** Replace [start,end) with `text`, placing the caret after it (one undo step). */
  replaceRange(start: Position, end: Position, text: string): void
  lspComplete?: (line: number, character: number) => Promise<CompletionItem[]>
}

/**
 * The completion popup. Single responsibility: owning the suggestion list DOM and
 * its lifecycle. It knows nothing about the canvas, rendering, or input handling —
 * it talks to the editor only through `CompletionHost`.
 */
export class CompletionController {
  private el: HTMLDivElement | null = null
  private items: CompletionItem[] = []
  private index = 0
  private prefix = ''
  private open = false

  constructor(private host: CompletionHost) {}

  get active(): boolean {
    return this.open
  }

  /** Recompute and show suggestions for the word at the caret (or hide). */
  maybeShow(force = false): void {
    const prefix = this.currentPrefix()
    if (!prefix && !force) {
      this.close()
      return
    }
    const local = getCompletions(this.host.buffer, prefix, this.host.lang)
    if (local.length) {
      this.items = local
      this.prefix = prefix
      this.index = 0
      this.open = true
      this.render()
    } else if (!this.host.lspComplete) {
      this.close()
      return
    }

    // Enrich with LSP semantic completions when available (async).
    if (this.host.lspComplete) {
      const c = this.host.caret()
      if (!c) return
      void this.host.lspComplete(c.line, c.column).then((lspItems) => {
        if (!this.open || this.currentPrefix() !== prefix) return // user moved on
        const filtered = lspItems.filter((it) =>
          it.label.toLowerCase().startsWith(prefix.toLowerCase())
        )
        const merged = mergeCompletions(filtered, local)
        if (!merged.length) {
          this.close()
          return
        }
        this.items = merged
        this.prefix = prefix
        this.open = true
        if (this.index >= merged.length) this.index = 0
        this.render()
      })
    }
  }

  move(dir: number): void {
    const n = this.items.length
    if (!n) return
    this.index = (this.index + dir + n) % n
    this.render()
    this.el?.children[this.index]?.scrollIntoView({ block: 'nearest' })
  }

  accept(): void {
    const item = this.items[this.index]
    const c = this.host.caret()
    if (!item || !c) {
      this.close()
      return
    }
    const start: Position = { line: c.line, column: c.column - this.prefix.length }
    this.host.replaceRange(start, c, item.insertText ?? item.label)
    this.close()
  }

  close(): void {
    this.open = false
    if (this.el) this.el.style.display = 'none'
  }

  private currentPrefix(): string {
    const c = this.host.caret()
    if (!c) return ''
    const text = this.host.buffer.getLine(c.line)
    let s = c.column
    while (s > 0 && isWordChar(text[s - 1])) s--
    return text.slice(s, c.column)
  }

  private render(): void {
    const el = this.el ?? this.build()
    el.replaceChildren()
    this.items.forEach((item, i) => {
      const row = document.createElement('div')
      row.className = 'editor__completion' + (i === this.index ? ' is-selected' : '')
      const kind = document.createElement('span')
      kind.className = `editor__completion-kind kind--${item.kind}`
      kind.textContent = item.kind[0].toUpperCase()
      const label = document.createElement('span')
      label.textContent = item.label
      row.append(kind, label)
      row.addEventListener('mousedown', (e) => {
        e.preventDefault()
        this.index = i
        this.accept()
      })
      el.appendChild(row)
    })

    const c = this.host.caret()
    if (!c) return
    const startCol = c.column - this.prefix.length
    const a = this.host.anchor(c.line, startCol)
    const belowY = a.lineTop + a.lineHeight
    const estHeight = Math.min(this.items.length * 25 + 8, 220)
    const top =
      belowY + estHeight > a.viewH && a.lineTop - estHeight > 0 ? a.lineTop - estHeight : belowY
    el.style.left = `${a.left}px`
    el.style.top = `${top}px`
    el.style.display = 'block'
  }

  private build(): HTMLDivElement {
    const el = document.createElement('div')
    el.className = 'editor__completions'
    this.host.container.appendChild(el)
    this.el = el
    return el
  }
}

function mergeCompletions(lsp: CompletionItem[], local: CompletionItem[]): CompletionItem[] {
  const seen = new Set<string>()
  const out: CompletionItem[] = []
  for (const it of [...lsp, ...local]) {
    if (seen.has(it.label)) continue
    seen.add(it.label)
    out.push(it)
  }
  return out.slice(0, 60)
}
