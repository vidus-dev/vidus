import { describe, expect, it } from 'vitest'
import { CommandRegistry, fuzzyScore } from '../src/renderer/src/services/commands'

describe('fuzzyScore', () => {
  it('returns -1 when the query is not a subsequence', () => {
    expect(fuzzyScore('xyz', 'Reset Layout')).toBe(-1)
  })

  it('matches subsequences and scores word-start hits higher', () => {
    expect(fuzzyScore('rl', 'Reset Layout')).toBeGreaterThan(0)
    // "rl" hitting two word-starts should beat the same letters mid-word
    expect(fuzzyScore('rl', 'Reset Layout')).toBeGreaterThan(fuzzyScore('rl', 'Curl Handler'))
  })

  it('an empty query scores 0', () => {
    expect(fuzzyScore('', 'anything')).toBe(0)
  })
})

describe('CommandRegistry', () => {
  it('registers, lists, and runs commands by id', () => {
    const reg = new CommandRegistry()
    let ran = 0
    reg.register({ id: 'a', title: 'Alpha', run: () => (ran += 1) })
    reg.register({ id: 'b', title: 'Beta', run: () => (ran += 10) })
    expect(reg.all().map((c) => c.id)).toEqual(['a', 'b'])
    reg.run('b')
    expect(ran).toBe(10)
  })

  it('running an unknown id is a no-op', () => {
    const reg = new CommandRegistry()
    expect(() => reg.run('missing')).not.toThrow()
  })
})
