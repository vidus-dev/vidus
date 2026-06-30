/**
 * Renderer-side debug state. Single responsibility: own breakpoints + session
 * state, drive the main-process debugger over IPC, and notify the UI (editor
 * gutter, debug panel) of changes. Pure-ish: all OS work goes through `window.vidus.debug`.
 */

export type DebugState = 'inactive' | 'running' | 'paused'

export interface DebugFrame {
  id: string
  name: string
  file: string
  line: number
  column: number
}

export interface DebugVariable {
  name: string
  value: string
  type: string
  objectId?: string
}

const BP_KEY = 'vidus.breakpoints'
const COND_KEY = 'vidus.breakpointConditions'
const WATCH_KEY = 'vidus.watches'
const EXC_KEY = 'vidus.exceptionMode'

/** A breakpoint at a 0-based line, optionally conditional (a JS expression). */
export interface BreakpointSpec {
  line: number
  condition?: string
}

export type ExceptionMode = 'none' | 'uncaught' | 'all'

class DebugService {
  private state: DebugState = 'inactive'
  private breakpoints = new Map<string, Set<number>>()
  private conditions = new Map<string, Map<number, string>>() // file → line → condition
  private exceptionMode: ExceptionMode = 'none'
  private frames: DebugFrame[] = []
  private variables: DebugVariable[] = []
  private output: Array<{ category: string; text: string }> = []
  private currentFile = ''
  private currentLine = -1
  private watches: string[] = []
  private watchValues = new Map<string, string>()
  private stopId = 0 // bumped on each pause; lets views drop stale per-stop caches
  private listeners = new Set<() => void>()
  private unsub: (() => void) | null = null

  constructor() {
    this.loadBreakpoints()
    this.loadWatches()
    this.loadExceptionMode()
  }

  /** Wire the IPC event stream (called once from the composition root). */
  init(onError: (msg: string) => void): void {
    if (this.unsub || !window.vidus?.debug) return
    this.unsub = window.vidus.debug.onEvent((ev) => {
      switch (ev.type) {
        case 'started':
          this.state = 'running'
          break
        case 'resumed':
          this.state = 'running'
          this.currentFile = ''
          this.currentLine = -1
          break
        case 'paused': {
          this.state = 'paused'
          this.frames = ev.frames
          this.variables = ev.variables
          const top = ev.frames[0]
          this.currentFile = top?.file ?? ''
          this.currentLine = top?.line ?? -1
          this.stopId++
          void this.refreshWatches() // async; emits again when values arrive
          break
        }
        case 'terminated':
          this.reset()
          break
        case 'output':
          this.output.push({ category: ev.category, text: ev.text })
          break
        case 'error':
          onError(ev.message)
          this.output.push({ category: 'stderr', text: ev.message })
          break
      }
      this.emit()
    })
  }

  // ── observers ──
  subscribe(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }
  private emit(): void {
    for (const cb of this.listeners) cb()
  }

  // ── getters for the UI ──
  getState(): DebugState {
    return this.state
  }
  isActive(): boolean {
    return this.state !== 'inactive'
  }
  getFrames(): DebugFrame[] {
    return this.frames
  }
  getVariables(): DebugVariable[] {
    return this.variables
  }
  getOutput(): Array<{ category: string; text: string }> {
    return this.output
  }
  /** The line currently paused on in `file` (for the editor highlight), or -1. */
  pausedLineIn(file: string): number {
    return this.state === 'paused' && this.samePath(file, this.currentFile) ? this.currentLine : -1
  }
  /** Monotonic id of the current pause — changes each time we stop. */
  getStopId(): number {
    return this.stopId
  }

  // ── watch expressions (persisted, evaluated on each pause) ──
  getWatches(): string[] {
    return [...this.watches]
  }
  /** The last evaluated value for a watch expression, or undefined. */
  watchValue(expr: string): string | undefined {
    return this.watchValues.get(expr)
  }
  addWatch(expr: string): void {
    const e = expr.trim()
    if (!e || this.watches.includes(e)) return
    this.watches.push(e)
    this.saveWatches()
    if (this.state === 'paused') void this.refreshWatches()
    else this.emit()
  }
  removeWatch(expr: string): void {
    this.watches = this.watches.filter((w) => w !== expr)
    this.watchValues.delete(expr)
    this.saveWatches()
    this.emit()
  }
  /** Re-evaluate every watch against the paused frame (no-op if not paused). */
  private async refreshWatches(): Promise<void> {
    if (this.state !== 'paused' || !this.watches.length) return
    const pairs = await Promise.all(
      this.watches.map(async (e) => [e, (await this.evaluate(e)) ?? '—'] as const)
    )
    if (this.state !== 'paused') return // resumed while awaiting
    this.watchValues = new Map(pairs)
    this.emit()
  }

  // ── breakpoints ──
  breakpointsFor(file: string): number[] {
    return [...(this.breakpoints.get(this.norm(file)) ?? [])].sort((a, b) => a - b)
  }

  /** The condition on a breakpoint, or undefined for an unconditional one. */
  conditionFor(file: string, line: number): string | undefined {
    return this.conditions.get(this.norm(file))?.get(line)
  }

  toggleBreakpoint(file: string, line: number): void {
    const key = this.norm(file)
    const set = this.breakpoints.get(key) ?? new Set<number>()
    if (set.has(line)) {
      set.delete(line)
      this.conditions.get(key)?.delete(line) // a removed breakpoint loses its condition
    } else {
      set.add(line)
    }
    if (set.size) this.breakpoints.set(key, set)
    else {
      this.breakpoints.delete(key)
      this.conditions.delete(key)
    }
    this.pushBreakpoints(file, key)
  }

