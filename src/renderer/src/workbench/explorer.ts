import { baseName, dirName, joinPath, type FileService } from '../services/file-service'
import { showContextMenu, type MenuItem } from './context-menu'
import { toasts } from './notifications'
import { fileIcon } from './file-icons'

export interface ExplorerOptions {
  fileService: FileService
  openFile: (path: string, title: string) => void
  onRootChange?: (root: string) => void
  /** Currently open editor tabs (for the "Open Editors" section). */
  openEditors?: () => Array<{ id: string; title: string; dirty: boolean; active: boolean }>
  focusEditor?: (id: string) => void
  closeEditor?: (id: string) => void
  /** Subscribe to open-editor changes; returns an unsubscribe fn. */
  subscribeEditors?: (cb: () => void) => () => void
  /** Recently opened folders (for the "Recent" section). */
  recentFolders?: () => string[]
  openFolderPath?: (path: string) => void
}

const ROOT_KEY = 'vidus.workspace'

/**
 * The file explorer: a lazily-expanded tree backed by the filesystem IPC. Folders
 * read their children on first expand; clicking a file opens it; right-click gives
 * create/rename/delete. Expansion state is kept so refreshes don't collapse the tree.
 */
export class ExplorerView {
  private static instances = new Set<ExplorerView>()

  /** Point every open explorer at a new root (e.g. after Open Folder from the palette). */
  static refreshAll(root: string): void {
    for (const view of ExplorerView.instances) view.setRoot(root)
  }

  /** Re-read the tree of every explorer (e.g. after an external/agent file change). */
  static refreshTrees(): void {
    for (const view of ExplorerView.instances) view.renderTree()
  }

  private el: HTMLElement
  private treeEl!: HTMLElement
  private openEditorsEl!: HTMLElement
  private recentEl!: HTMLElement
  private root: string | null
  private readonly expanded = new Set<string>()
  private readonly collapsed = new Set<string>() // collapsed section ids
  private unsubEditors: (() => void) | null = null

  constructor(
    container: HTMLElement,
    private opts: ExplorerOptions
  ) {
    container.classList.add('explorer')
    this.el = container
    this.root = localStorage.getItem(ROOT_KEY)
    ExplorerView.instances.add(this)
    this.render()
    if (this.opts.subscribeEditors) {
      this.unsubEditors = this.opts.subscribeEditors(() => this.renderOpenEditors())
    }
  }

  setRoot(root: string): void {
    this.root = root
    this.expanded.clear()
    this.render()
  }

  dispose(): void {
    ExplorerView.instances.delete(this)
    this.unsubEditors?.()
  }

  // ── chrome ──────────────────────────────────────────────────────────────────

  private render(): void {
    this.el.replaceChildren()

    const header = document.createElement('div')
    header.className = 'explorer__header'

    const name = document.createElement('span')
    name.className = 'explorer__name'
    name.textContent = this.root ? baseName(this.root) : 'No folder'
    name.title = this.root ?? ''

    const actions = document.createElement('div')
    actions.className = 'explorer__actions'
    if (this.root) {
      actions.append(
        iconBtn('＋', 'New File', () => void this.promptCreate(this.root!, false)),
        iconBtn('▤', 'New Folder', () => void this.promptCreate(this.root!, true))
      )
    }
    const open = document.createElement('button')
    open.className = 'chip'
    open.type = 'button'
    open.textContent = this.root ? 'Change' : 'Open Folder'
    open.addEventListener('click', () => void this.chooseFolder())
    actions.append(open)

    header.append(name, actions)

    this.openEditorsEl = document.createElement('div')
    this.openEditorsEl.className = 'explorer__section'
    this.recentEl = document.createElement('div')
    this.recentEl.className = 'explorer__section'

    this.treeEl = document.createElement('div')
    this.treeEl.className = 'tree'
    // Right-click on empty space → create at the root.
    this.treeEl.addEventListener('contextmenu', (e) => {
      if (e.target !== this.treeEl || !this.root) return
      e.preventDefault()
      this.openMenu(e, this.root, true)
    })

    this.el.append(header, this.openEditorsEl, this.recentEl, this.treeEl)
    this.renderOpenEditors()
    this.renderRecent()
    this.renderTree()
  }

