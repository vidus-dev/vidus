import { describe, expect, it } from 'vitest'
import {
  computeZone,
  findGroupWithPanel,
  findNode,
  findParent,
  firstGroup,
  normalizeNode,
  uid,
  type LayoutNode,
  type SplitNode
} from '../src/renderer/src/workbench/layout'

function sampleTree(): LayoutNode {
  return {
    kind: 'split',
    id: 'root',
    dir: 'row',
    sizes: [0.5, 0.5],
    children: [
      { kind: 'tabs', id: 'g1', panels: ['p1', 'p2'], active: 'p1' },
      { kind: 'tabs', id: 'g2', panels: ['p3'], active: 'p3' }
    ]
  }
}

describe('layout tree queries', () => {
  it('findGroupWithPanel locates the owning group', () => {
    const t = sampleTree()
    expect(findGroupWithPanel(t, 'p2')?.id).toBe('g1')
    expect(findGroupWithPanel(t, 'p3')?.id).toBe('g2')
    expect(findGroupWithPanel(t, 'missing')).toBeNull()
  })

  it('findNode finds nodes by id at any depth', () => {
    const t = sampleTree()
    expect(findNode(t, 'root')?.id).toBe('root')
    expect(findNode(t, 'g2')?.id).toBe('g2')
    expect(findNode(t, 'nope')).toBeNull()
  })

  it('findParent returns the containing split', () => {
    const t = sampleTree()
    expect(findParent(t, 'g1')?.id).toBe('root')
    expect(findParent(t, 'root')).toBeNull()
  })

  it('firstGroup descends to the first tab group', () => {
    expect(firstGroup(sampleTree()).id).toBe('g1')
  })
})

describe('uid', () => {
  it('produces unique, prefixed ids', () => {
    const a = uid('p')
    const b = uid('p')
    expect(a).not.toBe(b)
    expect(a.startsWith('p_')).toBe(true)
  })
})

describe('normalizeNode', () => {
  const tabs = (id: string, ...panels: string[]): LayoutNode => ({
    kind: 'tabs',
    id,
    panels,
    active: panels[0] ?? ''
  })

  it('flattens a same-direction nested split (no infinite nesting)', () => {
    const tree: LayoutNode = {
      kind: 'split',
      id: 'root',
      dir: 'row',
      sizes: [0.5, 0.5],
      children: [
        tabs('g1', 'a'),
        {
          kind: 'split',
          id: 's2',
          dir: 'row',
          sizes: [0.5, 0.5],
          children: [tabs('g2', 'b'), tabs('g3', 'c')]
        }
      ]
    }
    const out = normalizeNode(tree) as SplitNode
    expect(out.kind).toBe('split')
    expect(out.children.map((c) => c.id)).toEqual(['g1', 'g2', 'g3'])
    expect(out.sizes.reduce((a, b) => a + b, 0)).toBeCloseTo(1)
    expect(out.sizes[1]).toBeCloseTo(0.25) // 0.5 slot split in half
  })

  it('keeps a different-direction nested split intact', () => {
    const inner: SplitNode = {
      kind: 'split',
      id: 's2',
      dir: 'col',
      sizes: [0.5, 0.5],
      children: [tabs('g2', 'b'), tabs('g3', 'c')]
    }
    const tree: LayoutNode = {
      kind: 'split',
      id: 'root',
      dir: 'row',
      sizes: [0.5, 0.5],
      children: [tabs('g1', 'a'), inner]
    }
    const out = normalizeNode(tree) as SplitNode
    expect(out.children.map((c) => c.id)).toEqual(['g1', 's2'])
  })

  it('drops empty groups and collapses a single-child split', () => {
    const tree: LayoutNode = {
      kind: 'split',
      id: 'root',
      dir: 'row',
      sizes: [0.5, 0.5],
      children: [tabs('g1', 'a'), tabs('gEmpty')]
    }
    const out = normalizeNode(tree)
    // empty group dropped → single child left → collapse to that group
    expect(out.kind).toBe('tabs')
    expect(out.id).toBe('g1')
  })

  it('renormalizes sizes to sum to ~1', () => {
    const tree: LayoutNode = {
      kind: 'split',
      id: 'root',
      dir: 'row',
      sizes: [2, 2], // unnormalized
      children: [tabs('g1', 'a'), tabs('g2', 'b')]
    }
    const out = normalizeNode(tree) as SplitNode
    expect(out.sizes.reduce((a, b) => a + b, 0)).toBeCloseTo(1)
  })
})

describe('computeZone', () => {
  const rect = { left: 0, top: 0, width: 100, height: 100 } as DOMRect

  it('classifies edges and center', () => {
    expect(computeZone(rect, 5, 50)).toBe('left')
    expect(computeZone(rect, 95, 50)).toBe('right')
    expect(computeZone(rect, 50, 5)).toBe('top')
    expect(computeZone(rect, 50, 95)).toBe('bottom')
    expect(computeZone(rect, 50, 50)).toBe('center')
  })
})
