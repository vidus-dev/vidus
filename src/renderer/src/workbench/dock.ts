import {
  computeZone,
  findGroupWithPanel,
  findNode,
  findParent,
  firstGroup,
  normalizeNode,
  uid,
  type LayoutNode,
  type PanelMeta,
  type SplitNode,
  type TabGroupNode,
  type Zone
} from './layout'
import { showContextMenu } from './context-menu'

/** A mounted view inside a panel. The view owns its own DOM and lifecycle. */
export interface ViewInstance {
  dispose?(): void
  focus?(): void
}

/** What a view receives at mount: its params plus hooks back into the workbench. */
export interface ViewContext {
  params?: Record<string, unknown>
  openFile(path: string, title: string): void
  setTitle(title: string): void
  setDirty(dirty: boolean): void
  /** Merge into this panel's persisted params (e.g. a new file's path after Save As). */
  setParams(params: Record<string, unknown>): void
}

export interface ViewDef {
  mount(container: HTMLElement, ctx: ViewContext): ViewInstance
}

export type ViewRegistry = Record<string, ViewDef>

/** A panel detached from the dock tree, floating freely over the workbench. */
export interface FloatPanel {
  id: string
  x: number
  y: number
  w: number
  h: number
}

export interface SerializedLayout {
  root: LayoutNode
  panels: PanelMeta[]
  /** Panels floating above the dock (not in `root`). */
  floats?: FloatPanel[]
  /** Schema version; a mismatch on load discards the persisted layout. */
  version?: number
}

const MIN_FRACTION = 0.08
const LAYOUT_VERSION = 2
const FLOAT_MIN = 160

/**
 * The from-scratch dock manager.
 *
 * Renders the layout tree to nested flex boxes. Panel view instances are
 * created lazily and kept alive in a map — when the layout changes we re-parent
 * the SAME DOM nodes rather than recreating them, so the editor never loses its
 * text or cursor while you drag panels around.
 */
export class DockManager {
  private rootEl: HTMLElement
  private registry: ViewRegistry
  private storageKey: string
  private fallback: SerializedLayout

  private root: LayoutNode
  private panels = new Map<string, PanelMeta>()
  private mounted = new Map<string, { element: HTMLElement; instance: ViewInstance }>()
  private dirtyPanels = new Set<string>()
  private floats: FloatPanel[] = []
  /** Recently closed panels, for "Reopen Closed Tab" (most-recent last). */
  private closed: { viewType: string; title: string; params?: Record<string, unknown> }[] = []
  /** Observers notified when the panel set / active tab / dirty state changes. */
  private changeListeners = new Set<() => void>()
  /** When locked, panels can't be dragged to re-dock (prevents accidental moves). */
  private locked = false

  constructor(
    parent: HTMLElement,
    registry: ViewRegistry,
    fallback: SerializedLayout,
    storageKey = 'vidus.layout'
  ) {
    this.rootEl = document.createElement('div')
    this.rootEl.className = 'dock'
    parent.appendChild(this.rootEl)

    this.registry = registry
    this.storageKey = storageKey
    this.fallback = fallback

    const restored = this.load()
    const init = restored ?? clone(fallback)
    this.root = init.root
    for (const panel of init.panels) this.panels.set(panel.id, panel)
    this.floats = init.floats ?? []
    this.locked = localStorage.getItem('vidus.layoutLocked') === '1'

    this.render()
    this.save()
  }

  /** Open a file in the editor area: focus its tab if already open, else add one. */
  openFile(path: string, title: string): void {
    for (const [id, meta] of this.panels) {
      if (meta.viewType === 'editor' && meta.params?.path === path) {
        this.activatePanel(id)
        return
      }
    }
    const id = uid('p')
    this.panels.set(id, { id, viewType: 'editor', title, params: { path } })
    const group = this.editorGroup()
    group.panels.push(id)
    group.active = id
    this.render()
    this.save()
  }

  /** Open a fresh panel of a given view type (e.g. a new terminal or new file). */
  openView(viewType: string, title: string, params?: Record<string, unknown>): void {
    const id = uid('p')
    this.panels.set(id, { id, viewType, title, params })
    const group = this.editorGroup()
    group.panels.push(id)
    group.active = id
    this.render()
    this.save()
  }

