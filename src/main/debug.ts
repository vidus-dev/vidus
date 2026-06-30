import { BrowserWindow, ipcMain } from 'electron'
import { spawn, type ChildProcess } from 'child_process'
import { pathToFileURL, fileURLToPath } from 'url'
import { WebSocket } from 'ws'

/**
 * A minimal Node.js debugger for the main process. Zero-install: it spawns the
 * user's script with `node --inspect-brk` and drives the built-in V8 Inspector
 * over the Chrome DevTools Protocol (CDP) — no external debug adapter needed.
 *
 * One session at a time. The renderer drives it over IPC and receives a stream of
 * `debug:event`s (output / paused / resumed / terminated). Breakpoints are owned
 * by the renderer and pushed down; everything degrades safely if `node` is absent.
 */

interface Session {
  proc: ChildProcess
  ws: WebSocket | null
  nextId: number
  pending: Map<number, { resolve: (v: CdpResult) => void; reject: (e: unknown) => void }>
  /** CDP scriptId → file path (from Debugger.scriptParsed). */
  scripts: Map<string, string>
  /** Desired breakpoints by file path → 0-based lines with optional conditions. */
  breakpoints: Map<string, Breakpoint[]>
  topFrameId: string | null
}

/** A breakpoint at a 0-based line, optionally conditional (a JS expression). */
interface Breakpoint {
  line: number
  condition?: string
}

type CdpResult = Record<string, unknown>

let session: Session | null = null
// Desired pause-on-exceptions mode; persists across sessions, applied on connect.
let exceptionMode: 'none' | 'uncaught' | 'all' = 'none'

function send(win: BrowserWindow | null, event: unknown): void {
  win?.webContents.send('debug:event', event)
}

// ── CDP transport ─────────────────────────────────────────────────────────────

function cdp(method: string, params: Record<string, unknown> = {}): Promise<CdpResult> {
  const s = session
  if (!s || !s.ws || s.ws.readyState !== WebSocket.OPEN) {
    return Promise.reject(new Error('no debug session'))
  }
  const id = ++s.nextId
  return new Promise((resolve, reject) => {
    s.pending.set(id, { resolve, reject })
    s.ws!.send(JSON.stringify({ id, method, params }))
  })
}

function onCdpMessage(getWindow: () => BrowserWindow | null, raw: string): void {
  const s = session
  if (!s) return
  let msg: Record<string, unknown>
  try {
    msg = JSON.parse(raw)
  } catch {
    return
  }

  if (typeof msg.id === 'number') {
    const p = s.pending.get(msg.id)
    if (p) {
      s.pending.delete(msg.id)
      if (msg.error) p.reject(msg.error)
      else p.resolve((msg.result as CdpResult) ?? {})
    }
    return
  }

  // CDP events
  const method = msg.method as string
  const params = (msg.params as Record<string, unknown>) ?? {}
  if (method === 'Debugger.scriptParsed') {
    const url = params.url as string
    const scriptId = params.scriptId as string
    if (url?.startsWith('file:')) {
      try {
        s.scripts.set(scriptId, fileURLToPath(url))
      } catch {
        /* ignore */
      }
    }
  } else if (method === 'Debugger.paused') {
    void handlePaused(getWindow, params)
  } else if (method === 'Debugger.resumed') {
    send(getWindow(), { type: 'resumed' })
  }
}

interface CdpCallFrame {
  callFrameId: string
  functionName: string
  location: { scriptId: string; lineNumber: number; columnNumber?: number }
  scopeChain: Array<{ type: string; object: { objectId?: string } }>
}

