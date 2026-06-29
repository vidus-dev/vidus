import type { ModelProvider, ProviderContext } from './types'

interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content?: string | null
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[]
  tool_call_id?: string
}

/**
 * OpenAI-compatible backend (Chat Completions). Works for OpenAI itself and for
 * any server that speaks the same API — Ollama, LM Studio, vLLM, etc. — by
 * varying the base URL and key. Non-streaming for simplicity (emits each
 * assistant message as one chunk).
 */
export class OpenAICompatibleProvider implements ModelProvider {
  private messages: OpenAIMessage[] = []

  constructor(
    private model: string,
    private apiKey: string,
    private baseURL: string
  ) {}

  reset(): void {
    this.messages = []
  }

  async runTurn(userText: string, ctx: ProviderContext): Promise<void> {
    if (this.messages.length === 0) this.messages.push({ role: 'system', content: ctx.system })
    this.messages.push({ role: 'user', content: userText })

    const tools = ctx.tools.map((t) => ({
      type: 'function' as const,
      function: { name: t.name, description: t.description, parameters: t.parameters }
    }))

    for (;;) {
      if (ctx.signal.aborted) return
      ctx.emit({ type: 'assistant-start' })

      const res = await fetch(`${this.baseURL.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        signal: ctx.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {})
        },
        body: JSON.stringify({
          model: this.model,
          messages: this.messages,
          tools,
          tool_choice: 'auto'
        })
      })

      if (!res.ok) {
        const body = await res.text()
        throw new Error(`API error ${res.status}: ${body.slice(0, 300)}`)
      }

      const data = (await res.json()) as { choices?: { message?: OpenAIMessage }[] }
      const message = data.choices?.[0]?.message
      if (!message) throw new Error('No response from model')

      this.messages.push(message)
      if (message.content) ctx.emit({ type: 'text', delta: message.content })

      const toolCalls = message.tool_calls ?? []
      if (toolCalls.length === 0) {
        ctx.emit({ type: 'done' })
        return
      }

      for (const call of toolCalls) {
        let input: Record<string, unknown> = {}
        try {
          input = JSON.parse(call.function.arguments || '{}')
        } catch {
          // leave input empty on malformed arguments
        }
        const r = await ctx.executeTool(call.id, call.function.name, input)
        this.messages.push({ role: 'tool', tool_call_id: call.id, content: r.content })
      }
    }
  }
}
