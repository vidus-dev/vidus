import { app, BrowserWindow, ipcMain, safeStorage } from 'electron'
import { mkdir, readdir, readFile, stat, writeFile } from 'fs/promises'
import { exec } from 'child_process'
import { promisify } from 'util'
import { join, resolve, relative, isAbsolute, dirname } from 'path'

const execAsync = promisify(exec)
import { AnthropicProvider } from './providers/anthropic'
import { OpenAICompatibleProvider } from './providers/openai'
import {
  SYSTEM,
  type AgentEvent,
  type ModelProvider,
  type NeutralTool,
  type ProviderContext
} from './providers/types'

/**
 * The Vidus agent — a provider-agnostic tool-use loop running in the MAIN
 * process (so it can touch the filesystem). It streams events to the renderer's
 * agent panel and gates every file-mutating tool behind a user approval.
 *
 * Backends (Claude / OpenAI / Ollama / custom) are pluggable; the tools and
 * approval flow are identical across them.
 */

// ── Provider catalog ───────────────────────────────────────────────────────────

interface ProviderInfo {
  id: string
  label: string
  kind: 'anthropic' | 'openai'
  needsKey: boolean
  defaultModel: string
  baseURL: string
}

const PROVIDERS: Record<string, ProviderInfo> = {
  anthropic: {
    id: 'anthropic',
    label: 'Claude (Anthropic)',
    kind: 'anthropic',
    needsKey: true,
    defaultModel: 'claude-opus-4-8',
    baseURL: ''
  },
  openai: {
    id: 'openai',
    label: 'OpenAI (GPT)',
    kind: 'openai',
    needsKey: true,
    defaultModel: 'gpt-4o',
    baseURL: 'https://api.openai.com/v1'
  },
  ollama: {
    id: 'ollama',
    label: 'Local (Ollama)',
    kind: 'openai',
    needsKey: false,
    defaultModel: 'llama3.1',
    baseURL: 'http://localhost:11434/v1'
  },
  custom: {
    id: 'custom',
    label: 'Custom (OpenAI-compatible)',
    kind: 'openai',
    needsKey: true,
    defaultModel: '',
    baseURL: ''
  }
}

interface AgentConfig {
  providerId: string
  model: string
  baseURL: string
}

const DEFAULT_CONFIG: AgentConfig = {
  providerId: 'anthropic',
  model: 'claude-opus-4-8',
  baseURL: ''
}

// ── Config + key storage ───────────────────────────────────────────────────────

const configFile = (): string => join(app.getPath('userData'), 'agent-config.json')
const keysFile = (): string => join(app.getPath('userData'), 'agent-keys.bin')

async function loadConfig(): Promise<AgentConfig> {
  try {
    const raw = await readFile(configFile(), 'utf8')
    return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<AgentConfig>) }
  } catch {
    return { ...DEFAULT_CONFIG }
  }
}

async function saveConfig(config: AgentConfig): Promise<void> {
  await writeFile(configFile(), JSON.stringify(config), 'utf8')
}

async function loadKeys(): Promise<Record<string, string>> {
  try {
    const buf = await readFile(keysFile())
    const json = safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(buf)
      : buf.toString('utf8')
    return JSON.parse(json) as Record<string, string>
  } catch {
    return {}
  }
}

async function saveKeys(keys: Record<string, string>): Promise<void> {
  const json = JSON.stringify(keys)
  const data = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(json)
    : Buffer.from(json, 'utf8')
  await writeFile(keysFile(), data)
}

// ── Tools (neutral; providers map to their own format) ──────────────────────────

const TOOLS: NeutralTool[] = [
  {
    name: 'read_file',
    description: 'Read a UTF-8 text file from the workspace. Returns its contents.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Path relative to the workspace root' } },
      required: ['path']
    }
  },
  {
    name: 'list_dir',
    description: 'List the entries (files and folders) of a directory in the workspace.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Directory path relative to root (use "." for the root)'
        }
      },
      required: ['path']
    }
  },
  {
    name: 'search',
    description:
      'Search the workspace for a literal text string. Returns matching file:line entries.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'The literal text to search for' } },
      required: ['query']
    }
  },
  {
    name: 'write_file',
    description: 'Create or overwrite a file with the given content. Requires user approval.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path relative to the workspace root' },
        content: { type: 'string', description: 'The full new file content' }
      },
      required: ['path', 'content']
    }
  },
  {
    name: 'edit_file',
    description:
      'Replace the first exact occurrence of old_string with new_string in a file. Requires user approval. Include enough surrounding context to make old_string unique.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path relative to the workspace root' },
        old_string: { type: 'string', description: 'Exact text to find' },
        new_string: { type: 'string', description: 'Text to replace it with' }
      },
      required: ['path', 'old_string', 'new_string']
    }
  },
  {
    name: 'run_terminal',
    description:
      'Run a shell command in the workspace root and return its combined output. Requires user approval. Use for builds, tests, git, package managers, etc.',
    parameters: {
      type: 'object',
      properties: { command: { type: 'string', description: 'The shell command to run' } },
      required: ['command']
    }
  }
]

