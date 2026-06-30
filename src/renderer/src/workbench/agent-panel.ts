/**
 * The agent panel — Claude (or any configured provider) living in a dockable
 * view. It shows a settings gate until a provider is configured, then a chat
 * with streaming responses, tool cards, and inline approval prompts.
 *
 * All model work happens in the main process; this panel only sends messages
 * and renders streamed events over the secure bridge.
 */

import { toasts } from './notifications'

interface AgentPanelOptions {
  getWorkspaceRoot: () => string | null
}

type AgentEvent =
  | { type: 'assistant-start' }
  | { type: 'text'; delta: string }
  | {
      type: 'tool'
      id: string
      name: string
      input: Record<string, unknown>
      needsApproval: boolean
    }
  | { type: 'tool-result'; id: string; ok: boolean }
  | { type: 'done' }
  | { type: 'error'; message: string }

const TOOL_ICONS: Record<string, string> = {
  read_file: '📄',
  list_dir: '📁',
  search: '🔍',
  write_file: '✏️',
  edit_file: '✏️'
}

export class AgentPanel {
  private el: HTMLElement
  private messagesEl!: HTMLElement
  private input!: HTMLTextAreaElement
  private sendBtn!: HTMLButtonElement
  private stopBtn!: HTMLButtonElement
  private currentAssistant: HTMLElement | null = null
  private toolCards = new Map<string, HTMLElement>()
  private running = false
  private unsub: (() => void) | null = null

  constructor(
    container: HTMLElement,
    private opts: AgentPanelOptions
  ) {
    container.classList.add('agent')
    this.el = container
    void this.init()
  }

  dispose(): void {
    this.unsub?.()
  }

  private async init(): Promise<void> {
    const agent = window.vidus?.agent
    if (!agent) {
      this.el.textContent = 'Agent bridge unavailable.'
      return
    }
    const [providers, config] = await Promise.all([agent.listProviders(), agent.getConfig()])
    const info = providers.find((p) => p.id === config.providerId)
    const configured = Boolean(config.model) && (!info?.needsKey || config.hasKey)
    if (configured) this.renderChat()
    else this.renderSettings(providers, config)
  }

  // ── Settings gate ───────────────────────────────────────────────────────────

  private renderSettings(providers: VidusProviderInfo[], config: VidusAgentConfig): void {
    this.unsub?.()
    this.el.replaceChildren()

    const box = document.createElement('div')
    box.className = 'agent__settings'

    const h = document.createElement('h2')
    h.textContent = 'Set up the agent'
    const note = document.createElement('p')
    note.className = 'muted'
    note.textContent =
      'Pick a provider and model. Your API key is stored encrypted on this machine.'

    const providerSel = document.createElement('select')
    providerSel.className = 'ctl agent__field'
    for (const p of providers) {
      const opt = document.createElement('option')
      opt.value = p.id
      opt.textContent = p.label
      providerSel.appendChild(opt)
    }
    providerSel.value = config.providerId

    const modelInput = field('Model', config.model)
    const baseInput = field('Base URL', config.baseURL)
    const keyInput = field('API key', '')
    keyInput.input.type = 'password'

    const applyProviderDefaults = (): void => {
      const p = providers.find((x) => x.id === providerSel.value)
      if (!p) return
      if (!modelInput.input.value) modelInput.input.value = p.defaultModel
      baseInput.input.value = p.baseURL
      baseInput.wrap.style.display = p.id === 'anthropic' ? 'none' : ''
      keyInput.wrap.style.display = p.needsKey ? '' : 'none'
      keyInput.input.placeholder =
        config.hasKey && p.id === config.providerId ? '•••••• (saved) — blank keeps it' : 'sk-…'
    }
    providerSel.addEventListener('change', () => {
      const p = providers.find((x) => x.id === providerSel.value)
      modelInput.input.value = p?.defaultModel ?? ''
      applyProviderDefaults()
    })
    applyProviderDefaults()

    const save = document.createElement('button')
    save.className = 'chip chip--accent'
    save.textContent = 'Save'
    save.addEventListener('click', async () => {
      const result = await window.vidus!.agent.setConfig({
        providerId: providerSel.value,
        model: modelInput.input.value.trim(),
        baseURL: baseInput.input.value.trim(),
        apiKey: keyInput.input.value.trim() || undefined
      })
      if (result.insecureKey) {
        toasts.warn(
          'API key saved without OS encryption (no system keyring available) — it is stored in plain text on disk.'
        )
      }
      void this.init()
    })

    box.append(
      h,
      note,
      labeled('Provider', providerSel),
      modelInput.wrap,
      baseInput.wrap,
      keyInput.wrap,
      save
    )
    this.el.appendChild(box)
  }

