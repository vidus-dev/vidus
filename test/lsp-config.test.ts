import { describe, it, expect } from 'vitest'
import { parseLspServers } from '../src/renderer/src/services/lsp-config'

describe('parseLspServers', () => {
  it('returns nothing for absent or malformed input', () => {
    expect(parseLspServers(null)).toEqual({})
    expect(parseLspServers('{ not json')).toEqual({})
    expect(parseLspServers(JSON.stringify({}))).toEqual({})
  })

  it('parses command + args per language', () => {
    const text = JSON.stringify({
      servers: {
        rust: { command: 'rust-analyzer' },
        go: { command: 'gopls', args: ['serve'] }
      }
    })
    expect(parseLspServers(text)).toEqual({
      rust: { cmd: 'rust-analyzer', args: [] },
      go: { cmd: 'gopls', args: ['serve'] }
    })
  })

  it('skips entries without a valid command', () => {
    const text = JSON.stringify({
      servers: { a: { args: ['x'] }, b: { command: '' }, c: { command: '  ' } }
    })
    expect(parseLspServers(text)).toEqual({})
  })

  it('ignores non-string args', () => {
    const text = JSON.stringify({ servers: { rust: { command: 'ra', args: [1, 2] } } })
    expect(parseLspServers(text)).toEqual({ rust: { cmd: 'ra', args: [] } })
  })
})