async function handlePaused(
  getWindow: () => BrowserWindow | null,
  params: Record<string, unknown>
): Promise<void> {
  const s = session
  if (!s) return
  const rawFrames = (params.callFrames as CdpCallFrame[]) ?? []
  const frames = rawFrames.map((f) => ({
    id: f.callFrameId,
    name: f.functionName || '(anonymous)',
    file: s.scripts.get(f.location.scriptId) ?? '',
    line: f.location.lineNumber,
    column: f.location.columnNumber ?? 0
  }))
  s.topFrameId = rawFrames[0]?.callFrameId ?? null

  // Eagerly fetch the top frame's local + closure scopes as variables.
  let variables: Array<{ name: string; value: string; type: string; objectId?: string }> = []
  const top = rawFrames[0]
  if (top) {
    const scope = top.scopeChain.find((sc) => sc.type === 'local') ?? top.scopeChain[0]
    if (scope?.object.objectId) {
      variables = await getProperties(scope.object.objectId)
    }
  }

  send(getWindow(), {
    type: 'paused',
    reason: (params.reason as string) ?? 'pause',
    frames,
    variables
  })
}

async function getProperties(
  objectId: string
): Promise<Array<{ name: string; value: string; type: string; objectId?: string }>> {
  try {
    const res = await cdp('Runtime.getProperties', { objectId, ownProperties: true })
    const props = (res.result as Array<Record<string, unknown>>) ?? []
    return props
      .filter((p) => p.value)
      .map((p) => {
        const v = p.value as {
          type: string
          description?: string
          value?: unknown
          objectId?: string
        }
        return {
          name: p.name as string,
          type: v.type,
          value: describeValue(v),
          objectId: v.objectId
        }
      })
      .slice(0, 200)
  } catch {
    return []
  }
}

function describeValue(v: {
  type: string
  description?: string
  value?: unknown
  objectId?: string
}): string {
  if (v.type === 'string') return JSON.stringify(v.value)
  if (v.value !== undefined) return String(v.value)
  return v.description ?? v.type
}

// ── Session lifecycle ─────────────────────────────────────────────────────────

/** Register one breakpoint (with optional condition) via CDP. */
async function setBreakpointByUrl(file: string, bp: Breakpoint): Promise<void> {
  const params: Record<string, unknown> = {
    url: pathToFileURL(file).href,
    lineNumber: bp.line,
    columnNumber: 0
  }
  if (bp.condition) params.condition = bp.condition
  try {
    await cdp('Debugger.setBreakpointByUrl', params)
  } catch {
    /* ignore individual failures */
  }
}

async function applyBreakpoints(): Promise<void> {
  const s = session
  if (!s) return
  // Naive but correct: re-set everything. (V8 keeps prior ids; for simplicity we
  // rely on a fresh setBreakpointByUrl per desired line each apply.)
  for (const [file, list] of s.breakpoints) {
    for (const bp of list) await setBreakpointByUrl(file, bp)
  }
}

function connect(getWindow: () => BrowserWindow | null, wsUrl: string): void {
  const s = session
  if (!s) return
  const ws = new WebSocket(wsUrl, { perMessageDeflate: false, maxPayload: 256 * 1024 * 1024 })
  s.ws = ws

  ws.on('message', (data) => onCdpMessage(getWindow, data.toString()))
  ws.on('error', (err) => send(getWindow(), { type: 'error', message: String(err) }))
  ws.on('open', () => {
    void (async () => {
      try {
        await cdp('Runtime.enable')
        await cdp('Debugger.enable')
        await cdp('Debugger.setPauseOnExceptions', { state: exceptionMode })
        await applyBreakpoints()
        send(getWindow(), { type: 'started' })
        // Let the script run; it will stop at break-on-entry or the first breakpoint.
        await cdp('Runtime.runIfWaitingForDebugger')
      } catch (err) {
        send(getWindow(), { type: 'error', message: String(err) })
      }
    })()
  })
}

