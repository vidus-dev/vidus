import { BrowserWindow, ipcMain } from 'electron'
import { spawn, type ChildProcess } from 'child_process'
import { pathToFileURL, fileURLToPath } from 'url'

/**
 * A minimal LSP client running in the main process. It spawns language servers
 * (e.g. typescript-language-server) over stdio, speaks JSON-RPC, and exposes
 * diagnostics / completion / hover to the renderer. Everything degrades safely:
 * if a server isn't installed, the editor just works without it.
 */

interface Server {
  proc: ChildProcess
  buffer: Buffer
  nextId: number
  pending: Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>
  ready: boolean
  /** The `servers` map key, for cleanup. */
  key: string
  /** Open document uris this server is serving. */
  openDocs: Set<string>
  /** Pending idle-shutdown timer (set when no docs are open). */
  idleTimer: ReturnType<typeof setTimeout> | null
}

/** Shut an idle server down after this long with no open documents. */
const IDLE_SHUTDOWN_MS = 5 * 60_000

// languageId → how to launch its server. The user installs these globally.
const SERVERS: Record<string, { cmd: string; args: string[] }> = {
  typescript: { cmd: 'typescript-language-server', args: ['--stdio'] },
  typescriptreact: { cmd: 'typescript-language-server', args: ['--stdio'] },
  javascript: { cmd: 'typescript-language-server', args: ['--stdio'] },
  javascriptreact: { cmd: 'typescript-language-server', args: ['--stdio'] },
  python: { cmd: 'pyright-langserver', args: ['--stdio'] }
}

const CAPABILITIES = {
  textDocument: {
    synchronization: { dynamicRegistration: false, didSave: false },
    completion: { completionItem: { snippetSupport: false }, contextSupport: true },
    hover: { contentFormat: ['plaintext', 'markdown'] },
    publishDiagnostics: { relatedInformation: false },
    definition: { dynamicRegistration: false, linkSupport: true },
    references: { dynamicRegistration: false },
    signatureHelp: {
      dynamicRegistration: false,
      signatureInformation: { parameterInformation: { labelOffsetSupport: true } }
    },
    rename: { dynamicRegistration: false, prepareSupport: false },
    formatting: { dynamicRegistration: false }
  },
  workspace: { configuration: true, workspaceFolders: true }
}

const servers = new Map<string, Promise<Server | null>>()
const docToServer = new Map<string, Server>()

// User-supplied server overrides (languageId → launch command), set from the
// renderer via `lsp:setServers` (read from a workspace's vidus.lsp.json).
let userServers: Record<string, { cmd: string; args: string[] }> = {}

/** The launch config for a language: a user override wins over the built-in default. */
function serverConfigFor(languageId: string): { cmd: string; args: string[] } | undefined {
  return userServers[languageId] ?? SERVERS[languageId]
}

function serverKey(cmd: string, root: string): string {
  return `${cmd}|${root}`
}

/** Cancel a pending idle-shutdown (a document just opened on this server). */
function cancelIdleShutdown(server: Server): void {
  if (server.idleTimer) {
    clearTimeout(server.idleTimer)
    server.idleTimer = null
  }
}

/** Schedule shutdown of a server that now has no open documents. */
function scheduleIdleShutdown(server: Server): void {
  cancelIdleShutdown(server)
  server.idleTimer = setTimeout(() => {
    try {
      server.proc.kill() // the 'exit' handler clears the maps
    } catch {
      /* already gone */
    }
  }, IDLE_SHUTDOWN_MS)
}

function frame(msg: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(msg), 'utf8')
  return Buffer.concat([Buffer.from(`Content-Length: ${json.length}\r\n\r\n`, 'ascii'), json])
}

function write(server: Server, msg: unknown): void {
  try {
    server.proc.stdin?.write(frame(msg))
  } catch {
    /* server gone */
  }
}

function notify(server: Server, method: string, params: unknown): void {
  write(server, { jsonrpc: '2.0', method, params })
}

function request(
  server: Server,
  method: string,
  params: unknown,
  timeoutMs = 10000
): Promise<unknown> {
  const id = ++server.nextId
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      server.pending.delete(id)
      reject(new Error('LSP request timed out'))
    }, timeoutMs)
    server.pending.set(id, {
      resolve: (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      reject: (e) => {
        clearTimeout(timer)
        reject(e)
      }
    })
    write(server, { jsonrpc: '2.0', id, method, params })
  })
}

