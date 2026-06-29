import { describe, expect, it } from 'vitest'
import { LineState, tokenizeLine } from '../src/renderer/src/lang/tokenizer'
import { getLanguageDef, getLanguageId } from '../src/renderer/src/lang/languages'

const ts = getLanguageDef('typescript')

describe('getLanguageId', () => {
  it('maps extensions to language ids', () => {
    expect(getLanguageId('a/b/c.ts')).toBe('typescript')
    expect(getLanguageId('x.py')).toBe('python')
    expect(getLanguageId('styles.css')).toBe('css')
    expect(getLanguageId('README')).toBe('plaintext')
  })
})

describe('tokenizeLine', () => {
  it('tags keywords, and detects a function call', () => {
    const { tokens } = tokenizeLine('const x = foo()', LineState.Default, ts)
    const types = tokens.map((t) => t.type)
    expect(types).toContain('keyword') // const
    expect(types).toContain('function') // foo(
  })

  it('carries a block comment across lines via end state', () => {
    const first = tokenizeLine('/* start', LineState.Default, ts)
    expect(first.endState).toBe(LineState.BlockComment)
    const second = tokenizeLine('still comment */ const', LineState.BlockComment, ts)
    expect(second.endState).toBe(LineState.Default)
    expect(second.tokens[0].type).toBe('comment')
  })

  it('handles an unterminated string within a single line', () => {
    const { tokens, endState } = tokenizeLine('"unterminated', LineState.Default, ts)
    expect(endState).toBe(LineState.Default)
    expect(tokens[0].type).toBe('string')
  })

  it('carries an unterminated template literal across lines', () => {
    const first = tokenizeLine('const t = `line one', LineState.Default, ts)
    expect(first.endState).toBe(LineState.Template)
  })
})