  /** A collapsible section header; toggles `this.collapsed` and re-renders the body. */
  private sectionHeader(id: string, title: string, onToggle: () => void): HTMLElement {
    const head = document.createElement('button')
    head.type = 'button'
    head.className = 'explorer__section-head'
    const caret = document.createElement('span')
    caret.className = 'explorer__section-caret'
    caret.textContent = this.collapsed.has(id) ? '▸' : '▾'
    const label = document.createElement('span')
    label.textContent = title
    head.append(caret, label)
    head.addEventListener('click', () => {
      if (this.collapsed.has(id)) this.collapsed.delete(id)
      else this.collapsed.add(id)
      onToggle()
    })
    return head
  }

  /** The "Open Editors" section — current tabs with dirty/active state. */
  private renderOpenEditors(): void {
    if (!this.openEditorsEl) return
    this.openEditorsEl.replaceChildren()
    const editors = this.opts.openEditors?.() ?? []
    if (editors.length === 0) return // hide entirely when nothing is open

    this.openEditorsEl.appendChild(
      this.sectionHeader('openEditors', 'Open Editors', () => this.renderOpenEditors())
    )
    if (this.collapsed.has('openEditors')) return

    const body = document.createElement('div')
    body.className = 'explorer__section-body'
    for (const ed of editors) {
      const row = document.createElement('div')
      row.className = 'explorer__oe-row' + (ed.active ? ' is-active' : '')
      const dot = document.createElement('span')
      dot.className = 'explorer__oe-dot'
      dot.textContent = ed.dirty ? '●' : ''
      const label = document.createElement('span')
      label.className = 'explorer__oe-label'
      label.textContent = ed.title
      const close = document.createElement('button')
      close.type = 'button'
      close.className = 'explorer__oe-close'
      close.textContent = '×'
      close.title = 'Close'
      close.addEventListener('click', (e) => {
        e.stopPropagation()
        this.opts.closeEditor?.(ed.id)
      })
      row.append(dot, label, close)
      row.addEventListener('click', () => this.opts.focusEditor?.(ed.id))
      body.appendChild(row)
    }
    this.openEditorsEl.appendChild(body)
  }

  /** The "Recent" section — recently opened folders (excludes the current root). */
  private renderRecent(): void {
    if (!this.recentEl) return
    this.recentEl.replaceChildren()
    const recents = (this.opts.recentFolders?.() ?? []).filter((p) => p !== this.root)
    if (recents.length === 0) return

    this.recentEl.appendChild(this.sectionHeader('recent', 'Recent', () => this.renderRecent()))
    if (this.collapsed.has('recent')) return

    const body = document.createElement('div')
    body.className = 'explorer__section-body'
    for (const path of recents.slice(0, 6)) {
      const row = document.createElement('div')
      row.className = 'explorer__oe-row'
      const label = document.createElement('span')
      label.className = 'explorer__oe-label'
      label.textContent = baseName(path)
      label.title = path
      row.appendChild(label)
      row.addEventListener('click', () => this.opts.openFolderPath?.(path))
      body.appendChild(row)
    }
    this.recentEl.appendChild(body)
  }

  /** Rebuild just the tree body (header stays), restoring expansion state. */
  private renderTree(): void {
    if (!this.treeEl) return
    this.treeEl.replaceChildren()
    if (this.root) {
      void this.renderChildren(this.root, this.treeEl, 0)
    } else {
      const empty = document.createElement('div')
      empty.className = 'explorer__empty muted'
      empty.textContent = 'Open a folder to browse and edit your project.'
      this.treeEl.appendChild(empty)
    }
  }

  private async chooseFolder(): Promise<void> {
    const dir = await this.opts.fileService.openFolder()
    if (!dir) return
    this.root = dir
    this.expanded.clear()
    localStorage.setItem(ROOT_KEY, dir)
    this.opts.onRootChange?.(dir)
    this.render()
  }

