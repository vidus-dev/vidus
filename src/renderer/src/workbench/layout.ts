/**
 * The layout tree — the heart of the dockable workbench.
 *
 * There are NO special regions. The whole workbench is a recursive tree of
 * `SplitNode`s (rows/columns) and `TabGroupNode`s (stacks of tabbed panels).
 * A panel is just an id; its metadata lives in the DockManager's panel map.
 * The tree is plain data, so it serializes straight to JSON for persistence.
 */

export type Direction = 'row' | 'col'
export type Zone = 'center' | 'left' | 'right' | 'top' | 'bottom'

export interface SplitNode {
  kind: 'split'
  id: string
  dir: Direction
  children: LayoutNode[]
  /** Fractions, one per child, summing to ~1. */
  sizes: number[]
}

export interface TabGroupNode {
  kind: 'tabs'
  id: string
  panels: string[]
  active: string
}

export type LayoutNode = SplitNode | TabGroupNode

export interface PanelMeta {
  id: string
  viewType: string
  title: string
  /** View-specific state, e.g. { path } for a file-backed editor. */
  params?: Record<string, unknown>
}

// Unique within a session; salted so ids minted this run never collide with
// ids restored from a previous run's persisted layout.
const SALT = Math.floor(performance.now())
let counter = 0
export function uid(prefix: string): string {
  counter += 1
  return `${prefix}_${SALT}_${counter}`
}

export function findGroupWithPanel(node: LayoutNode, panelId: string): TabGroupNode | null {
  if (node.kind === 'tabs') return node.panels.includes(panelId) ? node : null
  for (const child of node.children) {
    const found = findGroupWithPanel(child, panelId)
    if (found) return found
  }
  return null
}

export function findNode(node: LayoutNode, id: string): LayoutNode | null {
  if (node.id === id) return node
  if (node.kind === 'split') {
    for (const child of node.children) {
      const found = findNode(child, id)
      if (found) return found
    }
  }
  return null
}

export function findParent(root: LayoutNode, id: string): SplitNode | null {
  if (root.kind !== 'split') return null
  for (const child of root.children) {
    if (child.id === id) return root
    const found = findParent(child, id)
    if (found) return found
  }
  return null
}

export function firstGroup(node: LayoutNode): TabGroupNode {
  return node.kind === 'tabs' ? node : firstGroup(node.children[0])
}

/**
 * Recursively normalize a layout subtree so it stays flat and well-proportioned:
 *  - flatten a child split that shares the parent's direction (no infinite nesting),
 *  - drop empty tab groups,
 *  - collapse a split with a single child into that child,
 *  - renormalize sizes to sum to ~1.
 * Pure: returns a new node, preserving ids so live panels aren't remounted.
 */
export function normalizeNode(node: LayoutNode): LayoutNode {
  if (node.kind !== 'split') return node

  const normalized = node.children.map(normalizeNode)
  const children: LayoutNode[] = []
  const sizes: number[] = []

  normalized.forEach((child, i) => {
    const size = node.sizes[i] ?? 1 / normalized.length
    if (child.kind === 'tabs' && child.panels.length === 0) return // drop empty group
    if (child.kind === 'split' && child.dir === node.dir) {
      // Inline same-direction grandchildren, scaling their sizes into this slot.
      const csum = child.sizes.reduce((a, b) => a + b, 0) || 1
      child.children.forEach((gc, j) => {
        children.push(gc)
        sizes.push(size * ((child.sizes[j] ?? 1 / child.children.length) / csum))
      })
    } else {
      children.push(child)
      sizes.push(size)
    }
  })

  if (children.length === 1) return children[0]
  if (children.length === 0) return node // degenerate; empty-state path handles display

  const sum = sizes.reduce((a, b) => a + b, 0) || 1
  return { ...node, children, sizes: sizes.map((s) => s / sum) }
}

/** Which drop zone the pointer is over, given a group's rect. */
export function computeZone(rect: DOMRect, x: number, y: number): Zone {
  const rx = (x - rect.left) / rect.width
  const ry = (y - rect.top) / rect.height
  const edge = 0.25
  if (rx < edge) return 'left'
  if (rx > 1 - edge) return 'right'
  if (ry < edge) return 'top'
  if (ry > 1 - edge) return 'bottom'
  return 'center'
}
