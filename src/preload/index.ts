import { contextBridge, ipcRenderer } from 'electron'

// The single, safe API surface exposed to the renderer. No raw Node, no raw
// ipcRenderer — just these typed methods, each forwarding to a main handler.
const api = {
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node
  },
  settings: {
    /** Synchronous snapshot of settings.json, read once at startup. */
    readSync: (): Record<string, unknown> => ipcRenderer.sendSync('settings:read-sync'),
    write: (data: Record<string, unknown>): Promise<void> =>
      ipcRenderer.invoke('settings:write', data)
  },
  log: {
    error: (message: string): void => ipcRenderer.send('log:error', message)
  },
  fs: {
    openFolder: (): Promise<string | null> => ipcRenderer.invoke('fs:openFolder'),
    registerRoot: (root: string): Promise<void> => ipcRenderer.invoke('fs:registerRoot', root),
    saveFile: (suggestedName?: string): Promise<string | null> =>
      ipcRenderer.invoke('fs:saveFile', suggestedName),
    readDir: (path: string): Promise<{ name: string; path: string; isDir: boolean }[]> =>
      ipcRenderer.invoke('fs:readDir', path),
    readFile: (path: string): Promise<string> => ipcRenderer.invoke('fs:readFile', path),
    writeFile: (path: string, content: string): Promise<void> =>
      ipcRenderer.invoke('fs:writeFile', path, content),
    createFile: (path: string): Promise<void> => ipcRenderer.invoke('fs:createFile', path),
    createDir: (path: string): Promise<void> => ipcRenderer.invoke('fs:createDir', path),
    rename: (from: string, to: string): Promise<void> => ipcRenderer.invoke('fs:rename', from, to),
    trash: (path: string): Promise<void> => ipcRenderer.invoke('fs:trash', path),
    listFiles: (root: string): Promise<string[]> => ipcRenderer.invoke('fs:listFiles', root),
    onChanged: (cb: (paths: string[]) => void): (() => void) => {
      const h = (_e: unknown, paths: string[]): void => cb(paths)
      ipcRenderer.on('fs:changed', h)
      return () => ipcRenderer.removeListener('fs:changed', h)
    }
  },
  agent: {
    listProviders: () => ipcRenderer.invoke('agent:listProviders'),
    getConfig: () => ipcRenderer.invoke('agent:getConfig'),
    setConfig: (payload: { providerId: string; model: string; baseURL: string; apiKey?: string }) =>
      ipcRenderer.invoke('agent:setConfig', payload),
    send: (text: string, root: string) => ipcRenderer.invoke('agent:send', { text, root }),
    approve: (id: string, allow: boolean) => ipcRenderer.invoke('agent:approve', { id, allow }),
    stop: () => ipcRenderer.invoke('agent:stop'),
    reset: () => ipcRenderer.invoke('agent:reset'),
    onEvent: (cb: (ev: unknown) => void): (() => void) => {
      const handler = (_e: unknown, data: unknown): void => cb(data)
      ipcRenderer.on('agent:event', handler)
      return () => ipcRenderer.removeListener('agent:event', handler)
    }
  },
  terminal: {
    create: (id: string, cwd: string, cols: number, rows: number): Promise<{ cwd: string }> =>
      ipcRenderer.invoke('terminal:create', { id, cwd, cols, rows }),
    run: (id: string, command: string): Promise<void> =>
      ipcRenderer.invoke('terminal:run', { id, command }),
    input: (id: string, data: string): Promise<void> =>
      ipcRenderer.invoke('terminal:input', { id, data }),
    resize: (id: string, cols: number, rows: number): Promise<void> =>
      ipcRenderer.invoke('terminal:resize', { id, cols, rows }),
    dispose: (id: string): Promise<void> => ipcRenderer.invoke('terminal:dispose', { id }),
    onData: (cb: (p: { id: string; data: string }) => void): (() => void) => {
      const h = (_e: unknown, p: { id: string; data: string }): void => cb(p)
      ipcRenderer.on('terminal:data', h)
      return () => ipcRenderer.removeListener('terminal:data', h)
    },
    onExit: (cb: (p: { id: string; code: number; cwd: string }) => void): (() => void) => {
      const h = (_e: unknown, p: { id: string; code: number; cwd: string }): void => cb(p)
      ipcRenderer.on('terminal:exit', h)
      return () => ipcRenderer.removeListener('terminal:exit', h)
    }
  },
  menu: {
    onInvoke: (cb: (id: string) => void): (() => void) => {
      const h = (_e: unknown, id: string): void => cb(id)
      ipcRenderer.on('menu:invoke', h)
      return () => ipcRenderer.removeListener('menu:invoke', h)
    }
  },
  debug: {
    start: (payload: {
      file: string
      cwd: string
      breakpoints: Record<string, { line: number; condition?: string }[]>
      args?: string[]
    }): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('debug:start', payload),
    stop: (): Promise<void> => ipcRenderer.invoke('debug:stop'),
    continue: (): Promise<void> => ipcRenderer.invoke('debug:continue'),
    stepOver: (): Promise<void> => ipcRenderer.invoke('debug:stepOver'),
    stepInto: (): Promise<void> => ipcRenderer.invoke('debug:stepInto'),
    stepOut: (): Promise<void> => ipcRenderer.invoke('debug:stepOut'),
    pause: (): Promise<void> => ipcRenderer.invoke('debug:pause'),
    setBreakpoints: (file: string, breakpoints: { line: number; condition?: string }[]): Promise<void> =>
      ipcRenderer.invoke('debug:setBreakpoints', { file, breakpoints }),
    setPauseOnExceptions: (state: 'none' | 'uncaught' | 'all'): Promise<void> =>
      ipcRenderer.invoke('debug:setPauseOnExceptions', { state }),
    getProperties: (objectId: string): Promise<unknown[]> =>
      ipcRenderer.invoke('debug:getProperties', { objectId }),
    evaluate: (expression: string): Promise<string | null> =>
      ipcRenderer.invoke('debug:evaluate', { expression }),
    onEvent: (cb: (ev: unknown) => void): (() => void) => {
      const h = (_e: unknown, ev: unknown): void => cb(ev)
      ipcRenderer.on('debug:event', h)
      return () => ipcRenderer.removeListener('debug:event', h)
    }
  },
  lsp: {
    didOpen: (p: {
      uri: string
      languageId: string
      root: string
      version: number
      text: string
    }): Promise<{ available: boolean }> => ipcRenderer.invoke('lsp:didOpen', p),
    didChange: (p: { uri: string; version: number; text: string }): Promise<void> =>
      ipcRenderer.invoke('lsp:didChange', p),
    didClose: (uri: string): Promise<void> => ipcRenderer.invoke('lsp:didClose', { uri }),
    setServers: (overrides: Record<string, { cmd: string; args: string[] }>): Promise<void> =>
      ipcRenderer.invoke('lsp:setServers', overrides),
    completion: (p: { uri: string; line: number; character: number }): Promise<unknown[]> =>
      ipcRenderer.invoke('lsp:completion', p),
    hover: (p: { uri: string; line: number; character: number }): Promise<string | null> =>
      ipcRenderer.invoke('lsp:hover', p),
    definition: (p: {
      uri: string
      line: number
      character: number
    }): Promise<{ path: string; line: number; character: number } | null> =>
      ipcRenderer.invoke('lsp:definition', p),
    references: (p: {
      uri: string
      line: number
      character: number
    }): Promise<{ path: string; line: number; character: number }[]> =>
      ipcRenderer.invoke('lsp:references', p),
    signatureHelp: (p: {
      uri: string
      line: number
      character: number
    }): Promise<{
      signatures: { label: string; parameters: { label: string }[] }[]
      activeSignature: number
      activeParameter: number
    } | null> => ipcRenderer.invoke('lsp:signatureHelp', p),
    rename: (p: {
      uri: string
      line: number
      character: number
      newName: string
    }): Promise<{ path: string; edits: unknown[] }[] | null> => ipcRenderer.invoke('lsp:rename', p),
    format: (p: { uri: string; tabSize?: number }): Promise<unknown[]> =>
      ipcRenderer.invoke('lsp:format', p),
    onDiagnostics: (cb: (p: { uri: string; diagnostics: unknown[] }) => void): (() => void) => {
      const h = (_e: unknown, p: { uri: string; diagnostics: unknown[] }): void => cb(p)
      ipcRenderer.on('lsp:diagnostics', h)
      return () => ipcRenderer.removeListener('lsp:diagnostics', h)
    }
  }
}

export type VidusApi = typeof api

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('vidus', api)
  } catch (error) {
    console.error('[preload] failed to expose API:', error)
  }
}
