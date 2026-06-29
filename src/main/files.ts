import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'fs/promises'
import { dirname, isAbsolute, join, relative, resolve } from 'path'
import chokidar, { type FSWatcher } from 'chokidar'

/**
 * Filesystem IPC. The renderer is sandboxed and has no Node access; these handlers
 * are its only path to disk, and every path is confined to a workspace root the
 * user explicitly opened (same path-safety the agent tools enforce).
 *
 * Single responsibility: brokering safe file operations for the renderer.
 */

const allowedRoots = new Set<string>()
const MAX_FILE_BYTES = 5_000_000
const MAX_INDEXED_FILES = 20_000
const IGNORE_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'out',
  'build',
  '.next',
  '.cache',
  '.turbo'
])

function registerRoot(root: string): void {
  if (root) allowedRoots.add(resolve(root))
}

/** Resolve `p` and confirm it sits inside an opened workspace root, else throw. */
function assertAllowed(p: string): string {
  const abs = resolve(p)
  for (const root of allowedRoots) {
    const rel = relative(root, abs)
    if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) return abs
  }
  throw new Error(`Access denied: "${p}" is outside the open workspace`)
}

function isIgnoredPath(p: string): boolean {
  return p.split(/[\\/]/).some((seg) => IGNORE_DIRS.has(seg))
}

// ── Workspace watcher ──────────────────────────────────────────────────────────
// Watches the open workspace and pushes debounced batches of changed paths to the
// renderer so the explorer and open editors can reconcile with disk.

let watcher: FSWatcher | null = null
let watchedRoot = ''

function watchRoot(root: string, getWindow: () => BrowserWindow | null): void {
  const abs = resolve(root)
  if (!abs || abs === watchedRoot) return
  void watcher?.close()
  watchedRoot = abs
  watcher = chokidar.watch(abs, {
    ignored: (p: string) => isIgnoredPath(p),
    ignoreInitial: true,
    persistent: true
  })
  const pending = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = (): void => {
    const paths = [...pending]
    pending.clear()
    getWindow()?.webContents.send('fs:changed', paths)
  }
  watcher.on('all', (_event, p) => {
    pending.add(p)
    if (timer) clearTimeout(timer)
    timer = setTimeout(flush, 150)
  })
  watcher.on('error', () => {
    /* watch limit / transient error — degrade silently */
  })
}

export function registerFiles(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle('fs:openFolder', async () => {
    const result = await dialog.showOpenDialog({ properties: ['openDirectory'] })
    if (result.canceled || result.filePaths.length === 0) return null
    registerRoot(result.filePaths[0])
    watchRoot(result.filePaths[0], getWindow)
    return result.filePaths[0]
  })

  // Re-authorize a workspace the renderer restored from a previous session.
  ipcMain.handle('fs:registerRoot', (_e, root: string) => {
    registerRoot(root)
    watchRoot(root, getWindow)
  })

  // Native "Save As" dialog. The chosen location is authorized for writes (the
  // user picked it explicitly), so a New File can be saved anywhere they choose.
  ipcMain.handle('fs:saveFile', async (_e, suggestedName?: string) => {
    const result = await dialog.showSaveDialog({ defaultPath: suggestedName || 'untitled.txt' })
    if (result.canceled || !result.filePath) return null
    registerRoot(dirname(result.filePath))
    return result.filePath
  })

  ipcMain.handle('fs:readDir', async (_e, dir: string) => {
    const entries = await readdir(assertAllowed(dir), { withFileTypes: true })
    return entries
      .map((e) => ({ name: e.name, path: join(dir, e.name), isDir: e.isDirectory() }))
      .sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
        return a.name.localeCompare(b.name)
      })
  })

  ipcMain.handle('fs:readFile', async (_e, path: string) => {
    const abs = assertAllowed(path)
    const info = await stat(abs)
    if (info.size > MAX_FILE_BYTES) {
      throw new Error(
        `File is too large to open (${(info.size / 1_048_576).toFixed(1)} MB; current limit ${MAX_FILE_BYTES / 1_048_576} MB).`
      )
    }
    const buf = await readFile(abs)
    // NUL byte in the first chunk ⇒ treat as binary and refuse (avoids garbage).
    const sniff = buf.subarray(0, 8000)
    if (sniff.includes(0)) throw new Error('Binary file — not shown in the text editor.')
    return buf.toString('utf8')
  })

  ipcMain.handle('fs:writeFile', async (_e, path: string, content: string) => {
    await writeFile(assertAllowed(path), content, 'utf8')
  })

  // ── mutating operations (explorer) ──────────────────────────────────────────

  ipcMain.handle('fs:createFile', async (_e, path: string) => {
    const abs = assertAllowed(path)
    await mkdir(dirname(abs), { recursive: true })
    await writeFile(abs, '', { encoding: 'utf8', flag: 'wx' }) // wx: fail if it exists
  })

  ipcMain.handle('fs:createDir', async (_e, path: string) => {
    await mkdir(assertAllowed(path), { recursive: true })
  })

  ipcMain.handle('fs:rename', async (_e, from: string, to: string) => {
    await rename(assertAllowed(from), assertAllowed(to))
  })

  // Move to OS trash rather than hard-delete — recoverable, the safe default.
  ipcMain.handle('fs:trash', async (_e, path: string) => {
    await shell.trashItem(assertAllowed(path))
  })

  // Flat list of workspace files (POSIX-relative to root) for Quick Open.
  ipcMain.handle('fs:listFiles', async (_e, root: string) => {
    const base = assertAllowed(root)
    const out: string[] = []
    await walkFiles(base, base, out)
    return out
  })
}

async function walkFiles(base: string, dir: string, out: string[]): Promise<void> {
  if (out.length >= MAX_INDEXED_FILES) return
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of entries) {
    if (out.length >= MAX_INDEXED_FILES) return
    if (e.isDirectory()) {
      if (!IGNORE_DIRS.has(e.name)) await walkFiles(base, join(dir, e.name), out)
    } else {
      out.push(relative(base, join(dir, e.name)).replace(/\\/g, '/'))
    }
  }
}
