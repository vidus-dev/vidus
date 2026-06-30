import { LineArrayBuffer, type ITextBuffer, type Position } from '../core/text-buffer'
import {
  caret,
  clonePos,
  cloneSelection,
  isCollapsed,
  posCompare,
  selEnd,
  selStart,
  type Selection
} from '../core/selection'
import { LineState, tokenizeLine, type LanguageDef, type Token } from '../lang/tokenizer'
import { getLanguageDef } from '../lang/languages'
import type { CompletionItem } from '../lang/completion'
import { applyLspEdits, type LspTextEdit } from '../lang/lsp-edits'
import { highlight as treeHighlight, isGrammarSupported } from '../lang/tree-sitter'
import { CompletionController } from './controllers/completion-controller'
import { FindController } from './controllers/find-controller'
import { HoverController } from './controllers/hover-controller'
import { SignatureController, type SignatureHelp } from './controllers/signature-controller'
import {
  lineSelection as buildLineSelection,
  positionFromPoint,
  wordSelection as buildWordSelection
} from './selection-geometry'
import { newlineIndent } from './indent'
import { computeMove as computeMotion, moveWordLeft } from './cursor-motion'
import {
  BRACKET_OPEN,
  BRACKET_CLOSE,
  computeBracketDepths,
  computeLineStates,
  matchBracket
} from './highlighter'
import {
  fontString as buildFontString,
  lineHeight as computeLineHeightPx,
  measureCharWidth
} from './font-metrics'
import {
  clampScroll as clampScrollOffset,
  scrollCaretIntoView as revealCaretOffset,
  type ScrollMetrics
} from './viewport'
import * as lineOps from './line-ops'
import type { EditingHost } from './editor-host'
import { expandTabs, lineWidth, nextColumn, prevColumn, visualWidth } from './columns'
import { EditorTheme, type ThemeColors } from './theme'
import { UndoHistory, type EditorSnapshot } from './history'
import { computeScrollbars, type Scrollbars } from './scrollbars'

/** Auto-closing pairs (openers → closers), including quotes. */
const PAIRS: Record<string, string> = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' }
const QUOTES = new Set(['"', "'", '`'])
const CLOSERS = new Set([')', ']', '}'])

const DEFAULT_FONT = `ui-monospace, 'SF Mono', Menlo, Consolas, 'Liberation Mono', monospace`
const MINIMAP_W = 76 // px; hidden when the editor is narrower than MINIMAP_MIN
const MINIMAP_MIN = 280
const MINI_LH = 2.6 // px per line in the minimap
const MINI_CW = 0.62 // px per character in the minimap

export interface EditorStatus {
  line: number
  column: number
  cursors: number
  selected: number
  languageId: string
  eol: 'LF' | 'CRLF'
}

export interface EditorOptions {
  initialText?: string
  fontFamily?: string
  fontSize?: number
  /** Spaces per indent level (Tab, block indent/outdent). Default 2. */
  tabSize?: number
  languageId?: string
  /** Tree-sitter grammar key (e.g. 'typescript'); falls back to regex if unset/unsupported. */
  grammar?: string | null
  onStatus?: (status: EditorStatus) => void
  /** Fired the first time the buffer is modified after being clean. */
  onModified?: () => void
  /** Fired when the user presses Ctrl/Cmd+S. */
  onSave?: () => void
  /** Fired when the user presses Ctrl/Cmd+Shift+S (Save As). */
  onSaveAs?: () => void
  /** Fired when this editor gains focus (used to track the "active" editor). */
  onFocus?: () => void
  /** Fired on every edit (used to sync the document to a language server). */
  onChange?: () => void
  /** Optional LSP semantic completions, merged into the popup. */
  lspComplete?: (line: number, character: number) => Promise<CompletionItem[]>
  /** Optional LSP hover (type info) for the hover tooltip. */
  lspHover?: (line: number, character: number) => Promise<string | null>
  /** Optional LSP signature help, shown while typing call arguments. */
  lspSignature?: (line: number, character: number) => Promise<SignatureHelp | null>
  /** Go to definition (F12) at the caret. Fire-and-forget; the host navigates. */
  onDefinition?: (line: number, character: number) => void
  /** Rename symbol (F2) at the caret. Fire-and-forget; the host applies the edits. */
  onRename?: (line: number, character: number) => void
  /** Find all references (Shift+F12) at the caret. Fire-and-forget; the host shows results. */
  onReferences?: (line: number, character: number) => void
  /** Format the document (Shift+Alt+F). Returns edits the editor applies. */
  lspFormat?: () => Promise<LspTextEdit[]>
  /** Breakpoint lines (0-based) for this file's gutter. */
  getBreakpoints?: () => number[]
  /** Toggle a breakpoint when the gutter is clicked. */
  onToggleBreakpoint?: (line: number) => void
  /** The line currently paused on by the debugger (0-based), or -1. */
  getPausedLine?: () => number
}

/**
 * The from-scratch canvas text view. This class is the editor *facade*: it owns
 * the DOM (canvas + hidden textarea), the render loop, and the selection model,
 * and composes focused sub-systems (theme, history, columns, …) per ARCHITECTURE.md.
 */
export class Editor {
  private buffer: ITextBuffer
  private wrapper: HTMLDivElement
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private minimapCanvas: HTMLCanvasElement
  private minimapCtx: CanvasRenderingContext2D
  private minimapWidth = 0
  private textarea: HTMLTextAreaElement
  private resizeObserver: ResizeObserver

  private selections: Selection[] = [caret({ line: 0, column: 0 })]
  private scrollTop = 0
  private scrollLeft = 0
  private maxLineLen = 0
  private maxLineLenDirty = true

  private fontFamily: string
  private fontSize: number
  private tabSize: number
  private indentUnit: string
  private lineHeight = 20
  private readonly gutterPadding = 16
  private readonly textPadding = 10
  private readonly sbSize = 10
  private charWidth = 8

  private viewW = 0
  private viewH = 0
  private dpr = window.devicePixelRatio || 1

  private blinkOn = true
  private blinkTimer: number | undefined

  // history + theme (focused sub-systems; see ARCHITECTURE.md)
  private readonly history = new UndoHistory()
  private readonly theme = new EditorTheme(() => this.render())

  // mouse selection
  private dragIndex = -1

  // dirty tracking (for file-backed editors)
  private dirty = false

  // syntax highlighting
  private lang: LanguageDef
  private lineStates: number[] = []
  private statesDirty = true

  // bracket-pair colorization: nesting depth at the start of each line
  private bracketDepth: number[] = []
  private bracketDirty = true

  // tree-sitter highlighting (overlays the regex tokenizer when available)
  private grammar: string | null
  private highlightMap: Map<number, Token[]> | null = null
  private highlightVersion = 0
  private highlightTimer: number | undefined

  // completion popup + find/replace (focused sub-systems)
  private completion!: CompletionController
  private find!: FindController
  private hover!: HoverController
  private signature!: SignatureController
  private editingHost!: EditingHost

  // LSP
  private diagnostics: VidusDiagnostic[] = []

  private onStatus?: (status: EditorStatus) => void
  private onModified?: () => void
  private onSave?: () => void
  private onSaveAs?: () => void
  private onFocus?: () => void
  private onChange?: () => void
  private lspComplete?: (line: number, character: number) => Promise<CompletionItem[]>
  private lspHover?: (line: number, character: number) => Promise<string | null>
  private lspSignature?: (line: number, character: number) => Promise<SignatureHelp | null>
  private onDefinition?: (line: number, character: number) => void
  private onRename?: (line: number, character: number) => void
  private onReferences?: (line: number, character: number) => void
  private lspFormat?: () => Promise<LspTextEdit[]>
  private getBreakpoints?: () => number[]
  private onToggleBreakpoint?: (line: number) => void
  private getPausedLine?: () => number

