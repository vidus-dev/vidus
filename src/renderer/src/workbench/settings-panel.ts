import { eventToChord } from '../services/keybindings'
import { toasts } from './notifications'

/**
 * The Settings panel: a searchable Preferences surface. It's a normal dock view,
 * so — like everything else — it can be split / tabbed / floated anywhere.
 *
 * Deliberately thin: it doesn't own any state. It reads and writes through the
 * `SettingsPanelOptions` callbacks, which the composition root wires to the real
 * services (theme, fonts, keybindings). That keeps this a pure view.
 */

export interface SettingsPanelOptions {
  themes: Array<{ id: string; label: string }>
  getTheme(): string
  setTheme(id: string): void

  fontOptions: Array<{ label: string; value: string }>
  fontSizes: number[]
  getFont(): { family: string; size: number }
  setFont(family: string, size: number): void

  commands: Array<{ id: string; title: string }>
  /** Active chord→command bindings. */
  getBindings(): Array<{ chord: string; command: string }>
  rebind(chord: string, command: string): void
  resetBindings(): void
}

export class SettingsPanel {
  private query = ''
  private capturingFor: string | null = null
  private captureCleanup: (() => void) | null = null

  constructor(
    private container: HTMLElement,
    private getDeps: () => SettingsPanelOptions | null
  ) {
    this.container.classList.add('settings')
    // Defer the first render: when restored from a persisted layout this view can
    // mount before the composition root finishes wiring its dependencies.
    requestAnimationFrame(() => this.render())
  }

  dispose(): void {
    this.captureCleanup?.()
  }

  private render(): void {
    const deps = this.getDeps()
    if (!deps) {
      requestAnimationFrame(() => this.render())
      return
    }

    this.container.replaceChildren()

    // ── Header + search ──
    const header = el('div', 'settings__header')
    const title = el('div', 'settings__title')
    title.textContent = 'Settings'
    const search = document.createElement('input')
    search.className = 'settings__search'
    search.type = 'text'
    search.placeholder = 'Search settings…'
    search.value = this.query
    search.addEventListener('input', () => {
      this.query = search.value.trim().toLowerCase()
      this.applyFilter()
    })
    header.append(title, search)

    const body = el('div', 'settings__body')

    body.appendChild(this.appearanceSection(deps))
    body.appendChild(this.editorSection(deps))
    body.appendChild(this.keybindingsSection(deps))

    this.container.append(header, body)
    this.applyFilter()
    // keep focus in the search box across re-renders triggered by edits
    if (this.query) search.focus()
  }

  private appearanceSection(deps: SettingsPanelOptions): HTMLElement {
    const sec = section('Appearance')
    const sel = document.createElement('select')
    sel.className = 'ctl'
    for (const t of deps.themes) {
      const o = document.createElement('option')
      o.value = t.id
      o.textContent = t.label
      sel.appendChild(o)
    }
    sel.value = deps.getTheme()
    sel.addEventListener('change', () => deps.setTheme(sel.value))
    sec.appendChild(row('Color Theme', 'The active color theme.', sel))
    return sec
  }

  private editorSection(deps: SettingsPanelOptions): HTMLElement {
    const sec = section('Editor')
    const { family, size } = deps.getFont()

    const fontSel = document.createElement('select')
    fontSel.className = 'ctl'
    for (const f of deps.fontOptions) {
      const o = document.createElement('option')
      o.value = f.value
      o.textContent = f.label
      fontSel.appendChild(o)
    }
    fontSel.value = family

    const sizeSel = document.createElement('select')
    sizeSel.className = 'ctl'
    for (const s of deps.fontSizes) {
      const o = document.createElement('option')
      o.value = String(s)
      o.textContent = `${s}px`
      sizeSel.appendChild(o)
    }
    sizeSel.value = String(size)

    const apply = (): void => deps.setFont(fontSel.value, Number(sizeSel.value))
    fontSel.addEventListener('change', apply)
    sizeSel.addEventListener('change', apply)

    sec.appendChild(row('Font Family', 'Editor typeface (falls back if not installed).', fontSel))
    sec.appendChild(row('Font Size', 'Editor font size in pixels.', sizeSel))
    return sec
  }