  /** Set (or clear, with an empty string) the condition on a breakpoint at `line`. */
  setBreakpointCondition(file: string, line: number, condition: string): void {
    const key = this.norm(file)
    const set = this.breakpoints.get(key) ?? new Set<number>()
    set.add(line) // adding a condition implies a breakpoint
    this.breakpoints.set(key, set)
    const cond = condition.trim()
    const cmap = this.conditions.get(key) ?? new Map<number, string>()
    if (cond) cmap.set(line, cond)
    else cmap.delete(line)
    if (cmap.size) this.conditions.set(key, cmap)
    else this.conditions.delete(key)
    this.pushBreakpoints(file, key)
  }

  /** Persist breakpoints, push them live if a session is running, and notify. */
  private pushBreakpoints(file: string, key: string): void {
    this.saveBreakpoints()
    if (this.isActive()) void window.vidus?.debug.setBreakpoints(file, this.bpListFor(key))
    this.emit()
  }

  /** Structured breakpoint list (line + optional condition) for a normalized key. */
  private bpListFor(key: string): BreakpointSpec[] {
    const set = this.breakpoints.get(key) ?? new Set<number>()
    const cmap = this.conditions.get(key)
    return [...set]
      .sort((a, b) => a - b)
      .map((line) => {
        const condition = cmap?.get(line)
        return condition ? { line, condition } : { line }
      })
  }

  // ── exception breakpoints ──
  getExceptionMode(): ExceptionMode {
    return this.exceptionMode
  }
  setExceptionMode(mode: ExceptionMode): void {
    this.exceptionMode = mode
    this.saveExceptionMode()
    if (this.isActive()) void window.vidus?.debug.setPauseOnExceptions(mode)
    this.emit()
  }

  // ── controls ──
  async start(file: string, cwd: string, args: string[] = []): Promise<void> {
    const bp: Record<string, BreakpointSpec[]> = {}
    for (const key of this.breakpoints.keys()) bp[key] = this.bpListFor(key)
    this.output = []
    this.state = 'running'
    this.emit()
    const res = await window.vidus?.debug.start({ file, cwd, breakpoints: bp, args })
    if (res && !res.ok) {
      this.reset()
      this.emit()
    }
  }
  stop(): void {
    void window.vidus?.debug.stop()
    this.reset()
    this.emit()
  }
  continue(): void {
    void window.vidus?.debug.continue()
  }
  stepOver(): void {
    void window.vidus?.debug.stepOver()
  }
  stepInto(): void {
    void window.vidus?.debug.stepInto()
  }
  stepOut(): void {
    void window.vidus?.debug.stepOut()
  }
  getProperties(objectId: string): Promise<DebugVariable[]> {
    return window.vidus?.debug.getProperties(objectId) ?? Promise.resolve([])
  }
  evaluate(expr: string): Promise<string | null> {
    return window.vidus?.debug.evaluate(expr) ?? Promise.resolve(null)
  }

  private reset(): void {
    this.state = 'inactive'
    this.frames = []
    this.variables = []
    this.currentFile = ''
    this.currentLine = -1
    this.watchValues.clear()
  }

  private norm(p: string): string {
    return p.replace(/\\/g, '/').toLowerCase()
  }
  private samePath(a: string, b: string): boolean {
    return this.norm(a) === this.norm(b)
  }

  private loadBreakpoints(): void {
    try {
      const raw = localStorage.getItem(BP_KEY)
      const obj = raw ? (JSON.parse(raw) as Record<string, number[]>) : {}
      for (const [f, lines] of Object.entries(obj)) this.breakpoints.set(f, new Set(lines))
      const rawCond = localStorage.getItem(COND_KEY)
      const cond = rawCond ? (JSON.parse(rawCond) as Record<string, Record<string, string>>) : {}
      for (const [f, byLine] of Object.entries(cond)) {
        const cmap = new Map<number, string>()
        for (const [line, expr] of Object.entries(byLine)) cmap.set(Number(line), expr)
        if (cmap.size) this.conditions.set(f, cmap)
      }
    } catch {
      /* ignore */
    }
  }
  private saveBreakpoints(): void {
    try {
      const obj: Record<string, number[]> = {}
      for (const [f, lines] of this.breakpoints) obj[f] = [...lines]
      localStorage.setItem(BP_KEY, JSON.stringify(obj))
      const cond: Record<string, Record<string, string>> = {}
      for (const [f, cmap] of this.conditions) {
        if (!cmap.size) continue
        cond[f] = {}
        for (const [line, expr] of cmap) cond[f][line] = expr
      }
      localStorage.setItem(COND_KEY, JSON.stringify(cond))
    } catch {
      /* ignore */
    }
  }

  private loadExceptionMode(): void {
    const v = localStorage.getItem(EXC_KEY)
    if (v === 'none' || v === 'uncaught' || v === 'all') this.exceptionMode = v
  }
  private saveExceptionMode(): void {
    try {
      localStorage.setItem(EXC_KEY, this.exceptionMode)
    } catch {
      /* ignore */
    }
  }

  private loadWatches(): void {
    try {
      const raw = localStorage.getItem(WATCH_KEY)
      const arr = raw ? (JSON.parse(raw) as unknown) : []
      if (Array.isArray(arr)) this.watches = arr.filter((w): w is string => typeof w === 'string')
    } catch {
      /* ignore */
    }
  }
  private saveWatches(): void {
    try {
      localStorage.setItem(WATCH_KEY, JSON.stringify(this.watches))
    } catch {
      /* ignore */
    }
  }
}

export const debugService = new DebugService()