  constructor(parent: HTMLElement, options: EditorOptions = {}) {
    this.buffer = new LineArrayBuffer(options.initialText ?? '')
    this.onStatus = options.onStatus
    this.onModified = options.onModified
    this.onSave = options.onSave
    this.onSaveAs = options.onSaveAs
    this.onFocus = options.onFocus
    this.onChange = options.onChange
    this.lspComplete = options.lspComplete
    this.lspHover = options.lspHover
    this.lspSignature = options.lspSignature
    this.onDefinition = options.onDefinition
    this.onRename = options.onRename
    this.onReferences = options.onReferences
    this.lspFormat = options.lspFormat
    this.getBreakpoints = options.getBreakpoints
    this.onToggleBreakpoint = options.onToggleBreakpoint
    this.getPausedLine = options.getPausedLine
    this.lang = getLanguageDef(options.languageId ?? 'plaintext')
    this.grammar = options.grammar ?? null
    this.fontFamily = options.fontFamily ?? DEFAULT_FONT
    this.fontSize = options.fontSize ?? 14
    this.tabSize = Math.max(1, options.tabSize ?? 2)
    this.indentUnit = ' '.repeat(this.tabSize)
    this.lineHeight = this.computeLineHeight()

    this.wrapper = document.createElement('div')
    this.wrapper.className = 'editor'
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'editor__canvas'
    this.canvas.setAttribute('aria-hidden', 'true') // decorative; the textarea is the a11y surface
    this.minimapCanvas = document.createElement('canvas')
    this.minimapCanvas.className = 'editor__minimap'
    this.minimapCanvas.setAttribute('aria-hidden', 'true')
    this.textarea = document.createElement('textarea')
    this.textarea.className = 'editor__input'
    this.textarea.setAttribute('autocomplete', 'off')
    this.textarea.setAttribute('autocorrect', 'off')
    this.textarea.setAttribute('autocapitalize', 'off')
    this.textarea.setAttribute('aria-label', 'Code editor') // the canvas is decorative to AT
    this.textarea.spellcheck = false

    this.wrapper.append(this.canvas, this.minimapCanvas, this.textarea)
    parent.appendChild(this.wrapper)

    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas context unavailable')
    this.ctx = ctx
    const mctx = this.minimapCanvas.getContext('2d')
    if (!mctx) throw new Error('2D canvas context unavailable')
    this.minimapCtx = mctx
    this.minimapCanvas.addEventListener('mousedown', (e) => this.onMinimapDown(e))

    this.completion = this.createCompletion()
    this.find = this.createFind()
    this.hover = this.createHover()
    this.signature = this.createSignature()
    this.editingHost = this.createEditingHost()
    this.measureFont()
    this.attachEvents()
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(this.wrapper)
    this.resize()
    // Focus after the current frame: at construction time the dock builds its
    // tree in memory and only attaches it afterward, so focusing now (while the
    // textarea is detached) is a no-op.
    requestAnimationFrame(() => this.focus())
    this.startBlink()
    this.emitStatus()
    this.scheduleHighlight()
  }

  /** Build the completion popup, giving it the narrow host it needs (DIP). */
  private createCompletion(): CompletionController {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this // for getters that must read the editor's current buffer/lang
    return new CompletionController({
      container: this.wrapper,
      get buffer() {
        return self.buffer
      },
      get lang() {
        return self.lang
      },
      get lspComplete() {
        return self.lspComplete
      },
      caret: () => {
        const sel = this.primary()
        return isCollapsed(sel) ? sel.active : null
      },
      anchor: (line, startColumn) => ({
        left: this.textX - this.scrollLeft + this.vcol(line, startColumn) * this.charWidth,
        lineTop: line * this.lineHeight - this.scrollTop,
        lineHeight: this.lineHeight,
        viewH: this.viewH
      }),
      replaceRange: (start, end, text) => {
        this.beginEdit(null)
        this.buffer.delete(start, end)
        const after = this.buffer.insert(start, text)
        this.selections = [caret(after)]
        this.changed()
      }
    })
  }

  /** Build the find/replace bar, giving it the narrow host it needs (DIP). */
  private createFind(): FindController {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this // for the getter that must read the editor's current buffer
    return new FindController({
      container: this.wrapper,
      get buffer() {
        return self.buffer
      },
      caret: () => this.primary().active,
      selectionSeed: () => {
        const sel = this.primary()
        return !isCollapsed(sel) && selStart(sel).line === selEnd(sel).line
          ? this.textBetween(selStart(sel), selEnd(sel))
          : null
      },
      reveal: (start, end) => {
        this.selections = [{ anchor: start, active: end, desiredColumn: end.column }]
        this.scrollCaretIntoView()
        this.emitStatus()
      },
      replaceOne: (start, end, text) => {
        this.beginEdit(null)
        const at = this.buffer.delete(start, end)
        const after = this.buffer.insert(at, text)
        this.selections = [caret(after)]
        this.changed()
      },
      replaceMany: (edits) => {
        this.beginEdit(null)
        // bottom-to-top so earlier positions stay valid; each edit has its own text
        for (let i = edits.length - 1; i >= 0; i--) {
          const e = edits[i]
          const at = this.buffer.delete(
            { line: e.line, column: e.start },
            { line: e.line, column: e.end }
          )
          this.buffer.insert(at, e.text)
        }
        this.changed()
      },
      requestRender: () => this.render(),
      refocus: () => this.focus()
    })
  }

  /** Adapt the editor to the EditingHost surface line-ops act through (DIP). */
  private createEditingHost(): EditingHost {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this // getters must read the editor's current buffer/lang/tabSize
    return {
      get buffer() {
        return self.buffer
      },
      get tabSize() {
        return self.tabSize
      },
      get indentUnit() {
        return self.indentUnit
      },
      lineComment: () => this.lang.lineComment,
      cursors: () => this.selections,
      setCursors: (cursors) => {
        this.selections = cursors
      },
      primary: () => this.primary(),
      beginEdit: (key) => this.beginEdit(key),
      changed: () => this.changed(),
      breakCoalescing: () => this.history.breakCoalescing(),
      lineLen: (line) => this.lineLen(line),
      wordSelection: (pos) => this.wordSelection(pos),
      textBetween: (a, b) => this.textBetween(a, b),
      scrollCaretIntoView: () => this.scrollCaretIntoView()
    }
  }

  focus(): void {
    this.textarea.focus()
  }

  dispose(): void {
    if (this.blinkTimer !== undefined) window.clearInterval(this.blinkTimer)
    if (this.highlightTimer !== undefined) window.clearTimeout(this.highlightTimer)
    this.hover.dispose()
    this.signature.dispose()
    this.resizeObserver.disconnect()
    this.theme.dispose()
    this.wrapper.remove()
  }

  /** Set diagnostics (from a language server) and re-render the squiggles. */
  setDiagnostics(diagnostics: VidusDiagnostic[]): void {
    this.diagnostics = diagnostics
    this.render()
  }

  /** Move the caret to (line, column), scroll it into view, and focus. */
  revealPosition(line: number, column = 0): void {
    const l = Math.max(0, Math.min(line, this.buffer.getLineCount() - 1))
    const c = Math.max(0, Math.min(column, this.lineLen(l)))
    this.selections = [caret({ line: l, column: c })]
    this.history.breakCoalescing()
    this.changed()
    this.focus()
  }

  getText(): string {
    return this.buffer.getText()
  }

  /** Replace the whole document (e.g. when loading a file). Resets history + cursor. */
  setText(text: string): void {
    this.buffer = new LineArrayBuffer(text)
    this.selections = [caret({ line: 0, column: 0 })]
    this.history.clear()
    this.dirty = false
    this.statesDirty = true
    this.bracketDirty = true
    this.maxLineLenDirty = true
    this.highlightMap = null
    this.scrollTop = 0
    this.scrollLeft = 0
    this.clampScroll()
    this.render()
    this.emitStatus()
    this.scheduleHighlight()
  }

