/**
 * Toast notifications. Single responsibility: surface transient messages and
 * yes/no decisions without the jarring native `alert()`/`confirm()` dialogs.
 *
 * Exposed as a module-level singleton (`toasts`) — like `showContextMenu`, it's a
 * cross-cutting UI primitive any workbench code can call without wiring.
 */

export type ToastKind = 'info' | 'success' | 'warn' | 'error'

export interface ToastAction {
  label: string
  run: () => void
  /** Style as the primary/affirmative action. */
  primary?: boolean
}

export interface ToastOptions {
  kind?: ToastKind
  /** Auto-dismiss after N ms. `0` = sticky (stays until closed/actioned). */
  timeout?: number
  actions?: ToastAction[]
  /** Called when the toast goes away by any means (×, timeout, or an action). */
  onDismiss?: () => void
}

/** Handle to a live progress toast. */
export interface ProgressToast {
  update(message: string): void
  done(message?: string): void
  fail(message?: string): void
}

const ICON: Record<ToastKind, string> = {
  info: 'ℹ',
  success: '✓',
  warn: '⚠',
  error: '✕'
}

class ToastCenter {
  private container: HTMLElement | null = null

  private root(): HTMLElement {
    if (!this.container) {
      this.container = document.createElement('div')
      this.container.className = 'toasts'
      document.body.appendChild(this.container)
    }
    return this.container
  }

  /** Show a toast. Returns a `dismiss` function. */
  show(message: string, opts: ToastOptions = {}): () => void {
    const kind = opts.kind ?? 'info'
    const timeout = opts.timeout ?? (kind === 'error' ? 8000 : 4500)

    const el = document.createElement('div')
    el.className = `toast toast--${kind}`

    const icon = document.createElement('span')
    icon.className = 'toast__icon'
    icon.textContent = ICON[kind]

    const body = document.createElement('div')
    body.className = 'toast__body'
    const msg = document.createElement('div')
    msg.className = 'toast__msg'
    msg.textContent = message
    body.appendChild(msg)

    let timer: number | undefined
    let dismissed = false
    const dismiss = (): void => {
      if (dismissed) return
      dismissed = true
      if (timer) window.clearTimeout(timer)
      el.classList.add('is-leaving')
      window.setTimeout(() => el.remove(), 160)
      opts.onDismiss?.()
    }

    if (opts.actions?.length) {
      const row = document.createElement('div')
      row.className = 'toast__actions'
      for (const a of opts.actions) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'toast__btn' + (a.primary ? ' is-primary' : '')
        btn.textContent = a.label
        btn.addEventListener('click', () => {
          // Run before dismiss so an action's result wins over `onDismiss`.
          a.run()
          dismiss()
        })
        row.appendChild(btn)
      }
      body.appendChild(row)
    }

    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'toast__close'
    close.title = 'Dismiss'
    close.textContent = '×'
    close.addEventListener('click', dismiss)

    el.append(icon, body, close)
    this.root().appendChild(el)

    if (timeout > 0) timer = window.setTimeout(dismiss, timeout)
    return dismiss
  }

  info(message: string, opts?: ToastOptions): () => void {
    return this.show(message, { ...opts, kind: 'info' })
  }
  success(message: string, opts?: ToastOptions): () => void {
    return this.show(message, { ...opts, kind: 'success' })
  }
  warn(message: string, opts?: ToastOptions): () => void {
    return this.show(message, { ...opts, kind: 'warn' })
  }
  error(message: string, opts?: ToastOptions): () => void {
    return this.show(message, { ...opts, kind: 'error' })
  }

  /** A non-blocking replacement for `window.confirm`. Resolves true if confirmed. */
  confirm(
    message: string,
    opts: { confirmLabel?: string; cancelLabel?: string; danger?: boolean; kind?: ToastKind } = {}
  ): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false
      const finish = (value: boolean): void => {
        if (settled) return
        settled = true
        resolve(value)
      }
      this.show(message, {
        kind: opts.kind ?? 'warn',
        timeout: 0,
        actions: [
          { label: opts.confirmLabel ?? 'OK', primary: !opts.danger, run: () => finish(true) },
          { label: opts.cancelLabel ?? 'Cancel', run: () => finish(false) }
        ],
        // Closing via × (or any other dismissal) counts as cancel.
        onDismiss: () => finish(false)
      })
    })
  }

  /** A toast that reports progress on a long task; call done()/fail() to finish. */
  progress(message: string): ProgressToast {
    const el = document.createElement('div')
    el.className = 'toast toast--info toast--progress'
    const spin = document.createElement('span')
    spin.className = 'toast__spinner'
    const body = document.createElement('div')
    body.className = 'toast__body'
    const msg = document.createElement('div')
    msg.className = 'toast__msg'
    msg.textContent = message
    body.appendChild(msg)
    el.append(spin, body)
    this.root().appendChild(el)

    const settle = (kind: ToastKind, text: string | undefined): void => {
      el.remove()
      if (text) this.show(text, { kind })
    }
    return {
      update: (m) => {
        msg.textContent = m
      },
      done: (m) => settle('success', m),
      fail: (m) => settle('error', m)
    }
  }
}

export const toasts = new ToastCenter()