const APPROVAL_TOOLS = new Set(['write_file', 'edit_file', 'run_terminal'])
const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', 'out', 'build', '.next', '.cache'])

function resolveInRoot(root: string, p: string): string {
  if (!root) throw new Error('No workspace folder is open. Ask the user to open a folder first.')
  const abs = resolve(root, p)
  const rel = relative(root, abs)
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('Path escapes the workspace')
  return abs
}

async function execTool(
  name: string,
  input: Record<string, unknown>,
  root: string
): Promise<string> {
  switch (name) {
    case 'read_file': {
      const text = await readFile(resolveInRoot(root, String(input.path)), 'utf8')
      return text.length > 60000 ? `${text.slice(0, 60000)}\n…[truncated]` : text
    }
    case 'list_dir': {
      const entries = await readdir(resolveInRoot(root, String(input.path)), {
        withFileTypes: true
      })
      return (
        entries
          .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
          .sort()
          .join('\n') || '(empty)'
      )
    }
    case 'search': {
      const hits: string[] = []
      await walk(root, root, String(input.query), hits)
      return hits.length ? hits.slice(0, 80).join('\n') : 'No matches.'
    }
    case 'write_file': {
      const abs = resolveInRoot(root, String(input.path))
      await mkdir(dirname(abs), { recursive: true })
      await writeFile(abs, String(input.content), 'utf8')
      return `Wrote ${input.path}`
    }
    case 'edit_file': {
      const abs = resolveInRoot(root, String(input.path))
      const text = await readFile(abs, 'utf8')
      const oldStr = String(input.old_string)
      const idx = text.indexOf(oldStr)
      if (idx === -1) return `Error: old_string not found in ${input.path}`
      await writeFile(
        abs,
        text.slice(0, idx) + String(input.new_string) + text.slice(idx + oldStr.length),
        'utf8'
      )
      return `Edited ${input.path}`
    }
    case 'run_terminal': {
      if (!root) throw new Error('No workspace folder is open.')
      try {
        const { stdout, stderr } = await execAsync(String(input.command), {
          cwd: root,
          timeout: 120000,
          maxBuffer: 2_000_000,
          windowsHide: true
        })
        const out = `${stdout}${stderr}`.trim()
        return out.length > 30000 ? `${out.slice(0, 30000)}\n…[truncated]` : out || '(no output)'
      } catch (err) {
        const e = err as { stdout?: string; stderr?: string; code?: number; message?: string }
        const out = `${e.stdout ?? ''}${e.stderr ?? ''}`.trim()
        return `${out}\n[exit code ${e.code ?? 'error'}: ${e.message ?? ''}]`.trim()
      }
    }
    default:
      return `Unknown tool: ${name}`
  }
}

async function walk(root: string, dir: string, query: string, hits: string[]): Promise<void> {
  if (hits.length >= 80) return
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    if (hits.length >= 80) return
    const abs = join(dir, e.name)
    if (e.isDirectory()) {
      if (!IGNORE_DIRS.has(e.name)) await walk(root, abs, query, hits)
    } else {
      try {
        if ((await stat(abs)).size > 1_000_000) continue
        const lines = (await readFile(abs, 'utf8')).split('\n')
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].includes(query)) {
            hits.push(`${relative(root, abs)}:${i + 1}: ${lines[i].trim().slice(0, 200)}`)
            if (hits.length >= 80) return
          }
        }
      } catch {
        // binary / unreadable — skip
      }
    }
  }
}

// ── Runtime ────────────────────────────────────────────────────────────────────

const pendingApprovals = new Map<string, (allow: boolean) => void>()
let provider: ModelProvider | null = null
let providerSig = ''
let running = false
let currentAbort: AbortController | null = null

/** Deny every pending approval so a paused tool loop unblocks instead of hanging. */
function cancelPending(): void {
  for (const resolve of pendingApprovals.values()) resolve(false)
  pendingApprovals.clear()
}

/** Abort an in-flight turn (network + pending approvals). */
function stopAgent(): void {
  currentAbort?.abort()
  cancelPending()
}