  /** Activate an existing panel of `viewType`, or open one (for singletons like Explorer). */
  focusOrOpenView(viewType: string, title: string): void {
    for (const [id, meta] of this.panels) {
      if (meta.viewType === viewType) {
        this.activatePanel(id)
        return
      }
    }
    this.openView(viewType, title)
  }

  /** Reopen the most recently closed panel (file editors dedupe by path). */
  reopenClosed(): void {
    const last = this.closed.pop()
    if (!last) return
    if (last.viewType === 'editor' && typeof last.params?.path === 'string') {
      this.openFile(last.params.path, last.title)
    } else {
      this.openView(last.viewType, last.title, last.params)
    }
  }

  private activatePanel(id: string): void {
    const group = findGroupWithPanel(this.root, id)
    if (group) {
      group.active = id
      this.render()
    }
  }

  /** The group new files open into: one that already holds an editor, else the first group. */
  private editorGroup(): TabGroupNode {
    const walk = (node: LayoutNode): TabGroupNode | null => {
      if (node.kind === 'tabs') {
        return node.panels.some((p) => this.panels.get(p)?.viewType === 'editor') ? node : null
      }
      for (const child of node.children) {
        const found = walk(child)
        if (found) return found
      }
      return null
    }
    return walk(this.root) ?? firstGroup(this.root)
  }

  private setPanelTitle(id: string, title: string): void {
    const meta = this.panels.get(id)
    if (meta) {
      meta.title = title
      this.render()
      this.save()
    }
  }

  private setPanelDirty(id: string, dirty: boolean): void {
    if (dirty) this.dirtyPanels.add(id)
    else this.dirtyPanels.delete(id)
    this.render()
  }

  private setPanelParams(id: string, params: Record<string, unknown>): void {
    const meta = this.panels.get(id)
    if (meta) {
      meta.params = { ...meta.params, ...params }
      this.save()
    }
  }

  resetLayout(): void {
    for (const { instance, element } of this.mounted.values()) {
      instance.dispose?.()
      element.remove()
    }
    this.mounted.clear()
    this.panels.clear()
    this.floats = []

    const init = clone(this.fallback)
    this.root = init.root
    for (const panel of init.panels) this.panels.set(panel.id, panel)
    this.floats = init.floats ?? []

    this.render()
    this.save()
  }

  // ── Rendering ───────────────────────────────────────────────────────────

  private render(): void {
    // Keep the tree healthy: merge adjacent same-direction splits, drop empty
    // groups, collapse single-child splits, renormalize sizes. This is what stops
    // edge-drops from deepening nesting forever ("dragging messes the layout").
    this.root = normalizeNode(this.root)
    this.rootEl.classList.toggle('dock-locked', this.locked)

    // Detach (but keep) all live panel elements, then rebuild the chrome and
    // re-attach them where the tree says they belong. Detaching a node blurs any
    // focused descendant (e.g. the editor's textarea), so remember which panel
    // held focus and restore it after re-attaching — otherwise typing dies after
    // the first keystroke (which triggers a dirty-state re-render).
    const active = document.activeElement
    let refocus: ViewInstance | null = null
    for (const { element, instance } of this.mounted.values()) {
      if (active && element.contains(active)) refocus = instance
      element.remove()
    }
    const children: HTMLElement[] = [
      this.panels.size === 0 ? this.renderEmptyState() : this.renderNode(this.root)
    ]
    if (this.floats.length) children.push(this.renderFloatLayer())
    this.rootEl.replaceChildren(...children)
    refocus?.focus?.()
    for (const cb of this.changeListeners) cb()
  }

  /** Subscribe to panel/tab changes (e.g. the explorer's Open Editors list). */
  onLayoutChange(cb: () => void): () => void {
    this.changeListeners.add(cb)
    return () => this.changeListeners.delete(cb)
  }

  /** Open editor panels (path-backed + untitled), with active/dirty flags. */
  listEditors(): Array<{
    id: string
    title: string
    path?: string
    dirty: boolean
    active: boolean
  }> {
    const activeIds = new Set<string>()
    const walk = (node: LayoutNode): void => {
      if (node.kind === 'tabs') {
        if (node.active) activeIds.add(node.active)
      } else if (node.kind === 'split') {
        node.children.forEach(walk)
      }
    }
    walk(this.root)
    const out: Array<{
      id: string
      title: string
      path?: string
      dirty: boolean
      active: boolean
    }> = []
    for (const [id, meta] of this.panels) {
      if (meta.viewType !== 'editor') continue
      const path = typeof meta.params?.path === 'string' ? meta.params.path : undefined
      out.push({
        id,
        title: meta.title,
        path,
        dirty: this.dirtyPanels.has(id),
        active: activeIds.has(id)
      })
    }
    return out
  }

