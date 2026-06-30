import { debugService, type DebugState } from '../services/debug-service'

/**
 * The Debug panel: run controls, call stack, variables, and program output.
 * A pure view over `debugService` — it renders state and forwards button clicks.
 */

export interface DebugPanelOptions {
  /** Start debugging the active file; the composition root supplies it. */
  start(): void
  /** Reveal a stack frame's file+line in the editor. */
  reveal(file: string, line: number): void
  /** Names of the workspace's launch configurations (from vidus.launch.json). */
  listConfigs(): Promise<{ name: string }[]>
  /** Start a named launch configuration. */
  startConfig(name: string): void
}

export class DebugPanel {
  private unsub: () => void
  private configs: { name: string }[] = []
  private selectedConfig = '' // '' = active file; otherwise a config name

  constructor(
    private container: HTMLElement,
    private opts: DebugPanelOptions
  ) {
    this.container.classList.add('debug')
    this.unsub = debugService.subscribe(() => this.render())
    this.render()
    void this.loadConfigs()
  }

  dispose(): void {
    this.unsub()
  }

  /** Fetch launch configs once (re-render to show the selector if any exist). */
  private async loadConfigs(): Promise<void> {
    try {
      this.configs = await this.opts.listConfigs()
    } catch {
      this.configs = []
    }
    if (this.configs.length && !this.selectedConfig) this.selectedConfig = this.configs[0].name
    this.render()
  }

  private render(): void {
    const state = debugService.getState()
    this.container.replaceChildren()
    this.container.append(this.toolbar(state))

    if (state === 'inactive') {
      const hint = el('div', 'debug__hint')
      hint.textContent =
        'Set breakpoints in the gutter, then Start Debugging (F5) to debug the active JS/TS file with Node.'
      this.container.append(hint)
      return
    }

    this.container.append(
      this.section('Call Stack', this.callStack()),
      this.section('Variables', this.variables()),
      this.section('Output', this.output())
    )
  }

  private toolbar(state: DebugState): HTMLElement {
    const bar = el('div', 'debug__toolbar')
    const paused = state === 'paused'
    const active = state !== 'inactive'

    const btn = (glyph: string, title: string, on: boolean, run: () => void): HTMLButtonElement => {
      const b = document.createElement('button')
      b.className = 'debug__btn'
      b.type = 'button'
      b.title = title
      b.textContent = glyph
      b.disabled = !on
      b.addEventListener('click', run)
      return b
    }

    if (!active) {
      if (this.configs.length) {
        // A launch-config selector + run button (plus the active-file fallback).
        const run = btn('▶', 'Start Selected Configuration', true, () => {
          if (this.selectedConfig) this.opts.startConfig(this.selectedConfig)
          else this.opts.start()
        })
        const select = document.createElement('select')
        select.className = 'debug__configs'
        const fileOpt = document.createElement('option')
        fileOpt.value = ''
        fileOpt.textContent = 'Active File'
        select.append(fileOpt)
        for (const c of this.configs) {
          const opt = document.createElement('option')
          opt.value = c.name
          opt.textContent = c.name
          select.append(opt)
        }
        select.value = this.selectedConfig
        select.addEventListener('change', () => {
          this.selectedConfig = select.value
        })
        bar.append(run, select)
      } else {
        bar.append(btn('▶', 'Start Debugging (F5)', true, () => this.opts.start()))
      }
    } else {
      bar.append(
        btn('▶', 'Continue', paused, () => debugService.continue()),
        btn('⤼', 'Step Over', paused, () => debugService.stepOver()),
        btn('⤷', 'Step Into', paused, () => debugService.stepInto()),
        btn('⤴', 'Step Out', paused, () => debugService.stepOut()),
        btn('■', 'Stop', true, () => debugService.stop())
      )
      const status = el('span', 'debug__status')
      status.textContent = paused ? 'Paused' : 'Running…'
      bar.append(status)
    }
    return bar
  }

  private callStack(): HTMLElement {
    const list = el('div', 'debug__list')
    const frames = debugService.getFrames()
    if (frames.length === 0) {
      list.append(this.empty('Not paused.'))
      return list
    }
    frames.forEach((f, i) => {
      const row = el('div', 'debug__row' + (i === 0 ? ' is-active' : ''))
      const name = el('span', 'debug__frame-name')
      name.textContent = f.name
      const loc = el('span', 'debug__frame-loc')
      loc.textContent = f.file ? `${baseName(f.file)}:${f.line + 1}` : ''
      row.append(name, loc)
      if (f.file) row.addEventListener('click', () => this.opts.reveal(f.file, f.line))
      list.append(row)
    })
    return list
  }

  private variables(): HTMLElement {
    const list = el('div', 'debug__list')
    const vars = debugService.getVariables()
    if (vars.length === 0) {
      list.append(this.empty('No variables.'))
      return list
    }
    for (const v of vars) {
      const row = el('div', 'debug__var')
      const name = el('span', 'debug__var-name')
      name.textContent = v.name
      const val = el('span', 'debug__var-value')
      val.textContent = v.value
      val.title = v.value
      row.append(name, val)
      list.append(row)
    }
    return list
  }

  private output(): HTMLElement {
    const box = el('div', 'debug__output')
    for (const line of debugService.getOutput()) {
      const span = el('div', 'debug__out-line' + (line.category === 'stderr' ? ' is-err' : ''))
      span.textContent = line.text
      box.append(span)
    }
    return box
  }

  private section(title: string, body: HTMLElement): HTMLElement {
    const sec = el('div', 'debug__section')
    const head = el('div', 'debug__section-title')
    head.textContent = title
    sec.append(head, body)
    return sec
  }

  private empty(text: string): HTMLElement {
    const e = el('div', 'debug__empty')
    e.textContent = text
    return e
  }
}

function el(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  return node
}

function baseName(p: string): string {
  const i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'))
  return i >= 0 ? p.slice(i + 1) : p
}
