import { app, crashReporter, ipcMain } from 'electron'
import { appendFile, mkdir } from 'fs/promises'
import { join } from 'path'

/**
 * Crash + error diagnostics. Single responsibility: collect crash dumps locally
 * and append uncaught errors (main and renderer) to a log file under userData.
 *
 * Nothing is uploaded anywhere — `crashReporter` stores native dumps on disk
 * (no server/DSN required), and the text log is local. A future release can point
 * `crashReporter` at a real submit URL by setting `uploadToServer: true`.
 */

function logDir(): string {
  return join(app.getPath('userData'), 'logs')
}

let logPath = ''

async function append(line: string): Promise<void> {
  try {
    if (!logPath) {
      await mkdir(logDir(), { recursive: true })
      logPath = join(logDir(), 'main.log')
    }
    await appendFile(logPath, `[${new Date().toISOString()}] ${line}\n`, 'utf8')
  } catch {
    /* logging must never throw */
  }
}

/** Append a diagnostic line to the on-disk log. */
export function log(message: string): void {
  void append(message)
}

/** Start local crash collection and capture uncaught main/renderer errors. */
export function registerLogging(): void {
  // Local-only crash dumps (no upload); find them under app.getPath('crashDumps').
  try {
    crashReporter.start({ uploadToServer: false })
  } catch {
    /* unsupported platform — skip */
  }

  process.on('uncaughtException', (err) => {
    log(`main uncaughtException: ${err?.stack ?? String(err)}`)
  })
  process.on('unhandledRejection', (reason) => {
    log(`main unhandledRejection: ${reason instanceof Error ? reason.stack : String(reason)}`)
  })

  // Renderer forwards its uncaught errors here (over the preload bridge).
  ipcMain.on('log:error', (_e, message: string) => log(`renderer: ${message}`))
}
