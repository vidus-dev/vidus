/// <reference types="vite/client" />

interface VidusFsEntry {
  name: string
  path: string
  isDir: boolean
}

interface VidusProviderInfo {
  id: string
  label: string
  needsKey: boolean
  defaultModel: string
  baseURL: string
}

interface VidusAgentConfig {
  providerId: string
  model: string
  baseURL: string
  hasKey: boolean
}

interface VidusApi {
  versions: { electron: string; chrome: string; node: string }
  settings: {
    readSync(): Record<string, unknown>
    write(data: Record<string, unknown>): Promise<void>
  }
  log: {
    error(message: string): void
  }
  fs: {
    openFolder(): Promise<string | null>
    registerRoot(root: string): Promise<void>
    saveFile(suggestedName?: string): Promise<string | null>
    readDir(path: string): Promise<VidusFsEntry[]>
    readFile(path: string): Promise<string>
    writeFile(path: string, content: string): Promise<void>
    createFile(path: string): Promise<void>
    createDir(path: string): Promise<void>
    rename(from: string, to: string): Promise<void>
    trash(path: string): Promise<void>
    listFiles(root: string): Promise<string[]>
    onChanged(cb: (paths: string[]) => void): () => void
  }
  agent: {
    listProviders(): Promise<VidusProviderInfo[]>
    getConfig(): Promise<VidusAgentConfig>
    setConfig(payload: {
      providerId: string
      model: string
      baseURL: string
      apiKey?: string
    }): Promise<{ ok: boolean; insecureKey: boolean }>
    send(text: string, root: string): Promise<void>
    approve(id: string, allow: boolean): Promise<void>
    stop(): Promise<boolean>
    reset(): Promise<boolean>
    onEvent(cb: (ev: unknown) => void): () => void
  }
  terminal: {
    create(id: string, cwd: string, cols: number, rows: number): Promise<{ cwd: string }>
    run(id: string, command: string): Promise<void>
    input(id: string, data: string): Promise<void>
    resize(id: string, cols: number, rows: number): Promise<void>
    dispose(id: string): Promise<void>
    onData(cb: (p: { id: string; data: string }) => void): () => void
    onExit(cb: (p: { id: string; code: number; cwd: string }) => void): () => void
  }
  menu: {
    onInvoke(cb: (id: string) => void): () => void
  }
  debug: {
    start(payload: {
      file: string
      cwd: string
      breakpoints: Record<string, { line: number; condition?: string }[]>
      args?: string[]
    }): Promise<{ ok: boolean; error?: string }>
    stop(): Promise<void>
    continue(): Promise<void>
    stepOver(): Promise<void>
    stepInto(): Promise<void>
    stepOut(): Promise<void>
    pause(): Promise<void>
    setBreakpoints(file: string, breakpoints: { line: number; condition?: string }[]): Promise<void>
    setPauseOnExceptions(state: 'none' | 'uncaught' | 'all'): Promise<void>
    getProperties(objectId: string): Promise<VidusDebugVariable[]>
    evaluate(expression: string): Promise<string | null>
    onEvent(cb: (ev: VidusDebugEvent) => void): () => void
  }
  lsp: {
    didOpen(p: {
      uri: string
      languageId: string
      root: string
      version: number
      text: string
    }): Promise<{ available: boolean }>
    didChange(p: { uri: string; version: number; text: string }): Promise<void>
    didClose(uri: string): Promise<void>
    setServers(overrides: Record<string, { cmd: string; args: string[] }>): Promise<void>
    completion(p: { uri: string; line: number; character: number }): Promise<VidusLspCompletion[]>
    hover(p: { uri: string; line: number; character: number }): Promise<string | null>
    definition(p: {
      uri: string
      line: number
      character: number
    }): Promise<{ path: string; line: number; character: number } | null>
    references(p: {
      uri: string
      line: number
      character: number
    }): Promise<{ path: string; line: number; character: number }[]>
    signatureHelp(p: { uri: string; line: number; character: number }): Promise<{
      signatures: { label: string; parameters: { label: string }[] }[]
      activeSignature: number
      activeParameter: number
    } | null>
    rename(p: {
      uri: string
      line: number
      character: number
      newName: string
    }): Promise<{ path: string; edits: VidusTextEdit[] }[] | null>
    format(p: { uri: string; tabSize?: number }): Promise<VidusTextEdit[]>
    onDiagnostics(cb: (p: { uri: string; diagnostics: VidusDiagnostic[] }) => void): () => void
  }
}

interface VidusTextEdit {
  range: { start: { line: number; character: number }; end: { line: number; character: number } }
  newText: string
}

interface VidusDebugVariable {
  name: string
  value: string
  type: string
  objectId?: string
}

interface VidusDebugFrame {
  id: string
  name: string
  file: string
  line: number
  column: number
}

type VidusDebugEvent =
  | { type: 'started' }
  | { type: 'output'; category: 'stdout' | 'stderr'; text: string }
  | { type: 'paused'; reason: string; frames: VidusDebugFrame[]; variables: VidusDebugVariable[] }
  | { type: 'resumed' }
  | { type: 'terminated'; code: number }
  | { type: 'error'; message: string }

interface VidusLspCompletion {
  label: string
  kind: string
  insertText: string
}

interface VidusDiagnostic {
  range: { start: { line: number; character: number }; end: { line: number; character: number } }
  severity?: number
  message: string
}

interface Window {
  vidus?: VidusApi
}