function startSession(
  getWindow: () => BrowserWindow | null,
  payload: {
    file: string
    cwd: string
    breakpoints: Record<string, Breakpoint[]>
    args?: string[]
  }
): { ok: boolean; error?: string } {
  stopSession() // only one at a time

  let proc: ChildProcess
  try {
    // No shell: `node` resolves to node.exe on PATH directly, and avoiding the
    // shell means file paths with spaces are passed safely as one argv entry.
    proc = spawn('node', ['--inspect-brk=0', payload.file, ...(payload.args ?? [])], {
      cwd: payload.cwd,
      stdio: ['ignore', 'pipe', 'pipe']
    })
  } catch (err) {
    return { ok: false, error: String(err) }
  }

  const bp = new Map<string, Breakpoint[]>()
  for (const [file, list] of Object.entries(payload.breakpoints)) bp.set(file, list)

  session = {
    proc,
    ws: null,
    nextId: 0,
    pending: new Map(),
    scripts: new Map(),
    breakpoints: bp,
    topFrameId: null
  }

  let connected = false
  proc.stdout?.on('data', (d: Buffer) =>
    send(getWindow(), { type: 'output', category: 'stdout', text: d.toString() })
  )
  proc.stderr?.on('data', (d: Buffer) => {
    const text = d.toString()
    // The inspector prints its ws URL to stderr — grab it, don't show it.
    const m = text.match(/ws:\/\/[^\s]+/)
    if (m && !connected) {
      connected = true
      connect(getWindow, m[0])
    }
    const noise = /Debugger (listening|attached|ending)|For help, see|DevTools listening/
    if (!noise.test(text)) {
      send(getWindow(), { type: 'output', category: 'stderr', text })
    }
  })
  proc.on('error', (err) =>
    send(getWindow(), { type: 'error', message: `Could not start node: ${err.message}` })
  )
  proc.on('exit', (code) => {
    send(getWindow(), { type: 'terminated', code: code ?? 0 })
    if (session?.proc === proc) session = null
  })

  return { ok: true }
}

function stopSession(): void {
  const s = session
  if (!s) return
  try {
    s.ws?.close()
  } catch {
    /* ignore */
  }
  try {
    s.proc.kill()
  } catch {
    /* ignore */
  }
  session = null
}

// ── IPC ────────────────────────────────────────────────────────────────────────

export function registerDebug(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle('debug:start', (_e, payload) => startSession(getWindow, payload))
  ipcMain.handle('debug:stop', () => stopSession())

  ipcMain.handle('debug:continue', () => cdp('Debugger.resume').catch(() => {}))
  ipcMain.handle('debug:stepOver', () => cdp('Debugger.stepOver').catch(() => {}))
  ipcMain.handle('debug:stepInto', () => cdp('Debugger.stepInto').catch(() => {}))
  ipcMain.handle('debug:stepOut', () => cdp('Debugger.stepOut').catch(() => {}))
  ipcMain.handle('debug:pause', () => cdp('Debugger.pause').catch(() => {}))

  ipcMain.handle(
    'debug:setBreakpoints',
    async (_e, { file, breakpoints }: { file: string; breakpoints: Breakpoint[] }) => {
      if (!session) return
      session.breakpoints.set(file, breakpoints)
      // Re-apply just this file's breakpoints live.
      for (const bp of breakpoints) await setBreakpointByUrl(file, bp)
    }
  )

  ipcMain.handle(
    'debug:setPauseOnExceptions',
    (_e, { state }: { state: 'none' | 'uncaught' | 'all' }) => {
      exceptionMode = state
      return cdp('Debugger.setPauseOnExceptions', { state }).catch(() => {})
    }
  )

  ipcMain.handle('debug:getProperties', (_e, { objectId }: { objectId: string }) =>
    getProperties(objectId)
  )

  ipcMain.handle('debug:evaluate', async (_e, { expression }: { expression: string }) => {
    if (!session?.topFrameId) return null
    try {
      const res = await cdp('Debugger.evaluateOnCallFrame', {
        callFrameId: session.topFrameId,
        expression,
        returnByValue: false,
        generatePreview: true
      })
      const r = res.result as { type: string; description?: string; value?: unknown }
      return describeValue(r)
    } catch (err) {
      return String(err)
    }
  })
}