  /** Mark the buffer as saved (clears the dirty flag). */
  markClean(): void {
    this.dirty = false
  }

  /** The primary caret's line (0-based) — for breakpoint-at-caret. */
  caretLine(): number {
    return this.selections[0].active.line
  }

  /** Trigger go-to-definition at the primary caret (for palette/menu). */
  goToDefinitionAtCaret(): void {
    const a = this.selections[0].active
    this.onDefinition?.(a.line, a.column)
  }

  /** Trigger rename at the primary caret (for palette/menu). */
  renameAtCaret(): void {
    const a = this.selections[0].active
    this.onRename?.(a.line, a.column)
  }

  /** Trigger find-all-references at the primary caret (for palette/menu). */
  findReferencesAtCaret(): void {
    const a = this.selections[0].active
    this.onReferences?.(a.line, a.column)
  }

  /** Request + apply document formatting (Shift+Alt+F). */
  async format(): Promise<void> {
    if (!this.lspFormat) return
    try {
      const edits = await this.lspFormat()
      if (edits?.length) this.applyTextEdits(edits)
    } catch {
      /* server unavailable or failed — leave the buffer as-is */
    }
  }

  /**
   * Apply LSP text edits to this buffer as one undoable change (used by format,
   * and by rename for already-open files). Selections collapse to clamped carets.
   */
  applyTextEdits(edits: LspTextEdit[]): void {
    const cur = this.buffer.getText()
    const next = applyLspEdits(cur, edits)
    if (next === cur) return
    this.beginEdit(null) // snapshots the pre-edit state for undo + marks dirty
    this.buffer = new LineArrayBuffer(next)
    this.clampAllSelections()
    this.bracketDirty = true
    this.maxLineLenDirty = true
    this.highlightMap = null
    this.clampScroll()
    this.render()
    this.emitStatus()
  }

  /** Clamp every selection to valid positions, collapsing to a caret at `active`. */
  private clampAllSelections(): void {
    const count = this.buffer.getLineCount()
    this.selections = this.selections.map((s) => {
      const line = Math.min(Math.max(0, s.active.line), count - 1)
      const column = Math.min(Math.max(0, s.active.column), this.buffer.getLine(line).length)
      return caret({ line, column })
    })
  }

  setLanguageId(id: string): void {
    this.lang = getLanguageDef(id)
    this.statesDirty = true
    this.render()
  }

  /** Swap the Tree-sitter grammar (e.g. after a New File gains a path via Save As). */
  setGrammar(grammar: string | null): void {
    this.grammar = grammar
    this.highlightMap = null
    this.scheduleHighlight()
    this.render()
  }

  // ── Tree-sitter highlighting ──────────────────────────────────────────────

  /** Debounced re-parse. The result overlays the regex tokenizer when ready. */
  private scheduleHighlight(): void {
    if (!isGrammarSupported(this.grammar)) return
    if (this.highlightTimer !== undefined) window.clearTimeout(this.highlightTimer)
    this.highlightTimer = window.setTimeout(() => this.doHighlight(), 140)
  }

  private doHighlight(): void {
    if (!this.grammar) return
    const version = ++this.highlightVersion
    const text = this.buffer.getText()
    void treeHighlight(text, this.grammar).then((map) => {
      // ignore stale parses (a newer edit superseded this one)
      if (version !== this.highlightVersion || !map) return
      this.highlightMap = map
      this.render()
    })
  }

  /** Recompute each line's starting tokenizer state (only when the text changed). */
  private ensureStates(): void {
    if (!this.statesDirty) return
    this.lineStates = computeLineStates(this.buffer, this.lang)
    this.statesDirty = false
  }

  /**
   * Recompute the bracket nesting depth at the start of each line (only when the
   * text changed). Drives bracket-pair colorization. Independent of `lineStates`
   * because that's only computed for the regex highlighter — Tree-sitter files
   * still need depths. (Pure computation lives in highlighter.ts.)
   */
  private ensureBracketDepth(): void {
    if (!this.bracketDirty) return
    this.bracketDepth = computeBracketDepths(this.buffer)
    this.bracketDirty = false
  }

  private markDirty(): void {
    if (!this.dirty) {
      this.dirty = true
      this.onModified?.()
    }
  }

  setFont(fontFamily: string, fontSize: number): void {
    this.fontFamily = fontFamily
    this.fontSize = fontSize
    this.lineHeight = this.computeLineHeight()
    this.measureFont()
    this.clampScroll()
    this.scrollCaretIntoView()
    this.render()
  }

  // ── Metrics ────────────────────────────────────────────────────────────────

  private fontString(): string {
    return buildFontString(this.fontSize, this.fontFamily)
  }

  private computeLineHeight(): number {
    return computeLineHeightPx(this.fontSize)
  }

  private measureFont(): void {
    this.charWidth = measureCharWidth(this.ctx, this.fontSize, this.fontFamily)
  }

  private gutterWidth(): number {
    const digits = String(this.buffer.getLineCount()).length
    return digits * this.charWidth + this.gutterPadding * 2
  }

  private get textX(): number {
    return this.gutterWidth() + this.textPadding
  }

  private resize(): void {
    const rect = this.wrapper.getBoundingClientRect()
    this.dpr = window.devicePixelRatio || 1
    // The minimap is an overlay strip on the right; the text area shrinks to fit.
    this.minimapWidth = rect.width >= MINIMAP_MIN ? MINIMAP_W : 0
    this.viewW = rect.width - this.minimapWidth
    this.viewH = rect.height
    this.canvas.width = Math.max(1, Math.round(this.viewW * this.dpr))
    this.canvas.height = Math.max(1, Math.round(this.viewH * this.dpr))
    this.canvas.style.width = `${this.viewW}px`
    this.canvas.style.height = `${this.viewH}px`
    this.minimapCanvas.style.display = this.minimapWidth ? 'block' : 'none'
    if (this.minimapWidth) {
      this.minimapCanvas.width = Math.max(1, Math.round(this.minimapWidth * this.dpr))
      this.minimapCanvas.height = Math.max(1, Math.round(this.viewH * this.dpr))
      this.minimapCanvas.style.width = `${this.minimapWidth}px`
      this.minimapCanvas.style.height = `${this.viewH}px`
    }
    this.clampScroll()
    this.render()
  }

  // ── Rendering ────────────────────────────────────────────────────────────────

  /** Force a theme re-read on next paint (e.g. after a theme switch). */
  refreshTheme(): void {
    this.theme.invalidate()
    this.render()
  }

  /** Repaint (e.g. after breakpoints or the paused line changed). */
  redraw(): void {
    this.render()
  }

