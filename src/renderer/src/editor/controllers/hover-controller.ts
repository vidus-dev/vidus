import type { Position } from '../../core/text-buffer'

/** The narrow seam the hover popup needs from the editor (DIP + ISP). */
export interface HoverHost {
  /** Element the popup is positioned within. */
  readonly container: HTMLElement
  /** Map a client point to a buffer position. */
  positionAt(clientX: number, clientY: number): Position
  /** A diagnostic message at `pos`, or null. Diagnostics win over LSP hover. */
  diagnosticAt(pos: Position): string | null
  /** Request LSP hover text, or null if no provider is wired. */
  lspHoverAt(pos: Position): Promise<string | null> | null
}

const HOVER_DELAY = 350
const MAX_HOVER_LEN = 1000

/**
 * The hover popup. Single responsibility: the debounce timer, the popup DOM, and
 * deciding what text to show (diagnostic, else LSP). The editor only forwards
 * mouse-move/leave and provides data through `HoverHost`.
 */
export class HoverController {
  private el: HTMLDivElement | null = null
  private timer: number | undefined

  constructor(private readonly host: HoverHost) {}

  /** Debounced: schedule a hover for the current pointer position. */
  onMove(e: MouseEvent): void {
    if (this.timer !== undefined) window.clearTimeout(this.timer)
    this.hide()
    const { clientX, clientY } = e
    this.timer = window.setTimeout(() => this.fire(clientX, clientY), HOVER_DELAY)
  }

  hide(): void {
    if (this.el) this.el.style.display = 'none'
  }

  dispose(): void {
    if (this.timer !== undefined) window.clearTimeout(this.timer)
    this.el?.remove()
  }

  private fire(clientX: number, clientY: number): void {
    const pos = this.host.positionAt(clientX, clientY)

    // a diagnostic under the pointer wins
    const diag = this.host.diagnosticAt(pos)
    if (diag) {
      this.show(diag, clientX, clientY)
      return
    }

    void this.host.lspHoverAt(pos)?.then((text) => {
      if (text) this.show(text, clientX, clientY)
    })
  }

  private show(text: string, clientX: number, clientY: number): void {
    if (!this.el) {
      this.el = document.createElement('div')
      this.el.className = 'editor__hover'
      this.host.container.appendChild(this.el)
    }
    this.el.textContent = text.slice(0, MAX_HOVER_LEN)
    const rect = this.host.container.getBoundingClientRect()
    this.el.style.left = `${clientX - rect.left}px`
    this.el.style.top = `${clientY - rect.top + 18}px`
    this.el.style.display = 'block'
  }
}