  // ── Chat ─────────────────────────────────────────────────────────────────────

  private renderChat(): void {
    this.el.replaceChildren()

    this.messagesEl = document.createElement('div')
    this.messagesEl.className = 'agent__messages'

    const composer = document.createElement('div')
    composer.className = 'agent__composer'

    this.input = document.createElement('textarea')
    this.input.className = 'agent__input'
    this.input.placeholder = 'Ask the agent to read, search, or edit your code…'
    this.input.rows = 2
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        void this.send()
      }
    })

    this.sendBtn = document.createElement('button')
    this.sendBtn.className = 'chip chip--accent agent__send'
    this.sendBtn.textContent = 'Send'
    this.sendBtn.addEventListener('click', () => void this.send())

    this.stopBtn = document.createElement('button')
    this.stopBtn.className = 'chip agent__stop'
    this.stopBtn.textContent = '■ Stop'
    this.stopBtn.style.display = 'none'
    this.stopBtn.addEventListener('click', () => void window.vidus!.agent.stop())

    const gear = document.createElement('button')
    gear.className = 'chip agent__gear'
    gear.title = 'Agent settings'
    gear.textContent = '⚙'
    gear.addEventListener('click', () => void this.openSettings())

    composer.append(this.input, this.sendBtn, this.stopBtn, gear)
    this.el.append(this.messagesEl, composer)

    this.unsub?.()
    this.unsub = window.vidus!.agent.onEvent((ev) => this.handleEvent(ev as AgentEvent))
  }

  private async openSettings(): Promise<void> {
    const agent = window.vidus!.agent
    const [providers, config] = await Promise.all([agent.listProviders(), agent.getConfig()])
    this.renderSettings(providers, config)
  }

  private async send(): Promise<void> {
    const text = this.input.value.trim()
    if (!text || this.running) return
    this.input.value = ''
    this.addMessage('user', text)
    this.currentAssistant = null
    this.setRunning(true)
    try {
      await window.vidus!.agent.send(text, this.opts.getWorkspaceRoot() ?? '')
    } catch (err) {
      this.showError(err instanceof Error ? err.message : String(err))
      this.setRunning(false)
    }
  }

  private handleEvent(ev: AgentEvent): void {
    switch (ev.type) {
      case 'assistant-start':
        this.currentAssistant = null
        break
      case 'text':
        this.appendAssistantText(ev.delta)
        break
      case 'tool':
        this.addToolCard(ev)
        break
      case 'tool-result':
        this.markToolResult(ev.id, ev.ok)
        break
      case 'done':
        this.setRunning(false)
        break
      case 'error':
        this.showError(ev.message)
        this.setRunning(false)
        break
    }
  }

  // ── Rendering helpers ─────────────────────────────────────────────────────────

  private addMessage(role: 'user' | 'assistant', text: string): HTMLElement {
    const msg = document.createElement('div')
    msg.className = `agent-msg agent-msg--${role}`
    msg.textContent = text
    this.messagesEl.appendChild(msg)
    this.scroll()
    return msg
  }

  private appendAssistantText(delta: string): void {
    if (!this.currentAssistant) this.currentAssistant = this.addMessage('assistant', '')
    this.currentAssistant.textContent += delta
    this.scroll()
  }

  private addToolCard(ev: Extract<AgentEvent, { type: 'tool' }>): void {
    const card = document.createElement('div')
    card.className = 'agent-tool'

    const head = document.createElement('div')
    head.className = 'agent-tool__head'
    const icon = TOOL_ICONS[ev.name] ?? '⚙'
    head.textContent = `${icon} ${ev.name} ${summarizeInput(ev.input)}`

    const status = document.createElement('span')
    status.className = 'agent-tool__status'
    status.textContent = ev.needsApproval ? 'awaiting approval' : 'running…'
    head.appendChild(status)
    card.appendChild(head)

    if (ev.needsApproval) {
      const actions = document.createElement('div')
      actions.className = 'agent-tool__actions'
      const approve = document.createElement('button')
      approve.className = 'chip chip--accent'
      approve.textContent = 'Approve'
      const deny = document.createElement('button')
      deny.className = 'chip'
      deny.textContent = 'Deny'
      const decide = (allow: boolean): void => {
        void window.vidus!.agent.approve(ev.id, allow)
        actions.remove()
        status.textContent = allow ? 'running…' : 'denied'
      }
      approve.addEventListener('click', () => decide(true))
      deny.addEventListener('click', () => decide(false))
      actions.append(approve, deny)
      card.appendChild(actions)

      if (ev.name === 'edit_file' || ev.name === 'write_file') {
        const preview = document.createElement('pre')
        preview.className = 'agent-tool__preview'
        preview.textContent = previewInput(ev.input)
        card.appendChild(preview)
      }
    }

    this.toolCards.set(ev.id, card)
    this.messagesEl.appendChild(card)
    this.scroll()
  }

  private markToolResult(id: string, ok: boolean): void {
    const card = this.toolCards.get(id)
    if (!card) return
    const status = card.querySelector('.agent-tool__status')
    if (status) status.textContent = ok ? '✓ done' : '✗ failed'
    card.classList.add(ok ? 'is-ok' : 'is-fail')
  }

  private showError(message: string): void {
    const el = document.createElement('div')
    el.className = 'agent-msg agent-msg--error'
    el.textContent = `Error: ${message}`
    this.messagesEl.appendChild(el)
    this.scroll()
  }

  private setRunning(running: boolean): void {
    this.running = running
    this.sendBtn.disabled = running
    this.sendBtn.textContent = running ? '…' : 'Send'
    this.sendBtn.style.display = running ? 'none' : ''
    this.stopBtn.style.display = running ? '' : 'none'
  }

  private scroll(): void {
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight
  }
}

// ── small DOM helpers ──────────────────────────────────────────────────────────

function labeled(label: string, control: HTMLElement): HTMLElement {
  const wrap = document.createElement('label')
  wrap.className = 'agent__field'
  const span = document.createElement('span')
  span.className = 'agent__field-label'
  span.textContent = label
  wrap.append(span, control)
  return wrap
}

function field(label: string, value: string): { wrap: HTMLElement; input: HTMLInputElement } {
  const input = document.createElement('input')
  input.className = 'ctl'
  input.type = 'text'
  input.value = value
  return { wrap: labeled(label, input), input }
}

function summarizeInput(input: Record<string, unknown>): string {
  if (typeof input.path === 'string') return input.path
  if (typeof input.query === 'string') return `"${input.query}"`
  return ''
}

function previewInput(input: Record<string, unknown>): string {
  if (typeof input.content === 'string') return input.content.slice(0, 600)
  if (typeof input.old_string === 'string') {
    return `- ${String(input.old_string).slice(0, 300)}\n+ ${String(input.new_string ?? '').slice(0, 300)}`
  }
  return ''
}