  private render(): void {
    const ctx = this.ctx
    const c = this.theme.read()
    const lineCount = this.buffer.getLineCount()
    const gw = this.gutterWidth()
    const textX = this.textX
    const tx = textX - this.scrollLeft // x of column 0 after horizontal scroll

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.fillStyle = c.bg
    ctx.fillRect(0, 0, this.viewW, this.viewH)

    // regex line-states are only needed when tree-sitter isn't driving highlighting
    if (!this.highlightMap) this.ensureStates()
    this.ensureBracketDepth()

    const first = Math.max(0, Math.floor(this.scrollTop / this.lineHeight))
    const last = Math.min(lineCount - 1, first + Math.ceil(this.viewH / this.lineHeight) + 1)

    const pausedLine = this.getPausedLine?.() ?? -1
    const bpSet = new Set(this.getBreakpoints?.() ?? [])

    // ── content: clipped to the text area so horizontal scroll can't draw over the gutter ──
    ctx.save()
    ctx.beginPath()
    ctx.rect(gw, 0, Math.max(0, this.viewW - gw), this.viewH)
    ctx.clip()

    // debugger paused-line highlight (amber band across the line)
    if (pausedLine >= first && pausedLine <= last) {
      ctx.fillStyle = 'rgba(229, 192, 123, 0.16)'
      const y = pausedLine * this.lineHeight - this.scrollTop
      ctx.fillRect(gw, y, this.viewW - gw, this.lineHeight)
    }

    // current-line highlight (only for plain carets, behind everything)
    ctx.fillStyle = c.lineHighlight
    const caretLines = new Set<number>()
    for (const sel of this.selections) if (isCollapsed(sel)) caretLines.add(sel.active.line)
    for (const line of caretLines) {
      if (line < first || line > last) continue
      const y = line * this.lineHeight - this.scrollTop
      ctx.fillRect(gw, y, this.viewW - gw, this.lineHeight)
    }

    // selection highlights (behind text)
    ctx.fillStyle = c.selection
    for (const sel of this.selections) {
      if (isCollapsed(sel)) continue
      const start = selStart(sel)
      const end = selEnd(sel)
      for (let line = Math.max(first, start.line); line <= Math.min(last, end.line); line++) {
        const len = this.lineLen(line)
        const cStart = line === start.line ? start.column : 0
        const cEnd = line === end.line ? end.column : len
        const vStart = this.vcol(line, cStart)
        const vEnd = this.vcol(line, cEnd)
        const x = tx + vStart * this.charWidth
        // full-line selections get a small trailing strip to show the newline
        const w = (vEnd - vStart) * this.charWidth + (line < end.line ? this.charWidth * 0.4 : 0)
        const y = line * this.lineHeight - this.scrollTop
        ctx.fillRect(x, y, Math.max(w, 1), this.lineHeight)
      }
    }

    // find matches (over selection, under text)
    if (this.find.active && this.find.matches.length) {
      const matches = this.find.matches
      for (let mi = 0; mi < matches.length; mi++) {
        const m = matches[mi]
        if (m.line < first || m.line > last) continue
        ctx.fillStyle = mi === this.find.index ? c.findCurrent : c.findMatch
        const vs = this.vcol(m.line, m.start)
        const ve = this.vcol(m.line, m.end)
        const x = tx + vs * this.charWidth
        const y = m.line * this.lineHeight - this.scrollTop
        ctx.fillRect(x, y, (ve - vs) * this.charWidth, this.lineHeight)
      }
    }

    // indent guides (faint vertical lines at each indent level)
    ctx.fillStyle = c.indentGuide
    for (let line = first; line <= last; line++) {
      const text = this.buffer.getLine(line)
      const lead = text.length - text.trimStart().length
      if (lead === 0) continue
      const indentCells = visualWidth(text, lead, this.tabSize)
      const y = line * this.lineHeight - this.scrollTop
      for (let col = this.tabSize; col < indentCells; col += this.tabSize) {
        const x = tx + col * this.charWidth
        ctx.fillRect(Math.round(x), y, 1, this.lineHeight)
      }
    }

    // text
    ctx.font = this.fontString()
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    for (let line = first; line <= last; line++) {
      const y = line * this.lineHeight - this.scrollTop + this.lineHeight / 2
      this.drawLineText(line, tx, y, c)
    }

    // bracket-pair colorization: recolor each bracket by nesting depth, over the text
    if (c.brackets.length) {
      for (let line = first; line <= last; line++) {
        const text = this.buffer.getLine(line)
        if (!text) continue
        let depth = this.bracketDepth[line] ?? 0
        const y = line * this.lineHeight - this.scrollTop + this.lineHeight / 2
        for (let i = 0; i < text.length; i++) {
          const ch = text[i]
          const open = !!BRACKET_OPEN[ch]
          const close = !!BRACKET_CLOSE[ch]
          if (!open && !close) continue
          if (close) depth = Math.max(0, depth - 1)
          ctx.fillStyle = c.brackets[depth % c.brackets.length]
          ctx.fillText(ch, tx + this.vcol(line, i) * this.charWidth, y)
          if (open) depth++
        }
      }
    }

    // diagnostic squiggles
    if (this.diagnostics.length) {
      for (const d of this.diagnostics) {
        const sevColor =
          d.severity === 2
            ? '#e5c07b'
            : d.severity === 1 || d.severity === undefined
              ? '#e06c75'
              : c.muted
        for (
          let ln = Math.max(first, d.range.start.line);
          ln <= Math.min(last, d.range.end.line);
          ln++
        ) {
          const len = this.lineLen(ln)
          const cs = ln === d.range.start.line ? d.range.start.character : 0
          let ce = ln === d.range.end.line ? d.range.end.character : len
          if (ce <= cs) ce = cs + 1
          const sx = tx + this.vcol(ln, cs) * this.charWidth
          const ex = tx + this.vcol(ln, Math.min(ce, len || ce)) * this.charWidth
          const sy = ln * this.lineHeight - this.scrollTop + this.lineHeight - 2.5
          drawSquiggle(ctx, sx, ex, sy, sevColor)
        }
      }
    }

    // matching-bracket outlines
    const bm = this.bracketMatch()
    if (bm) {
      ctx.strokeStyle = c.muted
      ctx.lineWidth = 1
      for (const pos of bm) {
        if (pos.line < first || pos.line > last) continue
        const x = tx + this.vcol(pos.line, pos.column) * this.charWidth
        const y = pos.line * this.lineHeight - this.scrollTop
        ctx.strokeRect(x + 0.5, y + 1.5, this.charWidth, this.lineHeight - 3)
      }
    }

    // carets (all blink together)
    if (this.blinkOn) {
      ctx.fillStyle = c.accent
      for (const sel of this.selections) {
        const p = sel.active
        if (p.line < first || p.line > last) continue
        const x = tx + this.vcol(p.line, p.column) * this.charWidth
        const y = p.line * this.lineHeight - this.scrollTop
        ctx.fillRect(Math.round(x), y + 2, 2, this.lineHeight - 4)
      }
    }

    ctx.restore()

    // ── gutter: line numbers (fixed — not horizontally scrolled) ──
    ctx.fillStyle = c.bg
    ctx.fillRect(0, 0, gw, this.viewH)
    ctx.font = this.fontString()
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'right'
    const activeLines = new Set(this.selections.map((s) => s.active.line))
    for (let line = first; line <= last; line++) {
      const y = line * this.lineHeight - this.scrollTop + this.lineHeight / 2
      // breakpoint dot (left of the number)
      if (bpSet.has(line)) {
        ctx.fillStyle = '#e05151'
        ctx.beginPath()
        ctx.arc(this.gutterPadding + 3, y, 4, 0, Math.PI * 2)
        ctx.fill()
      }
      // paused-line arrow
      if (line === pausedLine) {
        ctx.fillStyle = '#e5c07b'
        ctx.textAlign = 'left'
        ctx.fillText('▶', this.gutterPadding - 1, y)
        ctx.textAlign = 'right'
      }
      ctx.fillStyle = activeLines.has(line) ? c.text : c.muted
      ctx.fillText(String(line + 1), gw - this.gutterPadding, y)
    }

    // ── scrollbars ──
    const sg = this.scrollGeom()
    if (sg.v || sg.h) {
      ctx.fillStyle = c.muted
      ctx.globalAlpha = 0.35
      if (sg.v) ctx.fillRect(this.viewW - this.sbSize + 2, sg.v.y, this.sbSize - 4, sg.v.h)
      if (sg.h) ctx.fillRect(sg.h.x, this.viewH - this.sbSize + 2, sg.h.w, this.sbSize - 4)
      ctx.globalAlpha = 1
    }

    this.drawMinimap(c)
  }

  // ── Minimap ──────────────────────────────────────────────────────────────────

  /** Total document height in px, and the minimap's scroll offset into its content. */
  private minimapMetrics(): { contentH: number; offset: number } {
    const lineCount = this.buffer.getLineCount()
    const contentH = lineCount * MINI_LH
    const docMax = Math.max(1, lineCount * this.lineHeight - this.viewH)
    const frac = Math.min(1, this.scrollTop / docMax)
    const offset = Math.max(0, contentH - this.viewH) * frac
    return { contentH, offset }
  }