function onData(server: Server, chunk: Buffer, getWindow: () => BrowserWindow | null): void {
  server.buffer = Buffer.concat([server.buffer, chunk])
  for (;;) {
    const headerEnd = server.buffer.indexOf('\r\n\r\n')
    if (headerEnd === -1) break
    const header = server.buffer.subarray(0, headerEnd).toString('ascii')
    const match = header.match(/Content-Length:\s*(\d+)/i)
    if (!match) {
      server.buffer = server.buffer.subarray(headerEnd + 4)
      continue
    }
    const len = parseInt(match[1], 10)
    const bodyStart = headerEnd + 4
    if (server.buffer.length < bodyStart + len) break
    const body = server.buffer.subarray(bodyStart, bodyStart + len).toString('utf8')
    server.buffer = server.buffer.subarray(bodyStart + len)
    try {
      dispatch(server, JSON.parse(body), getWindow)
    } catch {
      /* malformed message — skip */
    }
  }
}

function dispatch(
  server: Server,
  msg: Record<string, unknown>,
  getWindow: () => BrowserWindow | null
): void {
  if ('id' in msg && ('result' in msg || 'error' in msg)) {
    const p = server.pending.get(msg.id as number)
    if (p) {
      server.pending.delete(msg.id as number)
      if (msg.error) p.reject(msg.error)
      else p.resolve(msg.result)
    }
    return
  }
  if (typeof msg.method === 'string') {
    if ('id' in msg) {
      // server → client request: respond so the server doesn't block
      let result: unknown = null
      if (msg.method === 'workspace/configuration') {
        const items = (msg.params as { items?: unknown[] })?.items ?? []
        result = items.map(() => null)
      }
      write(server, { jsonrpc: '2.0', id: msg.id, result })
      return
    }
    if (msg.method === 'textDocument/publishDiagnostics') {
      getWindow()?.webContents.send('lsp:diagnostics', msg.params)
    }
  }
}

function startServer(
  languageId: string,
  root: string,
  getWindow: () => BrowserWindow | null
): Promise<Server | null> {
  const cfg = serverConfigFor(languageId)
  if (!cfg) return Promise.resolve(null)

  let proc: ChildProcess
  try {
    proc = spawn(cfg.cmd, cfg.args, {
      cwd: root,
      shell: process.platform === 'win32', // resolve .cmd shims on Windows
      stdio: ['pipe', 'pipe', 'pipe']
    })
  } catch {
    return Promise.resolve(null)
  }

  const server: Server = {
    proc,
    buffer: Buffer.alloc(0),
    nextId: 0,
    pending: new Map(),
    ready: false,
    key: serverKey(cfg.cmd, root),
    openDocs: new Set(),
    idleTimer: null
  }
  let failed = false
  proc.on('error', () => {
    failed = true
  })
  proc.stdout?.on('data', (d: Buffer) => onData(server, d, getWindow))
  proc.on('exit', () => {
    for (const [k, v] of servers) void v.then((s) => s === server && servers.delete(k))
    for (const [uri, s] of docToServer) if (s === server) docToServer.delete(uri)
  })

  const rootUri = pathToFileURL(root).href
  return request(
    server,
    'initialize',
    {
      processId: process.pid,
      rootUri,
      workspaceFolders: [{ uri: rootUri, name: 'workspace' }],
      capabilities: CAPABILITIES,
      initializationOptions: {}
    },
    9000
  )
    .then(() => {
      if (failed) return null
      notify(server, 'initialized', {})
      server.ready = true
      return server
    })
    .catch(() => {
      try {
        proc.kill()
      } catch {
        /* ignore */
      }
      return null
    })
}

function getServer(
  languageId: string,
  root: string,
  getWindow: () => BrowserWindow | null
): Promise<Server | null> {
  const cfg = serverConfigFor(languageId)
  if (!cfg) return Promise.resolve(null)
  const key = serverKey(cfg.cmd, root)
  let existing = servers.get(key)
  if (!existing) {
    existing = startServer(languageId, root, getWindow)
    servers.set(key, existing)
  }
  return existing
}

// ── result mappers ──────────────────────────────────────────────────────────

const KIND_NAMES: Record<number, string> = {
  5: 'word', // Field
  6: 'word', // Variable
  2: 'function',
  3: 'function', // Function
  4: 'function', // Constructor
  7: 'type', // Class
  8: 'type', // Interface
  13: 'type', // Enum
  14: 'keyword',
  21: 'constant',
  20: 'constant' // EnumMember
}

interface LspCompletionItem {
  label: string
  kind?: number
  insertText?: string
  textEdit?: { newText?: string }
}

