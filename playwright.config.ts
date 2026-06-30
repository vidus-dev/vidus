import { defineConfig } from '@playwright/test'

/**
 * E2E smoke tests drive the real Electron app (built into `out/`). They are
 * separate from the Vitest unit suite (`test/`) — these launch the whole app and
 * assert it boots and the shell renders. Run with `npm run e2e` (builds first).
 *
 * Single worker: one Electron instance at a time. No browser download is needed —
 * Playwright launches the app's own Electron binary.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  timeout: 30_000,
  expect: { timeout: 10_000 }
})
