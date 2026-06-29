import { app, BrowserWindow, screen } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

/**
 * Window geometry persistence. Single responsibility: remember the window's
 * size/position/maximized state across launches. Stored in userData as JSON.
 */

interface WindowState {
  width: number
  height: number
  x?: number
  y?: number
  maximized: boolean
}

const DEFAULT: WindowState = { width: 1200, height: 800, maximized: false }

const stateFile = (): string => join(app.getPath('userData'), 'window-state.json')

/** Saved state, with off-screen positions dropped so the window can't open invisibly. */
export function loadWindowState(): WindowState {
  let state: WindowState
  try {
    state = {
      ...DEFAULT,
      ...(JSON.parse(readFileSync(stateFile(), 'utf8')) as Partial<WindowState>)
    }
  } catch {
    return { ...DEFAULT }
  }
  if (state.x !== undefined && state.y !== undefined && !isOnScreen(state)) {
    delete state.x
    delete state.y
  }
  return state
}

/** Persist the window's geometry when it closes. */
export function trackWindowState(win: BrowserWindow): void {
  win.on('close', () => {
    if (win.isDestroyed()) return
    const b = win.getNormalBounds() // bounds when not maximized/minimized
    const state: WindowState = {
      width: b.width,
      height: b.height,
      x: b.x,
      y: b.y,
      maximized: win.isMaximized()
    }
    try {
      writeFileSync(stateFile(), JSON.stringify(state))
    } catch {
      /* userData not writable — skip */
    }
  })
}

/** True if the saved rect overlaps any connected display's work area. */
function isOnScreen(s: WindowState): boolean {
  if (s.x === undefined || s.y === undefined) return true
  return screen.getAllDisplays().some((d) => {
    const wa = d.workArea
    return (
      s.x! < wa.x + wa.width &&
      s.x! + s.width > wa.x &&
      s.y! < wa.y + wa.height &&
      s.y! + s.height > wa.y
    )
  })
}