function buildProvider(config: AgentConfig, key: string): ModelProvider {
  const info = PROVIDERS[config.providerId] ?? PROVIDERS.anthropic
  if (info.kind === 'anthropic') return new AnthropicProvider(config.model, key)
  const baseURL = config.baseURL || info.baseURL
  return new OpenAICompatibleProvider(config.model, key, baseURL)
}

function waitApproval(id: string): Promise<boolean> {
  return new Promise((res) => pendingApprovals.set(id, res))
}

async function runTurn(
  text: string,
  root: string,
  getWindow: () => BrowserWindow | null
): Promise<void> {
  if (running) throw new Error('The agent is already working — please wait.')

  const config = await loadConfig()
  const info = PROVIDERS[config.providerId] ?? PROVIDERS.anthropic
  const key = (await loadKeys())[config.providerId] ?? ''
  if (info.needsKey && !key) throw new Error(`No API key set for ${info.label}.`)

  // Reuse the provider (and its history) unless the configuration changed.
  const sig = `${config.providerId}|${config.model}|${config.baseURL}|${key ? '1' : '0'}`
  if (!provider || sig !== providerSig) {
    provider = buildProvider(config, key)
    providerSig = sig
  }

  running = true
  const abort = new AbortController()
  currentAbort = abort
  const emit = (ev: AgentEvent): void => {
    getWindow()?.webContents.send('agent:event', ev)
  }

  const ctx: ProviderContext = {
    tools: TOOLS,
    system: SYSTEM,
    signal: abort.signal,
    emit,
    executeTool: async (id, name, input) => {
      const needsApproval = APPROVAL_TOOLS.has(name)
      emit({ type: 'tool', id, name, input, needsApproval })
      let allowed = true
      if (needsApproval) allowed = await waitApproval(id)
      if (!allowed) {
        emit({ type: 'tool-result', id, ok: false })
        return { content: 'The user denied this action.', isError: true }
      }
      try {
        const content = await execTool(name, input, root)
        emit({ type: 'tool-result', id, ok: true })
        return { content, isError: false }
      } catch (err) {
        emit({ type: 'tool-result', id, ok: false })
        return { content: err instanceof Error ? err.message : String(err), isError: true }
      }
    }
  }

  try {
    await provider.runTurn(text, ctx)
  } catch (err) {
    // A user-initiated Stop surfaces as an abort — end the turn quietly.
    if (abort.signal.aborted) {
      emit({ type: 'done' })
      return
    }
    emit({ type: 'error', message: err instanceof Error ? err.message : String(err) })
    throw err
  } finally {
    running = false
    currentAbort = null
    cancelPending()
  }
}

// ── IPC ────────────────────────────────────────────────────────────────────────

export function registerAgent(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle('agent:listProviders', () =>
    Object.values(PROVIDERS).map(({ id, label, needsKey, defaultModel, baseURL }) => ({
      id,
      label,
      needsKey,
      defaultModel,
      baseURL
    }))
  )

  ipcMain.handle('agent:getConfig', async () => {
    const config = await loadConfig()
    const keys = await loadKeys()
    return { ...config, hasKey: Boolean(keys[config.providerId]) }
  })

  ipcMain.handle(
    'agent:setConfig',
    async (
      _e,
      payload: { providerId: string; model: string; baseURL: string; apiKey?: string }
    ) => {
      await saveConfig({
        providerId: payload.providerId,
        model: payload.model,
        baseURL: payload.baseURL
      })
      // True when a key was just persisted without OS-level encryption (e.g. Linux
      // without a keyring) — the renderer surfaces this so the user isn't surprised.
      let insecureKey = false
      if (payload.apiKey) {
        const keys = await loadKeys()
        keys[payload.providerId] = payload.apiKey
        await saveKeys(keys)
        insecureKey = !safeStorage.isEncryptionAvailable()
      }
      provider = null // force rebuild on next send
      stopAgent() // don't leave a turn wedged against the old config
      return { ok: true, insecureKey }
    }
  )

  ipcMain.handle('agent:reset', () => {
    stopAgent()
    provider?.reset()
    return true
  })

  ipcMain.handle('agent:stop', () => {
    stopAgent()
    return true
  })

  ipcMain.handle('agent:approve', (_e, { id, allow }: { id: string; allow: boolean }) => {
    const resolver = pendingApprovals.get(id)
    if (resolver) {
      pendingApprovals.delete(id)
      resolver(allow)
    }
  })

  ipcMain.handle('agent:send', (_e, { text, root }: { text: string; root: string }) =>
    runTurn(text, root, getWindow)
  )
}
