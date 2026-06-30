import { app, dialog, type BrowserWindow } from 'electron'
import electronUpdater from 'electron-updater'
import { log } from './logging'

/**
 * Auto-update via electron-updater. Single responsibility: check the configured
 * release feed (electron-builder `publish` → GitHub Releases) and, when an update
 * is downloaded, offer to restart.
 *
 * Only active in a packaged, code-signed build — `app.isPackaged` is false in dev
 * and under the E2E harness, so this is a no-op there. All calls are guarded so a
 * missing/unreachable feed can never crash the app.
 */

const { autoUpdater } = electronUpdater

let wired = false

function wire(getWindow: () => BrowserWindow | null): void {
  if (wired) return
  wired = true
  autoUpdater.autoDownload = true
  autoUpdater.on('error', (err) => log(`autoUpdater error: ${err?.stack ?? String(err)}`))
  autoUpdater.on('update-downloaded', (info) => {
    log(`update downloaded: ${info.version}`)
    const win = getWindow()
    if (!win) return
    void dialog
      .showMessageBox(win, {
        type: 'info',
        buttons: ['Restart now', 'Later'],
        defaultId: 0,
        message: `Vidus ${info.version} is ready to install`,
        detail: 'Restart to apply the update.'
      })
      .then((r) => {
        if (r.response === 0) autoUpdater.quitAndInstall()
      })
  })
}

/** Check for updates on startup (silent unless one is found). Packaged builds only. */
export function initAutoUpdate(getWindow: () => BrowserWindow | null): void {
  if (!app.isPackaged) return
  wire(getWindow)
  autoUpdater.checkForUpdatesAndNotify().catch((err) => log(`update check failed: ${String(err)}`))
}

/** Manual "Check for Updates…" from the menu — always tells the user the result. */
export async function checkForUpdatesManually(
  getWindow: () => BrowserWindow | null
): Promise<void> {
  const win = getWindow()
  if (!app.isPackaged) {
    if (win)
      await dialog.showMessageBox(win, {
        type: 'info',
        message: 'Updates are available in the installed app',
        detail: 'Running from source — auto-update is disabled in development.'
      })
    return
  }
  wire(getWindow)
  try {
    const result = await autoUpdater.checkForUpdates()
    const current = app.getVersion()
    const latest = result?.updateInfo?.version
    // If an update exists it downloads in the background (autoDownload); otherwise say so.
    if (win && latest && latest === current) {
      await dialog.showMessageBox(win, {
        type: 'info',
        message: 'Vidus is up to date',
        detail: `You're on the latest version (${current}).`
      })
    }
  } catch (err) {
    log(`manual update check failed: ${String(err)}`)
    if (win)
      await dialog.showMessageBox(win, {
        type: 'warning',
        message: 'Could not check for updates',
        detail: 'Please try again later.'
      })
  }
}
