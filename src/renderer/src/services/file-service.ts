/**
 * Renderer-side wrapper around the secure `window.vidus.fs` bridge.
 * Everything funnels through the preload API — the renderer never touches Node.
 */

export interface FsEntry {
  name: string
  path: string
  isDir: boolean
}

export class FileService {
  private get fs(): VidusApi['fs'] {
    if (!window.vidus) throw new Error('Vidus bridge unavailable (preload not loaded)')
    return window.vidus.fs
  }

  openFolder(): Promise<string | null> {
    return this.fs.openFolder()
  }

  /** Re-authorize a workspace restored from a previous session for fs access. */
  registerRoot(root: string): Promise<void> {
    return this.fs.registerRoot(root)
  }

  /** Prompt for a save location (native dialog). Returns the chosen path or null. */
  saveFileDialog(suggestedName?: string): Promise<string | null> {
    return this.fs.saveFile(suggestedName)
  }

  readDir(path: string): Promise<FsEntry[]> {
    return this.fs.readDir(path)
  }

  readFile(path: string): Promise<string> {
    return this.fs.readFile(path)
  }

  writeFile(path: string, content: string): Promise<void> {
    return this.fs.writeFile(path, content)
  }

  /** Create an empty file (fails if it already exists). */
  createFile(path: string): Promise<void> {
    return this.fs.createFile(path)
  }

  createDir(path: string): Promise<void> {
    return this.fs.createDir(path)
  }

  rename(from: string, to: string): Promise<void> {
    return this.fs.rename(from, to)
  }

  /** Move a file or folder to the OS trash. */
  trash(path: string): Promise<void> {
    return this.fs.trash(path)
  }

  /** Flat list of workspace files (POSIX-relative to root) for Quick Open. */
  listFiles(root: string): Promise<string[]> {
    return this.fs.listFiles(root)
  }

  /** Subscribe to debounced batches of changed absolute paths. Returns an unsubscribe. */
  onChanged(cb: (paths: string[]) => void): () => void {
    return this.fs.onChanged(cb)
  }
}

export function baseName(path: string): string {
  const parts = path.split(/[\\/]/)
  return parts[parts.length - 1] || path
}

/** The parent directory of a path (everything before the last separator). */
export function dirName(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return i >= 0 ? path.slice(0, i) : ''
}

/** Join a directory and a name. Forward slashes are normalized by the main process. */
export function joinPath(dir: string, name: string): string {
  return `${dir.replace(/[\\/]$/, '')}/${name}`
}
