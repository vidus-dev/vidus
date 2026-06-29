import Anthropic from '@anthropic-ai/sdk'
import type { ModelProvider, ProviderContext } from './types'

/** Claude backend — streaming tool-use loop via the official SDK. */
export class AnthropicProvider implements ModelProvider {
  private client: Anthropic
  private messages: Anthropic.MessageParam[] = []

  constructor(
    private model: string,
    apiKey: string
  ) {
    this.client = new Anthropic({ apiKey })
  }

  reset(): void {
    this.messages = []
  }

  async runTurn(userText: string, ctx: ProviderContext): Promise<void> {
    const tools: Anthropic.Tool[] = ctx.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.parameters as Anthropic.Tool.InputSchema
    }))

    this.messages.push({ role: 'user', content: userText })

    for (;;) {
      if (ctx.signal.aborted) return
      ctx.emit({ type: 'assistant-start' })
      const stream = this.client.messages.stream(
        {
          model: this.model,
          max_tokens: 16000,
          thinking: { type: 'adaptive' },
          output_config: { effort: 'xhigh' },
          system: ctx.system,
          tools,
          messages: this.messages
        },
        { signal: ctx.signal }
      )
      stream.on('text', (delta) => ctx.emit({ type: 'text', delta }))
      const msg = await stream.finalMessage()
      this.messages.push({ role: 'assistant', content: msg.content })

      if (msg.stop_reason !== 'tool_use') {
        ctx.emit({ type: 'done' })
        return
      }

      const results: Anthropic.ToolResultBlockParam[] = []
      for (const block of msg.content) {
        if (block.type !== 'tool_use') continue
        const r = await ctx.executeTool(
          block.id,
          block.name,
          block.input as Record<string, unknown>
        )
        results.push({
          type: 'tool_result',
          tool_use_id: block.id,
          content: r.content,
          is_error: r.isError
        })
      }
      this.messages.push({ role: 'user', content: results })
    }
  }
}