  /** Activate (focus the tab of) an existing panel by id. */
  focusPanel(id: string): void {
    this.activatePanel(id)
  }

  /** Close a panel by id (honours the unsaved-changes guard). */
  closePanelById(id: string): void {
    this.closePanel(id)
  }

  // ── Floating panels ──────────────────────────────────────────────────────

  /** Detach a docked panel into a free-floating window over the workbench. */
  private floatPanel(panelId: string): void {
    if (this.floats.some((f) => f.id === panelId)) return
    this.removePanel(panelId) // take it out of the dock tree
    const n = this.floats.length
    this.floats.push({ id: panelId, x: 80 + n * 28, y: 80 + n * 28, w: 520, h: 360 })
    this.render()
    this.save()
  }

  /** Return a floating panel to the dock. */
  private dockFloat(panelId: string): void {
    this.floats = this.floats.filter((f) => f.id !== panelId)
    const group = this.editorGroup()
    group.panels.push(panelId)
    group.active = panelId
    this.render()
    this.save()
  }

  private renderFloatLayer(): HTMLElement {
    const layer = document.createElement('div')
    layer.className = 'dock-floats'
    for (const f of this.floats) {
      const meta = this.panels.get(f.id)
      const win = document.createElement('div')
      win.className = 'dock-float'
      win.style.left = `${f.x}px`
      win.style.top = `${f.y}px`
      win.style.width = `${f.w}px`
      win.style.height = `${f.h}px`

      const header = document.createElement('div')
      header.className = 'dock-float__header'
      const title = document.createElement('span')
      title.className = 'dock-float__title'
      title.textContent = meta?.title ?? f.id
      const dockBtn = mkFloatBtn('⊡', 'Dock', () => this.dockFloat(f.id))
      const closeBtn = mkFloatBtn('×', 'Close', () => this.closePanel(f.id))
      header.append(title, dockBtn, closeBtn)
      header.addEventListener('pointerdown', (e) => this.startFloatMove(e, f))

      const content = document.createElement('div')
      content.className = 'dock-float__content'
      content.appendChild(this.getPanelElement(f.id))

      const grip = document.createElement('div')
      grip.className = 'dock-float__resize'
      grip.addEventListener('pointerdown', (e) => this.startFloatResize(e, f))

      win.append(header, content, grip)
      layer.appendChild(win)
    }
    return layer
  }

