import { session } from 'electron'

/**
 * Content-Security-Policy for the renderer. We render arbitrary file contents and
 * model output, so a CSP is the backstop against injected/remote scripts.
 *
 * Set as a response header (the Electron-recommended approach) rather than a
 * `<meta>` tag, so the policy can differ between dev and prod from one place:
 *   - **prod**: strict — only same-origin scripts; `'wasm-unsafe-eval'` is required
 *     for WebAssembly (tree-sitter grammars). No inline/remote scripts, no objects,
 *     no framing. (If a grammar can't load under this, highlighting falls back to
 *     the regex tokenizer — no crash.)
 *   - **dev**: relaxed — Vite's HMR needs inline + eval + a websocket to the dev
 *     server, so we allow those only when running against the dev URL.
 */

const PROD_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'"
].join('; ')

const DEV_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // Vite HMR opens a websocket to the dev server.
  "connect-src 'self' data: blob: ws: http://localhost:* http://127.0.0.1:*",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'"
].join('; ')

/** Attach the CSP header to every renderer response in the default session. */
export function registerCsp(isDev: boolean): void {
  const policy = isDev ? DEV_CSP : PROD_CSP
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [policy]
      }
    })
  })
}