function mapCompletions(result: unknown): { label: string; kind: string; insertText: string }[] {
  const raw = Array.isArray(result)
    ? result
    : ((result as { items?: LspCompletionItem[] })?.items ?? [])
  return (raw as LspCompletionItem[]).slice(0, 100).map((it) => ({
    label: it.label,
    kind: (it.kind && KIND_NAMES[it.kind]) || 'word',
    insertText: it.textEdit?.newText ?? it.insertText ?? it.label
  }))
}

function mapHover(result: unknown): string | null {
  const contents = (result as { contents?: unknown })?.contents
  if (!contents) return null
  const extract = (c: unknown): string => {
    if (typeof c === 'string') return c
    if (Array.isArray(c)) return c.map(extract).join('\n')
    const v = (c as { value?: string }).value
    return typeof v === 'string' ? v : ''
  }
  return extract(contents).trim() || null
}

interface LspRange {
  start: { line: number; character: number }
  end: { line: number; character: number }
}

/** A definition/declaration result → the first target location, as a path + position. */
function mapDefinition(result: unknown): { path: string; line: number; character: number } | null {
  const first = Array.isArray(result) ? result[0] : result
  if (!first || typeof first !== 'object') return null
  const loc = first as {
    uri?: string
    range?: LspRange
    targetUri?: string
    targetSelectionRange?: LspRange
    targetRange?: LspRange
  }
  const uri = loc.uri ?? loc.targetUri
  const range = loc.range ?? loc.targetSelectionRange ?? loc.targetRange
  if (!uri || !range) return null
  try {
    return { path: fileURLToPath(uri), line: range.start.line, character: range.start.character }
  } catch {
    return null
  }
}

/** A references result → a flat list of locations as path + position. */
function mapReferences(result: unknown): { path: string; line: number; character: number }[] {
  if (!Array.isArray(result)) return []
  const out: { path: string; line: number; character: number }[] = []
  for (const item of result) {
    const loc = item as { uri?: string; range?: LspRange }
    if (!loc?.uri || !loc.range) continue
    try {
      out.push({
        path: fileURLToPath(loc.uri),
        line: loc.range.start.line,
        character: loc.range.start.character
      })
    } catch {
      /* non-file uri — skip */
    }
  }
  return out
}

interface SignatureHelpResult {
  signatures: { label: string; parameters: { label: string }[] }[]
  activeSignature: number
  activeParameter: number
}

/**
 * A signatureHelp result → a renderable structure with parameter labels resolved
 * to plain strings (LSP allows them as `[start, end]` offsets into the signature
 * label, which we slice here so the renderer only deals with strings).
 */
function mapSignatureHelp(result: unknown): SignatureHelpResult | null {
  const r = result as {
    signatures?: Array<{ label?: unknown; parameters?: Array<{ label?: unknown }> }>
    activeSignature?: unknown
    activeParameter?: unknown
  }
  if (!r || !Array.isArray(r.signatures) || r.signatures.length === 0) return null
  const signatures = r.signatures.map((s) => {
    const label = typeof s.label === 'string' ? s.label : ''
    const params = Array.isArray(s.parameters) ? s.parameters : []
    return {
      label,
      parameters: params.map((p) => {
        let plabel = ''
        if (typeof p.label === 'string') plabel = p.label
        else if (Array.isArray(p.label) && p.label.length === 2)
          plabel = label.slice(p.label[0] as number, p.label[1] as number)
        return { label: plabel }
      })
    }
  })
  return {
    signatures,
    activeSignature: typeof r.activeSignature === 'number' ? r.activeSignature : 0,
    activeParameter: typeof r.activeParameter === 'number' ? r.activeParameter : 0
  }
}

interface RawTextEdit {
  range: LspRange
  newText: string
}

/** A WorkspaceEdit → a flat list of per-file edits (paths, not URIs). */
function mapWorkspaceEdit(result: unknown): { path: string; edits: RawTextEdit[] }[] | null {
  const we = result as {
    changes?: Record<string, RawTextEdit[]>
    documentChanges?: Array<{ textDocument?: { uri?: string }; edits?: RawTextEdit[] }>
  }
  if (!we || typeof we !== 'object') return null
  const out: { path: string; edits: RawTextEdit[] }[] = []
  const add = (uri: string | undefined, edits: RawTextEdit[] | undefined): void => {
    if (!uri || !edits?.length) return
    try {
      out.push({ path: fileURLToPath(uri), edits })
    } catch {
      /* non-file uri — skip */
    }
  }
  if (we.changes) for (const [uri, edits] of Object.entries(we.changes)) add(uri, edits)
  if (Array.isArray(we.documentChanges))
    for (const dc of we.documentChanges) add(dc.textDocument?.uri, dc.edits)
  return out.length ? out : null
}