  private startFloatMove(e: PointerEvent, f: FloatPanel): void {
    if (this.locked) return
    if (e.button !== 0) return
    e.preventDefault()
    const startX = e.clientX
    const startY = e.clientY
    const ox = f.x
    const oy = f.y
    const onMove = (ev: PointerEvent): void => {
      f.x = Math.max(0, ox + ev.clientX - startX)
      f.y = Math.max(0, oy + ev.clientY - startY)
      const win = this.floatEl(f.id)
      if (win) {
        win.style.left = `${f.x}px`
        win.style.top = `${f.y}px`
      }
    }
    const onUp = (): void => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      this.save()
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  private startFloatResize(e: PointerEvent, f: FloatPanel): void {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const startY = e.clientY
    const ow = f.w
    const oh = f.h
    const onMove = (ev: PointerEvent): void => {
      f.w = Math.max(FLOAT_MIN, ow + ev.clientX - startX)
      f.h = Math.max(FLOAT_MIN, oh + ev.clientY - startY)
      const win = this.floatEl(f.id)
      if (win) {
        win.style.width = `${f.w}px`
        win.style.height = `${f.h}px`
      }
    }
    const onUp = (): void => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      this.save()
    }
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  private floatEl(panelId: string): HTMLElement | null {
    return this.mounted.get(panelId)?.element.closest('.dock-float') ?? null
  }

  /** Shown when every panel has been closed — a way back instead of a blank void. */
  private renderEmptyState(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'dock-empty'
    const title = document.createElement('div')
    title.className = 'dock-empty__title'
    title.textContent = 'No open panels'
    const actions = document.createElement('div')
    actions.className = 'dock-empty__actions'
    const add = (label: string, run: () => void): void => {
      const b = document.createElement('button')
      b.className = 'chip'
      b.type = 'button'
      b.textContent = label
      b.addEventListener('click', run)
      actions.appendChild(b)
    }
    add('Explorer', () => this.focusOrOpenView('explorer', 'Explorer'))
    add('Agent', () => this.focusOrOpenView('agent', 'Agent'))
    add('Terminal', () => this.openView('terminal', 'Terminal'))
    add('Reset Layout', () => this.resetLayout())
    wrap.append(title, actions)
    return wrap
  }

  private renderNode(node: LayoutNode): HTMLElement {
    return node.kind === 'split' ? this.renderSplit(node) : this.renderGroup(node)
  }

  private renderSplit(node: SplitNode): HTMLElement {
    const el = document.createElement('div')
    el.className = `dock-split dock-split--${node.dir}`
    el.dataset.id = node.id

    node.children.forEach((child, i) => {
      const cell = document.createElement('div')
      cell.className = 'dock-cell'
      cell.dataset.cell = String(i)
      cell.style.flexGrow = String(node.sizes[i] ?? 1)
      cell.style.flexBasis = '0'
      cell.appendChild(this.renderNode(child))
      el.appendChild(cell)

      if (i < node.children.length - 1) {
        const resizer = document.createElement('div')
        resizer.className = `dock-resizer dock-resizer--${node.dir}`
        resizer.addEventListener('pointerdown', (e) => this.startResize(e, node.id, i))
        el.appendChild(resizer)
      }
    })

    return el
  }

  private renderGroup(node: TabGroupNode): HTMLElement {
    const el = document.createElement('div')
    el.className = 'dock-group'
    el.dataset.group = node.id

    const tabbar = document.createElement('div')
    tabbar.className = 'dock-tabs'

    for (const panelId of node.panels) {
      const meta = this.panels.get(panelId)
      const dirty = this.dirtyPanels.has(panelId)
      const tab = document.createElement('div')
      tab.className =
        'dock-tab' + (panelId === node.active ? ' is-active' : '') + (dirty ? ' is-dirty' : '')
      tab.dataset.panel = panelId

      const label = document.createElement('span')
      label.className = 'dock-tab__label'
      label.textContent = meta?.title ?? panelId
      tab.appendChild(label)

      if (dirty) {
        const dot = document.createElement('span')
        dot.className = 'dock-tab__dot'
        dot.textContent = '●'
        tab.appendChild(dot)
      }

      const close = document.createElement('button')
      close.className = 'dock-tab__close'
      close.type = 'button'
      close.textContent = '×'
      close.title = 'Close'
      close.addEventListener('pointerdown', (e) => e.stopPropagation())
      close.addEventListener('click', (e) => {
        e.stopPropagation()
        this.closePanel(panelId)
      })
      tab.appendChild(close)

      tab.addEventListener('pointerdown', (e) => this.onTabPointerDown(e, panelId, node.id))
      tab.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        const others = node.panels.filter((p) => p !== panelId)
        const all = [...node.panels]
        showContextMenu(e.clientX, e.clientY, [
          { label: 'Float', run: () => this.floatPanel(panelId) },
          'separator',
          { label: 'Close', run: () => this.closePanel(panelId) },
          {
            label: 'Close Others',
            run: () => others.forEach((p) => this.closePanel(p))
          },
          { label: 'Close All', danger: true, run: () => all.forEach((p) => this.closePanel(p)) }
        ])
      })
      tabbar.appendChild(tab)
    }

    const content = document.createElement('div')
    content.className = 'dock-content'
    if (node.active) content.appendChild(this.getPanelElement(node.active))

