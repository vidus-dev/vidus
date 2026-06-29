import { describe, it, expect } from 'vitest'
import { groupReferences, type Reference } from '../src/renderer/src/services/references'

describe('groupReferences', () => {
  it('returns an empty list for no references', () => {
    expect(groupReferences([])).toEqual([])
  })

  it('groups references by file', () => {
    const refs: Reference[] = [
      { path: 'b.ts', line: 3, character: 1 },
      { path: 'a.ts', line: 0, character: 0 },
      { path: 'b.ts', line: 1, character: 2 }
    ]
    const grouped = groupReferences(refs)
    expect(grouped.map((g) => g.path)).toEqual(['a.ts', 'b.ts'])
    expect(grouped[1].items).toHaveLength(2)
  })

  it('sorts files by path and items by position', () => {
    const refs: Reference[] = [
      { path: 'z.ts', line: 5, character: 0 },
      { path: 'a.ts', line: 2, character: 4 },
      { path: 'a.ts', line: 2, character: 1 },
      { path: 'a.ts', line: 0, character: 9 }
    ]
    const grouped = groupReferences(refs)
    expect(grouped[0].path).toBe('a.ts')
    expect(grouped[0].items).toEqual([
      { path: 'a.ts', line: 0, character: 9 },
      { path: 'a.ts', line: 2, character: 1 },
      { path: 'a.ts', line: 2, character: 4 }
    ])
  })

  it('does not mutate the input array', () => {
    const refs: Reference[] = [
      { path: 'a.ts', line: 2, character: 0 },
      { path: 'a.ts', line: 1, character: 0 }
    ]
    const copy = refs.slice()
    groupReferences(refs)
    expect(refs).toEqual(copy)
  })
})
