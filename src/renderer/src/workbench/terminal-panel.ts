import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

interface TerminalPanelOptions {
  getWorkspaceRoot: () => string | null
}

let counter = 0

/**
 * Terminal view: a thin xterm display over a real pty (node-pty in the main
 * process). It forwards every keystroke to the pty and renders the pty's output —
 * the shell owns echo, history, line editing, and interactive programs. On resize
 * it tells the pty the new cols/rows so output reflows correctly.
 */
export class TerminalPanel {
  /** Live terminals, so commands (e.g. "Run File") can target one. */
  private static instances: TerminalPanel[] = []

  /** The most-recently-created live terminal, or null if none are open. */
  static latest(): TerminalPanel | null {
    return TerminalPanel.instances[TerminalPanel.instances.length - 1] ?? null
  }

  private id = `term-${++counter}-${Math.floor(performance.now())}`
  private term: Terminal
  private fit: FitAddon
  private resizeObserver: ResizeObserver
  private unsubs: (() => void)[] = []
  private ready: Promise<void>
  private markReady!: () => void

  constructor(
    container: HTMLElement,
    private opts: TerminalPanelOptions
  ) {
    container.classList.add('terminal')
    this.ready = new Promise((resolve) => (this.markReady = resolve))
    TerminalPanel.instances.push(this)

    this.term = new Terminal({
      fontSize: 13,
      fontFamily: "'JetBrains Mono', 'SF Mono', Menlo, Consolas, monospace",
      cursorBlink: true,
      theme: readTerminalTheme()
    })
    this.fit = new FitAddon()
    this.term.loadAddon(this.fit)
    this.term.open(container)
    this.safeFit()

    this.resizeObserver = new ResizeObserver(() => this.onResize())
    this.resizeObserver.observe(container)

    const api = window.vidus?.terminal
    if (!api) {
      this.term.writeln('Terminal bridge unavailable.')
      return
    }

    // Forward all keystrokes to the pty; render all pty output.
    this.term.onData((d) => void api.input(this.id, d))
    this.unsubs.push(api.onData((p) => p.id === this.id && this.term.write(p.data)))
    this.unsubs.push(
      api.onExit((p) => {
        if (p.id === this.id) this.term.writeln('\r\n\x1b[2m[process exited]\x1b[0m')
      })
    )

    void api
      .create(this.id, this.opts.getWorkspaceRoot() ?? '', this.term.cols, this.term.rows)
      .then(() => {
        this.term.focus()
        this.markReady()
      })
  }

  /** Run a command in this terminal (e.g. "Run File"), once the shell is ready. */
  async runCommand(command: string): Promise<void> {
    const api = window.vidus?.terminal
    if (!api) return
    await this.ready
    this.term.focus()
    void api.run(this.id, command)
  }

  dispose(): void {
    for (const u of this.unsubs) u()
    this.resizeObserver.disconnect()
    void window.vidus?.terminal.dispose(this.id)
    this.term.dispose()
    const i = TerminalPanel.instances.indexOf(this)
    if (i >= 0) TerminalPanel.instances.splice(i, 1)
  }

  private onResize(): void {
    this.safeFit()
    void window.vidus?.terminal.resize(this.id, this.term.cols, this.term.rows)
  }

  private safeFit(): void {
    try {
      this.fit.fit()
    } catch {
      /* container not measurable yet */
    }
  }
}

function readTerminalTheme(): Record<string, string> {
  const s = getComputedStyle(document.documentElement)
  const v = (name: string, fallback: string): string => s.getPropertyValue(name).trim() || fallback
  return {
    background: v('--bg', '#0e1014'),
    foreground: v('--text', '#e6e8ec'),
    cursor: v('--accent', '#6aa3ff'),
    selectionBackground: v('--selection', 'rgba(106,163,255,0.28)'),
    black: '#3b4048',
    red: '#e06c75',
    green: '#98c379',
    yellow: '#e5c07b',
    blue: '#61afef',
    magenta: '#c678dd',
    cyan: '#56b6c2',
    white: '#abb2bf',
    brightBlack: '#5c6370',
    brightRed: '#e06c75',
    brightGreen: '#98c379',
    brightYellow: '#e5c07b',
    brightBlue: '#61afef',
    brightMagenta: '#c678dd',
    brightCyan: '#56b6c2',
    brightWhite: '#e6e8ec'
  }
}
