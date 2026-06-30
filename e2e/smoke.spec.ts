import { test, expect, _electron as electron, type ElectronApplication } from '@playwright/test'
import { mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

/**
 * Smoke tests: launch the built Electron app and assert it boots and the shell
 * renders + responds. Each test gets a fresh user-data dir so it can't depend on
 * (or pollute) the developer's real settings/layout.
 *
 * Requires a prior `electron-vite build` (the `npm run e2e` script does this).
 */

const MAIN = join(__dirname, '..', 'out', 'main', 'index.js')

async function launch(): Promise<ElectronApplication> {
  const userDataDir = mkdtempSync(join(tmpdir(), 'vidus-e2e-'))
  // Some shells export ELECTRON_RUN_AS_NODE=1, which forces Electron into pure-Node
  // mode (it then rejects Chromium flags Playwright injects). Scrub it for the GUI launch.
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  return electron.launch({
    args: [MAIN, `--user-data-dir=${userDataDir}`, '--no-sandbox'],
    env: env as Record<string, string>
  })
}

test('boots and renders the app shell', async () => {
  const app = await launch()
  try {
    const win = await app.firstWindow()
    await expect(win.locator('#app')).toBeVisible()
    // Activity rail + status bar are built by the renderer at runtime.
    await expect(win.locator('.activitybar')).toBeVisible()
    await expect(win.locator('.statusbar')).toBeVisible()
    await expect(win.locator('.statusbar')).toContainText('Ln 1, Col 1')
  } finally {
    await app.close()
  }
})

test('opens the command palette via keyboard', async () => {
  const app = await launch()
  try {
    const win = await app.firstWindow()
    await expect(win.locator('.activitybar')).toBeVisible()
    await win.keyboard.press('Control+Shift+P')
    const palette = win.locator('.palette-overlay.is-open .palette__input')
    await expect(palette).toBeVisible()
    await expect(palette).toBeFocused()
    // Escape dismisses it.
    await win.keyboard.press('Escape')
    await expect(win.locator('.palette-overlay.is-open')).toHaveCount(0)
  } finally {
    await app.close()
  }
})

test('exposes a secure preload bridge (no node integration leak)', async () => {
  const app = await launch()
  try {
    const win = await app.firstWindow()
    // The safe API surface is present…
    expect(await win.evaluate(() => typeof window.vidus)).toBe('object')
    // …and raw Node is not reachable from the renderer (contextIsolation + sandbox).
    expect(
      await win.evaluate(() => typeof (window as unknown as { require?: unknown }).require)
    ).toBe('undefined')
  } finally {
    await app.close()
  }
})
