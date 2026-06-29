import { describe, expect, it } from 'vitest'
import {
  compileQuery,
  type FindOptions,
  type Matcher
} from '../src/renderer/src/editor/find-matcher'

const opts = (o: Partial<FindOptions> = {}): FindOptions => ({
  caseSensitive: false,
  regex: false,
  wholeWord: false,
  ...o
})

function matcher(query: string, o: Partial<FindOptions> = {}): Matcher {
  const r = compileQuery(query, opts(o))
  if ('error' in r) throw new Error(r.error)
  return r.matcher
}

describe('compileQuery — literal', () => {
  it('finds all case-insensitive occurrences by default', () => {
    expect(matcher('ab').find('ab AB xab')).toEqual([
      { start: 0, end: 2 },
      { start: 3, end: 5 },
      { start: 7, end: 9 }
    ])
  })

  it('respects case sensitivity', () => {
    expect(matcher('AB', { caseSensitive: true }).find('ab AB')).toEqual([{ start: 3, end: 5 }])
  })

  it('treats regex metacharacters literally', () => {
    expect(matcher('a.c').find('a.c abc')).toEqual([{ start: 0, end: 3 }])
  })

  it('replacement is verbatim (no $ substitution in literal mode)', () => {
    expect(matcher('x').replace('x', '$1+')).toBe('$1+')
  })

  it('empty query matches nothing', () => {
    expect(matcher('').find('anything')).toEqual([])
  })
})

describe('compileQuery — whole word', () => {
  it('matches only standalone words', () => {
    expect(matcher('cat', { wholeWord: true }).find('cat category cat')).toEqual([
      { start: 0, end: 3 },
      { start: 13, end: 16 }
    ])
  })
})

describe('compileQuery — regex', () => {
  it('matches a pattern', () => {
    expect(matcher('\\d+', { regex: true }).find('a12 b345')).toEqual([
      { start: 1, end: 3 },
      { start: 5, end: 8 }
    ])
  })

  it('resolves capture groups in replacement', () => {
    const m = matcher('(\\w+)=(\\w+)', { regex: true })
    expect(m.replace('key=val', '$2:$1')).toBe('val:key')
  })

  it('does not hang on zero-width matches', () => {
    const found = matcher('x*', { regex: true }).find('axbx')
    expect(found.length).toBeGreaterThan(0) // terminates
  })

  it('reports an error for an invalid pattern', () => {
    const r = compileQuery('(unclosed', opts({ regex: true }))
    expect('error' in r).toBe(true)
  })

  it('combines whole-word with regex', () => {
    expect(matcher('\\w+', { regex: true, wholeWord: true }).find('hi there')).toEqual([
      { start: 0, end: 2 },
      { start: 3, end: 8 }
    ])
  })
})