  private keybindingsSection(deps: SettingsPanelOptions): HTMLElement {
    const sec = section('Keybindings')

    const reset = document.createElement('button')
    reset.className = 'settings__reset'
    reset.type = 'button'
    reset.textContent = 'Reset all to defaults'
    reset.addEventListener('click', () => {
      deps.resetBindings()
      this.render()
    })
    sec.querySelector('.settings__section-head')?.appendChild(reset)

    // command id → its current chord (first binding wins)
    const chordByCommand = new Map<string, string>()
    for (const b of deps.getBindings()) {
      if (!chordByCommand.has(b.command)) chordByCommand.set(b.command, b.chord)
    }

    const sorted = [...deps.commands].sort((a, b) => a.title.localeCompare(b.title))
    for (const cmd of sorted) {
      const chord = chordByCommand.get(cmd.id) ?? null
      sec.appendChild(this.keybindingRow(deps, cmd, chord))
    }
    return sec
  }

  private keybindingRow(
    deps: SettingsPanelOptions,
    cmd: { id: string; title: string },
    chord: string | null
  ): HTMLElement {
    const control = el('div', 'settings__kb')

    const chip = el('span', 'settings__chord' + (chord ? '' : ' is-empty'))
    const capturing = this.capturingFor === cmd.id
    chip.textContent = capturing ? 'Press keys… (Esc)' : (chord ?? 'Unbound')
    if (capturing) chip.classList.add('is-capturing')

    const change = document.createElement('button')
    change.className = 'settings__kb-btn'
    change.type = 'button'
    change.textContent = capturing ? 'Cancel' : 'Change'
    change.addEventListener('click', () => {
      if (this.capturingFor === cmd.id) this.cancelCapture()
      else this.beginCapture(deps, cmd.id)
    })

    control.append(chip, change)
    return row(cmd.title, '', control)
  }

  private beginCapture(deps: SettingsPanelOptions, commandId: string): void {
    this.cancelCapture()
    this.capturingFor = commandId

    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') {
        this.cancelCapture()
        this.render()
        return
      }
      const chord = eventToChord(e)
      if (!chord) return // ignore a bare modifier; wait for a real key
      const clash = deps.getBindings().find((b) => b.chord === chord && b.command !== commandId)
      deps.rebind(chord, commandId)
      this.capturingFor = null
      this.cleanupCapture()
      this.render()
      if (clash) {
        toasts.warn(`${chord} was reassigned from "${clash.command}".`)
      }
    }
    // capture phase + window so the chord never triggers its own command meanwhile
    window.addEventListener('keydown', onKey, true)
    this.captureCleanup = () => window.removeEventListener('keydown', onKey, true)
    this.render()
  }

  private cancelCapture(): void {
    this.capturingFor = null
    this.cleanupCapture()
  }

  private cleanupCapture(): void {
    this.captureCleanup?.()
    this.captureCleanup = null
  }

  /** Show/hide rows + section headers based on the search query. */
  private applyFilter(): void {
    const q = this.query
    const sections = this.container.querySelectorAll<HTMLElement>('.settings__section')
    for (const sec of sections) {
      let anyVisible = false
      const rows = sec.querySelectorAll<HTMLElement>('.settings__row')
      for (const r of rows) {
        const hay = (r.dataset.search ?? '').toLowerCase()
        const show = !q || hay.includes(q)
        r.style.display = show ? '' : 'none'
        if (show) anyVisible = true
      }
      sec.style.display = anyVisible ? '' : 'none'
    }
  }
}

// ── tiny DOM helpers ──
function el(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  return node
}

function section(name: string): HTMLElement {
  const sec = el('div', 'settings__section')
  const head = el('div', 'settings__section-head')
  const h = el('span', 'settings__section-title')
  h.textContent = name
  head.appendChild(h)
  sec.appendChild(head)
  return sec
}

function row(label: string, sub: string, control: HTMLElement): HTMLElement {
  const r = el('div', 'settings__row')
  r.dataset.search = `${label} ${sub}`
  const text = el('div', 'settings__row-text')
  const l = el('div', 'settings__row-label')
  l.textContent = label
  text.appendChild(l)
  if (sub) {
    const s = el('div', 'settings__row-sub')
    s.textContent = sub
    text.appendChild(s)
  }
  const ctl = el('div', 'settings__row-control')
  ctl.appendChild(control)
  r.append(text, ctl)
  return r
}