  /** Draw the zoomed-out overview + a draggable viewport box. */
  private drawMinimap(c: ThemeColors): void {
    if (!this.minimapWidth) return
    const ctx = this.minimapCtx
    const W = this.minimapWidth
    const H = this.viewH
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.fillStyle = c.bg
    ctx.fillRect(0, 0, W, H)

    if (!this.highlightMap) this.ensureStates()
    const { offset } = this.minimapMetrics()
    const lineCount = this.buffer.getLineCount()
    const first = Math.max(0, Math.floor(offset / MINI_LH))
    const last = Math.min(lineCount - 1, Math.ceil((offset + H) / MINI_LH))

    for (let line = first; line <= last; line++) {
      const y = line * MINI_LH - offset
      const text = this.buffer.getLine(line)
      if (!text) continue
      const indent = text.length - text.trimStart().length
      // faint bar for the line's overall extent
      ctx.fillStyle = c.muted
      ctx.globalAlpha = 0.18
      ctx.fillRect(2 + indent * MINI_CW, y, (text.length - indent) * MINI_CW, MINI_LH - 0.6)
      // colored token runs on top
      ctx.globalAlpha = 0.7
      const tokens = this.highlightMap
        ? (this.highlightMap.get(line) ?? [])
        : tokenizeLine(text, this.lineStates[line] ?? LineState.Default, this.lang).tokens
      for (const t of tokens) {
        ctx.fillStyle = c.tokens[t.type] || c.text
        ctx.fillRect(2 + t.start * MINI_CW, y, (t.end - t.start) * MINI_CW, MINI_LH - 0.6)
      }
    }
    ctx.globalAlpha = 1

    // viewport box
    const boxY = (this.scrollTop / this.lineHeight) * MINI_LH - offset
    const boxH = (this.viewH / this.lineHeight) * MINI_LH
    ctx.fillStyle = c.accent
    ctx.globalAlpha = 0.16
    ctx.fillRect(0, boxY, W, Math.max(8, boxH))
    ctx.globalAlpha = 1
  }

  /** Click/drag the minimap to scroll the document. */
  private onMinimapDown(e: MouseEvent): void {
    if (e.button !== 0 || !this.minimapWidth) return
    e.preventDefault()
    const rect = this.minimapCanvas.getBoundingClientRect()
    const scrollToY = (clientY: number): void => {
      const { offset } = this.minimapMetrics()
      const line = (clientY - rect.top + offset) / MINI_LH
      this.scrollTop = line * this.lineHeight - this.viewH / 2 // center the clicked line
      this.clampScroll()
      this.render()
    }
    scrollToY(e.clientY)
    const onMove = (ev: MouseEvent): void => scrollToY(ev.clientY)
    const onUp = (): void => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  /** Draw one line's text, painting each token span in its theme color. */
  private drawLineText(line: number, x: number, y: number, c: ThemeColors): void {
    const text = this.buffer.getLine(line)
    if (!text) return
    const tokens = this.highlightMap
      ? (this.highlightMap.get(line) ?? [])
      : tokenizeLine(text, this.lineStates[line] ?? LineState.Default, this.lang).tokens
    const ctx = this.ctx
    const ts = this.tabSize
    // Draw each run at its visual-column x, expanding tabs to tab stops so tabs
    // and wide glyphs stay aligned to the cell grid.
    const draw = (from: number, to: number, color: string): void => {
      if (to <= from) return
      const startV = visualWidth(text, from, ts)
      ctx.fillStyle = color
      ctx.fillText(expandTabs(text.slice(from, to), startV, ts), x + startV * this.charWidth, y)
    }
    let pointer = 0
    for (const t of tokens) {
      draw(pointer, t.start, c.text)
      draw(t.start, t.end, c.tokens[t.type] || c.text)
      pointer = t.end
    }
    draw(pointer, text.length, c.text)
  }

  // ── Hover (diagnostics + LSP type info) ──────────────────────────────────────

  /** Build the hover popup, giving it the narrow host it needs (DIP). */
  private createHover(): HoverController {
    return new HoverController({
      container: this.wrapper,
      positionAt: (clientX, clientY) => this.posFromXY(clientX, clientY),
      diagnosticAt: (pos) =>
        this.diagnostics.find((d) => withinRange(pos, d.range))?.message ?? null,
      lspHoverAt: (pos) => this.lspHover?.(pos.line, pos.column) ?? null
    })
  }

  /** Build the signature-help tooltip, giving it the narrow host it needs (DIP). */
  private createSignature(): SignatureController {
    return new SignatureController({
      container: this.wrapper,
      caret: () => {
        const sel = this.primary()
        return isCollapsed(sel) ? sel.active : null
      },
      anchor: (line, column) => ({
        left: this.textX - this.scrollLeft + this.vcol(line, column) * this.charWidth,
        lineTop: line * this.lineHeight - this.scrollTop,
        lineHeight: this.lineHeight
      }),
      lspSignature: this.lspSignature
        ? (line, character) => this.lspSignature!(line, character)
        : undefined
    })
  }

  // ── Bracket matching ─────────────────────────────────────────────────────────

  private bracketMatch(): [Position, Position] | null {
    return matchBracket(this.buffer, this.primary())
  }

  // ── Find / replace (delegated to FindController) ──────────────────────────────

  /** Open the find (or find+replace) bar. Public — invoked by commands. */
  openFind(replace: boolean): void {
    this.find.show(replace)
  }

  // ── Events ─────────────────────────────────────────────────────────────────

  private attachEvents(): void {
    this.textarea.addEventListener('keydown', (e) => this.onKeyDown(e))
    this.textarea.addEventListener('input', () => this.onInput())
    this.textarea.addEventListener('focus', () => this.onFocus?.())
    this.textarea.addEventListener('copy', (e) => this.onCopy(e))
    this.textarea.addEventListener('cut', (e) => this.onCut(e))
    this.textarea.addEventListener('paste', (e) => this.onPaste(e))
    this.canvas.addEventListener('mousedown', (e) => this.onMouseDown(e))
    this.wrapper.addEventListener('wheel', (e) => this.onWheel(e), { passive: false })
    this.canvas.addEventListener('mousemove', (e) => this.hover.onMove(e))
    this.canvas.addEventListener('mouseleave', () => this.hover.hide())
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.isComposing) return
    const mod = e.ctrlKey || e.metaKey
    const shift = e.shiftKey

    // Alt+↑/↓ move lines; Shift+Alt+↑/↓ duplicate them. Handled first so the
    // completion popup / plain arrow movement don't intercept them.
    if (e.altKey && !mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const down = e.key === 'ArrowDown'
      if (shift) this.duplicateLines(down)
      else this.moveLines(down ? 1 : -1)
      e.preventDefault()
      return
    }

    // LSP navigation — no-ops without a language server, so always safe to bind.
    if (e.key === 'F12' && shift && !mod && !e.altKey) {
      const a = this.selections[0].active
      this.onReferences?.(a.line, a.column)
      e.preventDefault()
      return
    }
    if (e.key === 'F12' && !mod && !e.altKey) {
      const a = this.selections[0].active
      this.onDefinition?.(a.line, a.column)
      e.preventDefault()
      return
    }
    if (e.key === 'F2' && !mod && !e.altKey) {
      const a = this.selections[0].active
      this.onRename?.(a.line, a.column)
      e.preventDefault()
      return
    }
    if (e.altKey && shift && !mod && e.key.toLowerCase() === 'f') {
      void this.format()
      e.preventDefault()
      return
    }

    // Escape dismisses the signature tooltip (when the completion popup isn't the
    // one handling Escape).
    if (e.key === 'Escape' && this.signature.active && !this.completion.active) {
      this.signature.hide()
      e.preventDefault()
      return
    }

    // While the completion popup is open, capture navigation/accept keys.
    if (this.completion.active) {
      switch (e.key) {
        case 'ArrowDown':
          this.completion.move(1)
          e.preventDefault()
          return
        case 'ArrowUp':
          this.completion.move(-1)
          e.preventDefault()
          return
        case 'Enter':
        case 'Tab':
          this.completion.accept()
          e.preventDefault()
          return
        case 'Escape':
          this.completion.close()
          e.preventDefault()
          return
      }
    }

    // Let the browser's clipboard events fire for these.
    if (mod && ['c', 'x', 'v'].includes(e.key.toLowerCase())) return

    if (mod && e.key === ' ') {
      if (shift) this.signature.trigger()
      else this.completion.maybeShow(true)
      e.preventDefault()
      return
    }

    if (mod) {
      switch (e.key.toLowerCase()) {
        case 's':
          if (shift) this.onSaveAs?.()
          else this.onSave?.()
          e.preventDefault()
          return
        case 'f':
          this.openFind(false)
          e.preventDefault()
          return
        case 'h':
          this.openFind(true)
          e.preventDefault()
          return
        case 'a':
          this.selectAll()
          e.preventDefault()
          return
        case 'd':
          this.addNextOccurrence()
          e.preventDefault()
          return
        case 'g':
          this.gotoLine()
          e.preventDefault()
          return
        case '/':
          this.toggleComment()
          e.preventDefault()
          return
        case 'k':
          if (shift) {
            this.deleteLines()
            e.preventDefault()
            return
          }
          break
        case 'z':
          if (shift) this.redo()
          else this.undo()
          e.preventDefault()
          return
        case 'y':
          this.redo()
          e.preventDefault()
          return
        case 'arrowleft':
          this.move('wordLeft', shift)
          e.preventDefault()
          return
        case 'arrowright':
          this.move('wordRight', shift)
          e.preventDefault()
          return
        case 'backspace':
          this.deleteWordBackward()
          e.preventDefault()
          return
      }
    }

    switch (e.key) {
      case 'ArrowLeft':
        this.move('left', shift)
        break
      case 'ArrowRight':
        this.move('right', shift)
        break
      case 'ArrowUp':
        this.move('up', shift)
        break
      case 'ArrowDown':
        this.move('down', shift)
        break
      case 'Home':
        this.move('home', shift)
        break
      case 'End':
        this.move('end', shift)
        break
      case 'PageUp':
        this.move('pageUp', shift)
        break
      case 'PageDown':
        this.move('pageDown', shift)
        break
      case 'Backspace':
        this.deleteBackward()
        break
      case 'Delete':
        this.deleteForward()
        break
      case 'Enter':
        this.insertNewline()
        break
      case 'Tab':
        if (shift) this.changeIndent(true)
        else if (lineOps.hasMultilineSelection(this.editingHost)) this.changeIndent(false)
        else this.type(this.indentUnit)
        break
      case 'Escape':
        if (this.find.active) this.find.close()
        else this.collapseToPrimary()
        break
      default:
        return // printable chars → textarea → input
    }
    e.preventDefault()
  }