    el.append(tabbar, content)
    return el
  }

  /** Get (or lazily create) the persistent DOM + view instance for a panel. */
  private getPanelElement(panelId: string): HTMLElement {
    const existing = this.mounted.get(panelId)
    if (existing) return existing.element

    const host = document.createElement('div')
    host.className = 'dock-panel'

    let instance: ViewInstance = {}
    const meta = this.panels.get(panelId)
    if (meta) {
      const def = this.registry[meta.viewType]
      if (def) {
        const ctx: ViewContext = {
          params: meta.params,
          openFile: (p, t) => this.openFile(p, t),
          setTitle: (t) => this.setPanelTitle(panelId, t),
          setDirty: (d) => this.setPanelDirty(panelId, d),
          setParams: (p) => this.setPanelParams(panelId, p)
        }
        instance = def.mount(host, ctx)
      } else {
        host.textContent = `Unknown view: ${meta.viewType}`
      }
    }

    this.mounted.set(panelId, { element: host, instance })
    return host
  }

  // ── Tab interactions ─────────────────────────────────────────────────────

  private onTabPointerDown(e: PointerEvent, panelId: string, groupId: string): void {
    if (e.button !== 0) return

    const group = findNode(this.root, groupId)
    if (group && group.kind === 'tabs' && group.active !== panelId) {
      group.active = panelId
      this.render()
    }

    if (!this.locked) this.beginTabDrag(e, panelId)
  }

  /** Whether the layout is locked against drag-to-move. */
  isLocked(): boolean {
    return this.locked
  }

  /** Toggle the layout lock (persisted); returns the new state. */
  toggleLock(): boolean {
    this.locked = !this.locked
    localStorage.setItem('vidus.layoutLocked', this.locked ? '1' : '0')
    this.render()
    return this.locked
  }

  private beginTabDrag(e: PointerEvent, panelId: string): void {
    const startX = e.clientX
    const startY = e.clientY
    let dragging = false
    let ghost: HTMLElement | null = null
    let indicator: HTMLElement | null = null
    let targetGroupId = ''
    let zone: Zone = 'center'
    let dropIndex: number | null = null // set when hovering a tab bar → reorder/insert

    const onMove = (ev: PointerEvent): void => {
      if (!dragging) {
        if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 5) return
        dragging = true

        ghost = document.createElement('div')
        ghost.className = 'dock-drag-ghost'
        ghost.textContent = this.panels.get(panelId)?.title ?? panelId

        indicator = document.createElement('div')
        indicator.className = 'dock-drop-indicator'

        document.body.append(ghost, indicator)
        document.body.classList.add('dock-dragging')
      }

      if (ghost) {
        ghost.style.left = `${ev.clientX}px`
        ghost.style.top = `${ev.clientY}px`
      }

      if (!indicator) return
      const tabbar = (
        document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null
      )?.closest('.dock-tabs') as HTMLElement | null
      const groupEl = this.groupElementAt(ev.clientX, ev.clientY)

      if (tabbar && groupEl) {
        // Over a tab bar → reorder within / insert into this group (a thin caret).
        targetGroupId = groupEl.dataset.group ?? ''
        zone = 'center'
        dropIndex = tabInsertIndex(tabbar, ev.clientX, panelId)
        placeTabCaret(indicator, tabbar, dropIndex, panelId)
        indicator.style.display = 'block'
      } else if (groupEl) {
        // Over content → edge zones split, center stacks.
        targetGroupId = groupEl.dataset.group ?? ''
        dropIndex = null
        const rect = groupEl.getBoundingClientRect()
        zone = computeZone(rect, ev.clientX, ev.clientY)
        placeIndicator(indicator, rect, zone)
        indicator.style.display = 'block'
      } else {
        indicator.style.display = 'none'
        targetGroupId = ''
        dropIndex = null
      }
    }

    const onUp = (): void => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.body.classList.remove('dock-dragging')
      ghost?.remove()
      indicator?.remove()

      if (dragging && targetGroupId) {
        this.dockPanel(panelId, targetGroupId, zone, dropIndex ?? undefined)
        this.render()
        this.save()
      }
    }

    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  private groupElementAt(x: number, y: number): HTMLElement | null {
    const el = document.elementFromPoint(x, y) as HTMLElement | null
    return el?.closest('.dock-group') ?? null
  }

  /** True if any open panel has unsaved changes (used to guard quit/reload). */
  hasUnsavedChanges(): boolean {
    return this.dirtyPanels.size > 0
  }

  private closePanel(panelId: string): void {
    if (this.dirtyPanels.has(panelId)) {
      const title = this.panels.get(panelId)?.title ?? 'this file'
      if (!window.confirm(`${title} has unsaved changes. Close without saving?`)) return
    }
    const meta = this.panels.get(panelId)
    if (meta && meta.viewType !== 'terminal') {
      // remember for Reopen Closed Tab (terminals are transient, skip them)
      this.closed.push({ viewType: meta.viewType, title: meta.title, params: meta.params })
      if (this.closed.length > 20) this.closed.shift()
    }
    const m = this.mounted.get(panelId)
    if (m) {
      m.instance.dispose?.()
      m.element.remove()
      this.mounted.delete(panelId)
    }
    this.panels.delete(panelId)
    this.dirtyPanels.delete(panelId)
    this.floats = this.floats.filter((f) => f.id !== panelId)
    this.removePanel(panelId)
    this.render()
    this.save()
  }

  // ── Splitter resize ────────────────────────────────────────────────────────

  private startResize(e: PointerEvent, splitId: string, index: number): void {
    e.preventDefault()
    const split = findNode(this.root, splitId)
    if (!split || split.kind !== 'split') return

    const splitEl = (e.currentTarget as HTMLElement).parentElement
    if (!splitEl) return

    const rect = splitEl.getBoundingClientRect()
    const horizontal = split.dir === 'row'
    const total = horizontal ? rect.width : rect.height
    const startPos = horizontal ? e.clientX : e.clientY
    const a = split.sizes[index]
    const b = split.sizes[index + 1]
    const cellA = splitEl.querySelector<HTMLElement>(`[data-cell="${index}"]`)
    const cellB = splitEl.querySelector<HTMLElement>(`[data-cell="${index + 1}"]`)

    const onMove = (ev: PointerEvent): void => {
      const pos = horizontal ? ev.clientX : ev.clientY
      const delta = (pos - startPos) / total
      let na = a + delta
      let nb = b - delta
      if (na < MIN_FRACTION) {
        na = MIN_FRACTION
        nb = a + b - MIN_FRACTION
      } else if (nb < MIN_FRACTION) {
        nb = MIN_FRACTION
        na = a + b - MIN_FRACTION
      }
      split.sizes[index] = na
      split.sizes[index + 1] = nb
      if (cellA) cellA.style.flexGrow = String(na)
      if (cellB) cellB.style.flexGrow = String(nb)
    }

    const onUp = (): void => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', onUp)
      document.body.classList.remove('dock-resizing')
      this.save()
    }

    document.body.classList.add('dock-resizing')
    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerup', onUp)
  }

  // ── Tree mutations ─────────────────────────────────────────────────────────

  private dockPanel(panelId: string, targetGroupId: string, zone: Zone, index?: number): void {
    const sourceGroup = findGroupWithPanel(this.root, panelId)
    const initialTarget = findNode(this.root, targetGroupId)
    if (!initialTarget || initialTarget.kind !== 'tabs') return

    // No-op: the only panel, or a plain center drop onto its own group with no reorder.
    if (sourceGroup === initialTarget && initialTarget.panels.length === 1) return
    if (sourceGroup === initialTarget && zone === 'center' && index === undefined) return

    this.removePanel(panelId)

    // The target may have been collapsed away if it was the (now-empty) source.
    const found = findNode(this.root, targetGroupId)
    const targetGroup: TabGroupNode = found && found.kind === 'tabs' ? found : firstGroup(this.root)

    if (zone === 'center') {
      const at =
        index === undefined ? targetGroup.panels.length : Math.min(index, targetGroup.panels.length)
      targetGroup.panels.splice(at, 0, panelId)
      targetGroup.active = panelId
      return
    }

    const newGroup: TabGroupNode = {
      kind: 'tabs',
      id: uid('g'),
      panels: [panelId],
      active: panelId
    }
    const dir = zone === 'left' || zone === 'right' ? 'row' : 'col'
    const before = zone === 'left' || zone === 'top'
    const split: SplitNode = {
      kind: 'split',
      id: uid('s'),
      dir,
      children: before ? [newGroup, targetGroup] : [targetGroup, newGroup],
      sizes: before ? [0.3, 0.7] : [0.7, 0.3]
    }
    this.replaceNode(targetGroup.id, split)
  }

  private removePanel(panelId: string): void {
    const group = findGroupWithPanel(this.root, panelId)
    if (!group) return
    group.panels = group.panels.filter((p) => p !== panelId)
    if (group.active === panelId) group.active = group.panels[group.panels.length - 1] ?? ''
    if (group.panels.length === 0) this.removeNode(group.id)
  }

  private removeNode(nodeId: string): void {
    const parent = findParent(this.root, nodeId)
    if (!parent) return // it's the root — leave the (possibly empty) group in place

    const idx = parent.children.findIndex((c) => c.id === nodeId)
    if (idx < 0) return
    parent.children.splice(idx, 1)
    parent.sizes.splice(idx, 1)
    normalizeSizes(parent)

    // A split with a single child is redundant — collapse it.
    if (parent.children.length === 1) {
      this.replaceNode(parent.id, parent.children[0])
    }
  }

  private replaceNode(targetId: string, replacement: LayoutNode): void {
    if (this.root.id === targetId) {
      this.root = replacement
      return
    }
    const parent = findParent(this.root, targetId)
    if (!parent) return
    const idx = parent.children.findIndex((c) => c.id === targetId)
    if (idx >= 0) parent.children[idx] = replacement
  }

  // ── Persistence ──────────────────────────────────────────────────────────

  private save(): void {
    const data: SerializedLayout = {
      version: LAYOUT_VERSION,
      root: this.root,
      panels: [...this.panels.values()],
      floats: this.floats
    }
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(data))
    } catch {
      /* storage unavailable — ignore */
    }
  }

  private load(): SerializedLayout | null {
    try {
      const raw = localStorage.getItem(this.storageKey)
      if (!raw) return null
      const data = JSON.parse(raw) as SerializedLayout
      if (!data.root || !Array.isArray(data.panels)) return null
      // Discard layouts from an older schema or referencing unknown view types,
      // rather than rendering "Unknown view" placeholders.
      if (data.version !== LAYOUT_VERSION) return null
      if (data.panels.some((p) => !this.registry[p.viewType])) return null
      return data
    } catch {
      return null
    }
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function normalizeSizes(split: SplitNode): void {
  const n = split.children.length
  if (split.sizes.length !== n) {
    split.sizes = new Array(n).fill(1 / n)
    return
  }
  const sum = split.sizes.reduce((acc, v) => acc + v, 0) || 1
  split.sizes = split.sizes.map((s) => s / sum)
}

function placeIndicator(ind: HTMLElement, rect: DOMRect, zone: Zone): void {
  let left = rect.left
  let top = rect.top
  let width = rect.width
  let height = rect.height
  if (zone === 'left') width = rect.width / 2
  else if (zone === 'right') {
    left = rect.left + rect.width / 2
    width = rect.width / 2
  } else if (zone === 'top') height = rect.height / 2
  else if (zone === 'bottom') {
    top = rect.top + rect.height / 2
    height = rect.height / 2
  }
  ind.style.left = `${left}px`
  ind.style.top = `${top}px`
  ind.style.width = `${width}px`
  ind.style.height = `${height}px`
}

/** Insertion index for a tab dropped at `clientX`, ignoring the dragged tab itself. */
function tabInsertIndex(tabbar: HTMLElement, clientX: number, draggedId: string): number {
  let index = 0
  for (const el of tabbar.querySelectorAll<HTMLElement>('.dock-tab')) {
    if (el.dataset.panel === draggedId) continue
    const r = el.getBoundingClientRect()
    if (clientX > r.left + r.width / 2) index++
    else break
  }
  return index
}

/** Draw the drop indicator as a thin caret at the tab insertion boundary. */
function placeTabCaret(
  ind: HTMLElement,
  tabbar: HTMLElement,
  index: number,
  draggedId: string
): void {
  const tabs = [...tabbar.querySelectorAll<HTMLElement>('.dock-tab')].filter(
    (el) => el.dataset.panel !== draggedId
  )
  const bar = tabbar.getBoundingClientRect()
  let x = bar.left
  if (tabs.length) {
    if (index <= 0) x = tabs[0].getBoundingClientRect().left
    else x = tabs[Math.min(index, tabs.length) - 1].getBoundingClientRect().right
  }
  ind.style.left = `${x - 1}px`
  ind.style.top = `${bar.top}px`
  ind.style.width = `2px`
  ind.style.height = `${bar.height}px`
}

function mkFloatBtn(glyph: string, title: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'dock-float__btn'
  b.textContent = glyph
  b.title = title
  b.addEventListener('pointerdown', (e) => e.stopPropagation()) // don't start a move
  b.addEventListener('click', onClick)
  return b
}

function clone(layout: SerializedLayout): SerializedLayout {
  return JSON.parse(JSON.stringify(layout)) as SerializedLayout
}
