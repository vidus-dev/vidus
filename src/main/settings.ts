import { app, ipcMain } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

/**
 * On-disk user settings. Single responsibility: read/write a `settings.json` in
 * the app's userData directory so preferences are inspectable, hand-editable, and
 * portable — not buried in localStorage.
 *
 * The read channel is **synchronous** (`ipcRenderer.sendSync`) so the renderer can
 * snapshot settings at startup before constructing the theme/font/keybinding
 * services (which expect their values to be available synchronously). Writes are
 * async and debounced on the renderer side.
 */

function settingsPath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

function readSettings(): Record<string, unknown> {
  try {
    const parsed = JSON.parse(readFileSync(settingsPath(), 'utf8'))
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {} // absent or malformed — start from defaults
  }
}

function writeSettings(data: Record<string, unknown>): void {
  try {
    writeFileSync(settingsPath(), JSON.stringify(data, null, 2), 'utf8')
  } catch {
    /* disk error — keep going with the in-memory copy */
  }
}

export function registerSettings(): void {
  ipcMain.on('settings:read-sync', (e) => {
    e.returnValue = readSettings()
  })
  ipcMain.handle('settings:write', (_e, data: Record<string, unknown>) => {
    writeSettings(data ?? {})
  })
}