  private onInput(): void {
    const text = this.textarea.value
    this.textarea.value = ''
    if (!text) return
    if (text.length === 1 && this.selections.length === 1 && isCollapsed(this.primary())) {
      this.typeChar(text)
    } else {
      this.type(text)
    }
    this.completion.maybeShow()
    // Signature help: open on `(`/`,`, close on `)`, and keep it current while
    // the user types arguments inside an already-open call.
    const last = text[text.length - 1]
    if (last === '(' || last === ',') this.signature.trigger()
    else if (last === ')') this.signature.hide()
    else if (this.signature.active) this.signature.trigger()
  }

  /** Single-character input with auto-closing-pair handling. */
  private typeChar(ch: string): void {
    const sel = this.primary()
    const { line, column } = sel.active
    const next = this.buffer.getLine(line)[column]

    // skip over an auto-inserted closing char / quote
    if ((CLOSERS.has(ch) || QUOTES.has(ch)) && next === ch) {
      this.selections = [caret({ line, column: column + 1 })]
      this.changed()
      return
    }

    // insert a matching pair around the caret
    const closer = PAIRS[ch]
    if (closer && this.shouldAutoClose(ch, next)) {
      this.beginEdit(null)
      const end = this.buffer.insert(sel.active, ch + closer)
      this.selections = [caret({ line: end.line, column: end.column - 1 })]
      this.changed()
      return
    }

    this.type(ch)
  }

  private shouldAutoClose(ch: string, next: string | undefined): boolean {
    // don't auto-close a quote when typing right before a word character
    if (QUOTES.has(ch) && next !== undefined && /[A-Za-z0-9_$]/.test(next)) return false
    return true
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault()
    this.completion.close()
    if (e.shiftKey && e.deltaX === 0) {
      this.scrollLeft += e.deltaY // shift+wheel scrolls horizontally
    } else {
      this.scrollTop += e.deltaY
      this.scrollLeft += e.deltaX
    }
    this.clampScroll()
    this.render()
  }

  // ── Clipboard ─────────────────────────────────────────────────────────────

  private onCopy(e: ClipboardEvent): void {
    e.preventDefault()
    e.clipboardData?.setData('text/plain', this.collectClipboardText())
  }

  private onCut(e: ClipboardEvent): void {
    e.preventDefault()
    e.clipboardData?.setData('text/plain', this.collectClipboardText())
    this.beginEdit(null)
    this.editEachSelection((sel) => {
      if (isCollapsed(sel)) {
        // cut whole line
        const line = sel.active.line
        const end: Position =
          line < this.buffer.getLineCount() - 1
            ? { line: line + 1, column: 0 }
            : { line, column: this.lineLen(line) }
        return this.buffer.delete({ line, column: 0 }, end)
      }
      return this.buffer.delete(selStart(sel), selEnd(sel))
    })
    this.changed()
  }

  private onPaste(e: ClipboardEvent): void {
    e.preventDefault()
    const text = e.clipboardData?.getData('text/plain') ?? ''
    if (!text) return
    this.beginEdit(null)
    const lines = text.split(/\r?\n/)
    const distribute = lines.length === this.selections.length && this.selections.length > 1
    let i = 0
    this.editEachSelection((sel) => {
      const chunk = distribute ? lines[i++] : text
      const at = isCollapsed(sel) ? sel.active : this.buffer.delete(selStart(sel), selEnd(sel))
      return this.buffer.insert(at, chunk)
    })
    this.changed()
  }

  private collectClipboardText(): string {
    return this.selections
      .map((sel) =>
        isCollapsed(sel)
          ? this.buffer.getLine(sel.active.line)
          : this.textBetween(selStart(sel), selEnd(sel))
      )
      .join('\n')
  }

  private textBetween(a: Position, b: Position): string {
    if (a.line === b.line) return this.buffer.getLine(a.line).slice(a.column, b.column)
    const parts: string[] = [this.buffer.getLine(a.line).slice(a.column)]
    for (let line = a.line + 1; line < b.line; line++) parts.push(this.buffer.getLine(line))
    parts.push(this.buffer.getLine(b.line).slice(0, b.column))
    return parts.join('\n')
  }

  // ── Mouse ──────────────────────────────────────────────────────────────────

