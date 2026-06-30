import type { Position } from '../../core/text-buffer'

export interface SignatureInfo {
  label: string
  parameters: { label: string }[]
}

export interface SignatureHelp {
  signatures: SignatureInfo[]
  activeSignature: number
  activeParameter: number
}

/** Pixel placement for the tooltip, supplied by the editor. */
export interface SignatureAnchor {
  left: number
  lineTop: number
  lineHeight: number
}

/** The narrow seam the signature tooltip needs from the editor (DIP + ISP). */
export interface SignatureHost {
  readonly container: HTMLElement
  /** Primary caret if it's a collapsed caret, else null. */
  caret(): Position | null
  /** Pixel anchor for the tooltip at (line, column). */
  anchor(line: number, column: number): SignatureAnchor
  /** Request LSP signature help, or null if no provider is wired. */
  lspSignature?: (line: number, character: number) => Promise<SignatureHelp | null>
}

/**
 * Split a signature label around the active parameter so it can be highlighted.
 * Pure (no DOM) for testability: returns the text before the parameter, the
 * parameter substring, and the text after. If the parameter isn't found, the
 * whole label is returned as `before` with empty match/after.
 */
export function splitLabel(label: string, param: string): [string, string, string] {
  if (!param) return [label, '', '']
  const i = label.indexOf(param)
  if (i < 0) return [label, '', '']
  return [label.slice(0, i), param, label.slice(i + param.length)]
}

/**
 * The signature-help tooltip. Single responsibility: owning the tooltip DOM and
 * deciding which signature/parameter to render. The editor triggers it on typing
 * `(`/`,` and provides data through `SignatureHost`.
 */
export class SignatureController {
  private el: HTMLDivElement | null = null
  private open = false

  constructor(private readonly host: SignatureHost) {}

  get active(): boolean {
    return this.open
  }

  /** Fetch signature help at the caret and show it (or hide if none). */
  trigger(): void {
    const c = this.host.caret()
    const lsp = this.host.lspSignature
    if (!c || !lsp) {
      this.hide()
      return
    }
    void lsp(c.line, c.column).then((help) => {
      const c2 = this.host.caret()
      if (!help || !help.signatures.length || !c2) {
        this.hide()
        return
      }
      this.show(help, c2)
    })
  }

  hide(): void {
    this.open = false
    if (this.el) this.el.style.display = 'none'
  }

  dispose(): void {
    this.el?.remove()
  }

  private show(help: SignatureHelp, c: Position): void {
    const sig = help.signatures[Math.min(help.activeSignature, help.signatures.length - 1)]
    if (!sig) {
      this.hide()
      return
    }
    const el = this.el ?? this.build()
    el.replaceChildren()

    const param = sig.parameters[help.activeParameter]
    const [before, match, after] = splitLabel(sig.label, param?.label ?? '')
    el.appendChild(document.createTextNode(before))
    if (match) {
      const strong = document.createElement('strong')
      strong.textContent = match
      el.appendChild(strong)
    }
    el.appendChild(document.createTextNode(after))

    this.open = true
    el.style.display = 'block'
    // Prefer above the caret line; fall back to below if there's no room.
    const a = this.host.anchor(c.line, c.column)
    el.style.left = `${Math.max(0, a.left)}px`
    const h = el.offsetHeight || 22
    const above = a.lineTop - h - 4
    el.style.top = `${above >= 0 ? above : a.lineTop + a.lineHeight}px`
  }

  private build(): HTMLDivElement {
    const el = document.createElement('div')
    el.className = 'editor__signature'
    this.host.container.appendChild(el)
    this.el = el
    return el
  }
}