  // ── tree ─────────────────────────────────────────────────────────────────────

  private async renderChildren(dir: string, parentEl: HTMLElement, depth: number): Promise<void> {
    let entries
    try {
      entries = await this.opts.fileService.readDir(dir)
    } catch {
      return
    }

    for (const entry of entries) {
      const row = document.createElement('div')
      row.className = 'tree__row'
      row.style.paddingLeft = `${8 + depth * 14}px`

      const icon = document.createElement('span')
      icon.className = 'tree__icon'
      const label = document.createElement('span')
      label.className = 'tree__label'
      label.textContent = entry.name
      row.append(icon, label)
      row.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        this.openMenu(e, entry.path, entry.isDir)
      })

      if (entry.isDir) {
        const isOpen = this.expanded.has(entry.path)
        icon.textContent = isOpen ? '▾' : '▸'
        row.addEventListener('click', () => {
          if (this.expanded.has(entry.path)) this.expanded.delete(entry.path)
          else this.expanded.add(entry.path)
          this.renderTree()
        })
        parentEl.appendChild(row)
        if (isOpen) {
          const childrenEl = document.createElement('div')
          parentEl.appendChild(childrenEl)
          await this.renderChildren(entry.path, childrenEl, depth + 1)
        }
      } else {
        const ic = fileIcon(entry.name)
        icon.textContent = ic.text
        icon.classList.add('tree__icon--badge')
        if (ic.color) icon.style.color = ic.color
        row.addEventListener('click', () => this.opts.openFile(entry.path, entry.name))
        parentEl.appendChild(row)
      }
    }
  }

  // ── operations ────────────────────────────────────────────────────────────────

  private openMenu(e: MouseEvent, path: string, isDir: boolean): void {
    const items: MenuItem[] = []
    if (isDir) {
      items.push(
        { label: 'New File', run: () => void this.promptCreate(path, false) },
        { label: 'New Folder', run: () => void this.promptCreate(path, true) },
        'separator'
      )
    }
    items.push(
      { label: 'Rename…', run: () => void this.promptRename(path) },
      { label: 'Copy Path', run: () => void navigator.clipboard?.writeText(path) },
      'separator',
      { label: 'Delete', danger: true, run: () => void this.remove(path) }
    )
    showContextMenu(e.clientX, e.clientY, items)
  }

  private async promptCreate(dir: string, folder: boolean): Promise<void> {
    const name = window.prompt(folder ? 'New folder name:' : 'New file name:')?.trim()
    if (!name) return
    const path = joinPath(dir, name)
    try {
      if (folder) await this.opts.fileService.createDir(path)
      else await this.opts.fileService.createFile(path)
    } catch (err) {
      toasts.error(`Could not create "${name}": ${err instanceof Error ? err.message : err}`)
      return
    }
    this.expanded.add(dir) // reveal where it landed
    this.renderTree()
    if (!folder) this.opts.openFile(path, name)
  }

  private async promptRename(path: string): Promise<void> {
    const current = baseName(path)
    const name = window.prompt('Rename to:', current)?.trim()
    if (!name || name === current) return
    const target = joinPath(dirName(path), name)
    try {
      await this.opts.fileService.rename(path, target)
    } catch (err) {
      toasts.error(`Could not rename: ${err instanceof Error ? err.message : err}`)
      return
    }
    this.renderTree()
  }

  private async remove(path: string): Promise<void> {
    const ok = await toasts.confirm(`Delete "${baseName(path)}"? It will be moved to the trash.`, {
      confirmLabel: 'Delete',
      danger: true
    })
    if (!ok) return
    try {
      await this.opts.fileService.trash(path)
    } catch (err) {
      toasts.error(`Could not delete: ${err instanceof Error ? err.message : err}`)
      return
    }
    this.expanded.delete(path)
    this.renderTree()
  }
}

function iconBtn(glyph: string, title: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'explorer__icon-btn'
  b.textContent = glyph
  b.title = title
  b.addEventListener('click', onClick)
  return b
}