  private onMouseDown(e: MouseEvent): void {
    if (e.button !== 0) return
    // The canvas isn't focusable, so the browser's default mousedown handling
    // would move focus to <body> (blurring our hidden textarea) right after we
    // focus it. Prevent the default so focus stays on the textarea — we manage
    // selection and drag manually via document listeners, so nothing is lost.
    e.preventDefault()
    this.completion.close()
    this.signature.hide()
    this.focus()

    // A click in a scrollbar lane scrolls instead of moving the caret.
    const rect = this.canvas.getBoundingClientRect()
    const lx = e.clientX - rect.left
    const ly = e.clientY - rect.top
    const sg = this.scrollGeom()
    if (sg.v && lx >= this.viewW - this.sbSize) {
      this.startScrollbarDrag(e, 'v', sg.v.trackH, sg.v.h, sg.maxTop)
      return
    }
    if (sg.h && ly >= this.viewH - this.sbSize) {
      this.startScrollbarDrag(e, 'h', sg.h.trackW, sg.h.w, sg.maxLeft, sg.h.gutter)
      return
    }

    // A click in the gutter toggles a breakpoint on that line.
    if (this.onToggleBreakpoint && lx < this.gutterWidth()) {
      const line = Math.floor((ly + this.scrollTop) / this.lineHeight)
      if (line >= 0 && line < this.buffer.getLineCount()) this.onToggleBreakpoint(line)
      return
    }

    const pos = this.posFromXY(e.clientX, e.clientY)

    if (e.detail === 3) {
      this.selections = [this.lineSelection(pos.line)]
      this.dragIndex = -1
    } else if (e.detail === 2) {
      this.selections = [this.wordSelection(pos)]
      this.dragIndex = -1
    } else if (e.altKey) {
      // add a cursor
      this.selections.push(caret(pos))
      this.dragIndex = this.selections.length - 1
    } else if (e.shiftKey) {
      // extend primary
      const s = this.selections[0]
      s.active = pos
      s.desiredColumn = pos.column
      this.selections = [s]
      this.dragIndex = 0
    } else {
      this.selections = [caret(pos)]
      this.dragIndex = 0
    }

    this.history.breakCoalescing()
    this.startMouseDrag()
    this.changed()
  }

  /** Drag (or click-jump) a scrollbar: the thumb centers on the pointer. */
  private startScrollbarDrag(
    e: MouseEvent,
    axis: 'v' | 'h',
    track: number,
    thumb: number,
    max: number,
    gw = 0
  ): void {
    const range = Math.max(1, track - thumb)
    const rect = this.canvas.getBoundingClientRect()
    const apply = (ev: MouseEvent): void => {
      const pos = axis === 'v' ? ev.clientY - rect.top : ev.clientX - rect.left - gw
      const ratio = (pos - thumb / 2) / range
      const value = Math.max(0, Math.min(1, ratio)) * max
      if (axis === 'v') this.scrollTop = value
      else this.scrollLeft = value
      this.clampScroll()
      this.render()
    }
    const onUp = (): void => {
      document.removeEventListener('mousemove', apply)
      document.removeEventListener('mouseup', onUp)
    }
    apply(e) // jump to the initial click
    document.addEventListener('mousemove', apply)
    document.addEventListener('mouseup', onUp)
  }