// ── IPC ──────────────────────────────────────────────────────────────────────

export function registerLsp(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle(
    'lsp:didOpen',
    async (
      _e,
      {
        uri,
        languageId,
        root,
        version,
        text
      }: { uri: string; languageId: string; root: string; version: number; text: string }
    ) => {
      const server = await getServer(languageId, root, getWindow)
      if (!server) return { available: false }
      docToServer.set(uri, server)
      server.openDocs.add(uri)
      cancelIdleShutdown(server)
      notify(server, 'textDocument/didOpen', {
        textDocument: { uri, languageId, version, text }
      })
      return { available: true }
    }
  )

  ipcMain.handle(
    'lsp:didChange',
    (_e, { uri, version, text }: { uri: string; version: number; text: string }) => {
      const server = docToServer.get(uri)
      if (server) {
        notify(server, 'textDocument/didChange', {
          textDocument: { uri, version },
          contentChanges: [{ text }]
        })
      }
    }
  )

  ipcMain.handle('lsp:didClose', (_e, { uri }: { uri: string }) => {
    const server = docToServer.get(uri)
    if (server) {
      notify(server, 'textDocument/didClose', { textDocument: { uri } })
      server.openDocs.delete(uri)
      if (server.openDocs.size === 0) scheduleIdleShutdown(server)
    }
    docToServer.delete(uri)
  })

  // Configure server launch commands (languageId → { cmd, args }) from the
  // renderer (read from a workspace's vidus.lsp.json). Affects future launches.
  ipcMain.handle(
    'lsp:setServers',
    (_e, overrides: Record<string, { cmd: string; args: string[] }>) => {
      userServers = overrides ?? {}
    }
  )

  ipcMain.handle(
    'lsp:completion',
    async (_e, { uri, line, character }: { uri: string; line: number; character: number }) => {
      const server = docToServer.get(uri)
      if (!server) return []
      try {
        const result = await request(server, 'textDocument/completion', {
          textDocument: { uri },
          position: { line, character }
        })
        return mapCompletions(result)
      } catch {
        return []
      }
    }
  )

  ipcMain.handle(
    'lsp:hover',
    async (_e, { uri, line, character }: { uri: string; line: number; character: number }) => {
      const server = docToServer.get(uri)
      if (!server) return null
      try {
        const result = await request(server, 'textDocument/hover', {
          textDocument: { uri },
          position: { line, character }
        })
        return mapHover(result)
      } catch {
        return null
      }
    }
  )

  ipcMain.handle(
    'lsp:definition',
    async (_e, { uri, line, character }: { uri: string; line: number; character: number }) => {
      const server = docToServer.get(uri)
      if (!server) return null
      try {
        const result = await request(server, 'textDocument/definition', {
          textDocument: { uri },
          position: { line, character }
        })
        return mapDefinition(result)
      } catch {
        return null
      }
    }
  )

  ipcMain.handle(
    'lsp:signatureHelp',
    async (_e, { uri, line, character }: { uri: string; line: number; character: number }) => {
      const server = docToServer.get(uri)
      if (!server) return null
      try {
        const result = await request(server, 'textDocument/signatureHelp', {
          textDocument: { uri },
          position: { line, character }
        })
        return mapSignatureHelp(result)
      } catch {
        return null
      }
    }
  )

  ipcMain.handle(
    'lsp:references',
    async (_e, { uri, line, character }: { uri: string; line: number; character: number }) => {
      const server = docToServer.get(uri)
      if (!server) return []
      try {
        const result = await request(server, 'textDocument/references', {
          textDocument: { uri },
          position: { line, character },
          context: { includeDeclaration: true }
        })
        return mapReferences(result)
      } catch {
        return []
      }
    }
  )

  ipcMain.handle(
    'lsp:rename',
    async (
      _e,
      {
        uri,
        line,
        character,
        newName
      }: { uri: string; line: number; character: number; newName: string }
    ) => {
      const server = docToServer.get(uri)
      if (!server) return null
      try {
        const result = await request(server, 'textDocument/rename', {
          textDocument: { uri },
          position: { line, character },
          newName
        })
        return mapWorkspaceEdit(result)
      } catch {
        return null
      }
    }
  )

  ipcMain.handle('lsp:format', async (_e, { uri, tabSize }: { uri: string; tabSize?: number }) => {
    const server = docToServer.get(uri)
    if (!server) return []
    try {
      const result = await request(server, 'textDocument/formatting', {
        textDocument: { uri },
        options: { tabSize: tabSize ?? 2, insertSpaces: true }
      })
      return Array.isArray(result) ? result : []
    } catch {
      return []
    }
  })
}
