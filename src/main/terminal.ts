import { BrowserWindow, ipcMain } from 'electron'
import * as pty from 'node-pty'
import { existsSync } from 'fs'
import { homedir } from 'os'

/**
 * Real terminal backend, powered by node-pty. Each terminal is a persistent
 * pseudo-terminal running the user's shell, so interactive programs (REPLs, vim,
 * git's editor, prompts) work. The renderer is a thin xterm view: it forwards
 * keystrokes to the pty and renders the pty's output — the shell owns echo,
 * history, and line editing.
 */

interface Session {
  proc: pty.IPty
  cwd: string
}

const sessions = new Map<string, Session>()
const isWindows = process.platform === 'win32'

function defaultShell(): string {
  if (isWindows) return 'powershell.exe'
  return process.env.SHELL || '/bin/bash'
}

export function registerTerminal(getWindow: () => BrowserWindow | null): void {
  const send = (channel: string, payload: unknown): void => {
    getWindow()?.webContents.send(channel, payload)
  }

  ipcMain.handle(
    'terminal:create',
    (_e, { id, cwd, cols, rows }: { id: string; cwd: string; cols?: number; rows?: number }) => {
      const start = cwd && existsSync(cwd) ? cwd : homedir()
      let proc: pty.IPty
      try {
        proc = pty.spawn(defaultShell(), [], {
          name: 'xterm-color',
          cols: cols && cols > 0 ? cols : 80,
          rows: rows && rows > 0 ? rows : 24,
          cwd: start,
          env: process.env as { [key: string]: string }
        })
      } catch (err) {
        send('terminal:data', {
          id,
          data: `\x1b[31mFailed to start shell: ${err instanceof Error ? err.message : String(err)}\x1b[0m\r\n`
        })
        return { cwd: start }
      }
      sessions.set(id, { proc, cwd: start })
      proc.onData((data) => send('terminal:data', { id, data }))
      proc.onExit(({ exitCode }) => {
        sessions.delete(id)
        send('terminal:exit', { id, code: exitCode, cwd: start })
      })
      return { cwd: start }
    }
  )

  // All keystrokes go straight to the pty (the shell handles everything).
  ipcMain.handle('terminal:input', (_e, { id, data }: { id: string; data: string }) => {
    sessions.get(id)?.proc.write(data)
  })

  // Programmatic command (e.g. "Run File"): type the line and press Enter.
  ipcMain.handle('terminal:run', (_e, { id, command }: { id: string; command: string }) => {
    sessions.get(id)?.proc.write(`${command}\r`)
  })

  ipcMain.handle(
    'terminal:resize',
    (_e, { id, cols, rows }: { id: string; cols: number; rows: number }) => {
      try {
        sessions.get(id)?.proc.resize(Math.max(1, cols), Math.max(1, rows))
      } catch {
        /* pty gone */
      }
    }
  )

  ipcMain.handle('terminal:dispose', (_e, { id }: { id: string }) => {
    const session = sessions.get(id)
    if (session) {
      try {
        session.proc.kill()
      } catch {
        /* already dead */
      }
      sessions.delete(id)
    }
  })
}