  private startMouseDrag(): void {
    if (this.dragIndex < 0) return
    const onMove = (ev: MouseEvent): void => {
      const sel = this.selections[this.dragIndex]
      if (!sel) return
      const pos = this.posFromXY(ev.clientX, ev.clientY)
      sel.active = pos
      sel.desiredColumn = pos.column
      this.scrollCaretIntoView()
      this.render()
      this.emitStatus()
    }
    const onUp = (): void => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      this.dragIndex = -1
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  private posFromXY(clientX: number, clientY: number): Position {
    const rect = this.canvas.getBoundingClientRect()
    return positionFromPoint(this.buffer, clientX - rect.left, clientY - rect.top, {
      scrollTop: this.scrollTop,
      scrollLeft: this.scrollLeft,
      lineHeight: this.lineHeight,
      charWidth: this.charWidth,
      textX: this.textX,
      tabSize: this.tabSize
    })
  }

  // ── Selection commands ──────────────────────────────────────────────────────

  private selectAll(): void {
    const last = this.buffer.getLineCount() - 1
    this.selections = [
      {
        anchor: { line: 0, column: 0 },
        active: { line: last, column: this.lineLen(last) },
        desiredColumn: this.lineLen(last)
      }
    ]
    this.history.breakCoalescing()
    this.changed()
  }

  private collapseToPrimary(): void {
    this.selections = [caret(this.primary().active)]
    this.history.breakCoalescing()
    this.changed()
  }

  private lineSelection(line: number): Selection {
    return buildLineSelection(this.buffer, line)
  }

  private wordSelection(pos: Position): Selection {
    return buildWordSelection(this.buffer, pos)
  }

  // ── Movement ─────────────────────────────────────────────────────────────────

  private move(kind: string, extend: boolean): void {
    this.completion.close()
    for (const sel of this.selections) {
      // collapsing a selection without extending: jump to the relevant edge
      if (!extend && !isCollapsed(sel) && (kind === 'left' || kind === 'right')) {
        const edge = kind === 'left' ? selStart(sel) : selEnd(sel)
        sel.anchor = clonePos(edge)
        sel.active = clonePos(edge)
        sel.desiredColumn = edge.column
        continue
      }
      const next = this.computeMove(kind, sel)
      sel.active = next
      if (kind !== 'up' && kind !== 'down' && kind !== 'pageUp' && kind !== 'pageDown') {
        sel.desiredColumn = next.column
      }
      if (!extend) sel.anchor = clonePos(next)
    }
    this.dedupeSelections()
    this.history.breakCoalescing()
    this.changed()
  }

  private computeMove(kind: string, sel: Selection): Position {
    // Pure geometry lives in cursor-motion.ts; view-dependent inputs are passed in.
    return computeMotion(this.buffer, kind, sel.active, sel.desiredColumn, this.pageLines())
  }

  private pageLines(): number {
    return Math.max(1, Math.floor(this.viewH / this.lineHeight) - 1)
  }

  // ── Line operations (delegated to line-ops over EditingHost) ──────────────────
  // Public so the command palette can invoke them; thin wrappers keep the logic
  // in line-ops.ts (SRP) while the editor stays the facade.

  changeIndent(outdent: boolean): void {
    lineOps.changeIndent(this.editingHost, outdent)
  }
  toggleComment(): void {
    lineOps.toggleComment(this.editingHost)
  }
  moveLines(dir: number): void {
    lineOps.moveLines(this.editingHost, dir)
  }
  duplicateLines(down: boolean): void {
    lineOps.duplicateLines(this.editingHost, down)
  }
  deleteLines(): void {
    lineOps.deleteLines(this.editingHost)
  }
  addNextOccurrence(): void {
    lineOps.addNextOccurrence(this.editingHost)
  }
  gotoLine(): void {
    lineOps.gotoLine(this.editingHost)
  }

  // ── Editing ──────────────────────────────────────────────────────────────────

  private type(text: string): void {
    const coalesce = text.length === 1 && text !== '\n' ? 'type' : null
    this.beginEdit(coalesce)
    this.editEachSelection((sel) => {
      const at = isCollapsed(sel) ? sel.active : this.buffer.delete(selStart(sel), selEnd(sel))
      return this.buffer.insert(at, text)
    })
    this.changed()
  }

  /** Enter that carries the current line's indentation onto the new line. */
  private insertNewline(): void {
    this.beginEdit(null)
    this.editEachSelection((sel) => {
      const at = isCollapsed(sel) ? sel.active : this.buffer.delete(selStart(sel), selEnd(sel))
      const indent = newlineIndent(this.buffer.getLine(at.line), at.column)
      return this.buffer.insert(at, `\n${indent}`)
    })
    this.changed()
  }

  private deleteBackward(): void {
    this.beginEdit(null)
    this.editEachSelection((sel) => {
      if (!isCollapsed(sel)) return this.buffer.delete(selStart(sel), selEnd(sel))
      const a = sel.active
      if (a.column === 0 && a.line === 0) return a
      // delete an empty auto-pair (e.g. caret between "(" and ")") in one go
      if (a.column > 0) {
        const text = this.buffer.getLine(a.line)
        if (text[a.column - 1] !== undefined && PAIRS[text[a.column - 1]] === text[a.column]) {
          return this.buffer.delete(
            { line: a.line, column: a.column - 1 },
            { line: a.line, column: a.column + 1 }
          )
        }
      }
      const prev: Position =
        a.column > 0
          ? { line: a.line, column: prevColumn(this.buffer.getLine(a.line), a.column) }
          : { line: a.line - 1, column: this.lineLen(a.line - 1) }
      return this.buffer.delete(prev, a)
    })
    this.changed()
    this.completion.maybeShow()
  }

  private deleteForward(): void {
    this.beginEdit(null)
    this.editEachSelection((sel) => {
      if (!isCollapsed(sel)) return this.buffer.delete(selStart(sel), selEnd(sel))
      const a = sel.active
      const len = this.lineLen(a.line)
      let end: Position
      if (a.column < len)
        end = { line: a.line, column: nextColumn(this.buffer.getLine(a.line), a.column) }
      else if (a.line < this.buffer.getLineCount() - 1) end = { line: a.line + 1, column: 0 }
      else return a
      return this.buffer.delete(a, end)
    })
    this.changed()
  }

  private deleteWordBackward(): void {
    this.beginEdit(null)
    this.editEachSelection((sel) => {
      if (!isCollapsed(sel)) return this.buffer.delete(selStart(sel), selEnd(sel))
      const start = moveWordLeft(this.buffer, sel.active)
      return this.buffer.delete(start, sel.active)
    })
    this.changed()
  }

  /**
   * Apply `fn` to each selection from bottom-right to top-left, so that earlier
   * (higher) selections' positions stay valid while we edit below them. `fn`
   * mutates the buffer and returns the new caret position.
   */
  private editEachSelection(fn: (sel: Selection) => Position): void {
    const order = this.selections
      .map((_, i) => i)
      .sort((a, b) => -posCompare(selStart(this.selections[a]), selStart(this.selections[b])))
    for (const i of order) {
      const pos = fn(this.selections[i])
      this.selections[i] = caret(pos)
    }
    this.dedupeSelections()
  }

  private dedupeSelections(): void {
    if (this.selections.length < 2) return
    const seen = new Set<string>()
    const kept: Selection[] = []
    for (const sel of this.selections) {
      const key = `${selStart(sel).line}:${selStart(sel).column}:${selEnd(sel).line}:${selEnd(sel).column}`
      if (seen.has(key)) continue
      seen.add(key)
      kept.push(sel)
    }
    this.selections = kept
  }

  // ── History ──────────────────────────────────────────────────────────────────

  private snapshot(): EditorSnapshot {
    return { text: this.buffer.getText(), selections: this.selections.map(cloneSelection) }
  }

  private beginEdit(coalesceKey: string | null): void {
    this.markDirty()
    this.statesDirty = true
    this.bracketDirty = true
    this.maxLineLenDirty = true
    this.scheduleHighlight()
    this.onChange?.()
    this.history.record(this.snapshot(), coalesceKey)
  }

  private undo(): void {
    const prev = this.history.undo(this.snapshot())
    if (!prev) return
    this.markDirty()
    this.restore(prev)
  }

  private redo(): void {
    const next = this.history.redo(this.snapshot())
    if (!next) return
    this.markDirty()
    this.restore(next)
  }

  private restore(s: EditorSnapshot): void {
    this.buffer = new LineArrayBuffer(s.text)
    this.selections = s.selections.map(cloneSelection)
    this.history.breakCoalescing()
    this.statesDirty = true
    this.bracketDirty = true
    this.clampScroll()
    this.scrollCaretIntoView()
    this.render()
    this.emitStatus()
  }

  // ── Shared ────────────────────────────────────────────────────────────────────

  private changed(): void {
    this.blinkOn = true
    if (this.find.active) this.find.recompute()
    this.scrollCaretIntoView()
    this.positionTextarea()
    this.render()
    this.emitStatus()
  }

  private lineLen(line: number): number {
    return this.buffer.getLine(line).length
  }

  /** Visual cell offset of (line, column), accounting for tabs and wide glyphs. */
  private vcol(line: number, column: number): number {
    return visualWidth(this.buffer.getLine(line), column, this.tabSize)
  }

  private primary(): Selection {
    return this.selections[this.selections.length - 1]
  }

  private scrollCaretIntoView(): void {
    const p = this.primary().active
    const next = revealCaretOffset({
      ...this.scrollMetrics(),
      caretLine: p.line,
      // keep the caret horizontally in view (visual cells, not raw columns)
      caretX: this.vcol(p.line, p.column) * this.charWidth
    })
    this.scrollTop = next.scrollTop
    this.scrollLeft = next.scrollLeft
  }

  /** Shared inputs for the pure viewport math in viewport.ts. */
  private scrollMetrics(): ScrollMetrics {
    return {
      scrollTop: this.scrollTop,
      scrollLeft: this.scrollLeft,
      lineCount: this.buffer.getLineCount(),
      lineHeight: this.lineHeight,
      viewH: this.viewH,
      contentWidth: this.contentWidth(),
      charWidth: this.charWidth,
      textViewW: Math.max(0, this.viewW - this.textX)
    }
  }

  /** Pixel width of the widest line (cached; recomputed only when text changes). */
  private contentWidth(): number {
    if (this.maxLineLenDirty) {
      let max = 0
      const n = this.buffer.getLineCount()
      for (let i = 0; i < n; i++)
        max = Math.max(max, lineWidth(this.buffer.getLine(i), this.tabSize))
      this.maxLineLen = max
      this.maxLineLenDirty = false
    }
    return this.maxLineLen * this.charWidth
  }

  private clampScroll(): void {
    const next = clampScrollOffset(this.scrollMetrics())
    this.scrollTop = next.scrollTop
    this.scrollLeft = next.scrollLeft
  }

  /** Scrollbar geometry (thumbs + ranges), or null thumbs when no overflow. */
  private scrollGeom(): Scrollbars {
    return computeScrollbars({
      viewW: this.viewW,
      viewH: this.viewH,
      gutter: this.gutterWidth(),
      textX: this.textX,
      sbSize: this.sbSize,
      charWidth: this.charWidth,
      scrollTop: this.scrollTop,
      scrollLeft: this.scrollLeft,
      contentH: this.buffer.getLineCount() * this.lineHeight,
      contentW: this.contentWidth()
    })
  }

  private positionTextarea(): void {
    const p = this.primary().active
    const x = this.textX - this.scrollLeft + this.vcol(p.line, p.column) * this.charWidth
    this.textarea.style.left = `${x}px`
    this.textarea.style.top = `${p.line * this.lineHeight - this.scrollTop}px`
  }

  private emitStatus(): void {
    if (!this.onStatus) return
    const p = this.primary().active
    let selected = 0
    for (const sel of this.selections) {
      if (!isCollapsed(sel)) selected += this.textBetween(selStart(sel), selEnd(sel)).length
    }
    this.onStatus({
      line: p.line,
      column: p.column,
      cursors: this.selections.length,
      selected,
      languageId: this.lang.id,
      eol: this.buffer.getEol() === '\r\n' ? 'CRLF' : 'LF'
    })
  }

  private startBlink(): void {
    this.blinkTimer = window.setInterval(() => {
      this.blinkOn = !this.blinkOn
      this.render()
    }, 530)
  }
}

function drawSquiggle(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string
): void {
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x1, y)
  let up = true
  for (let x = x1; x <= x2; x += 2) {
    ctx.lineTo(x, y + (up ? -2 : 0))
    up = !up
  }
  ctx.stroke()
}

function withinRange(
  pos: Position,
  range: { start: { line: number; character: number }; end: { line: number; character: number } }
): boolean {
  const after =
    pos.line > range.start.line ||
    (pos.line === range.start.line && pos.column >= range.start.character)
  const before =
    pos.line < range.end.line || (pos.line === range.end.line && pos.column <= range.end.character)
  return after && before
}
