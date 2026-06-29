/**
 * The Welcome / dashboard view: the friendly first thing you see. A normal dock
 * view (so it's closable/movable like anything else). Pure view — every action is
 * a callback wired by the composition root.
 */

export interface WelcomeAction {
  icon: string
  label: string
  hint?: string
  run(): void
}

export interface WelcomePanelOptions {
  actions: WelcomeAction[]
  recentFolders(): string[]
  openRecent(path: string): void
  baseName(path: string): string
  version?: string
}

export class WelcomePanel {
  constructor(
    private container: HTMLElement,
    private getDeps: () => WelcomePanelOptions | null
  ) {
    this.container.classList.add('welcome')
    requestAnimationFrame(() => this.render())
  }

  dispose(): void {}

  private render(): void {
    const deps = this.getDeps()
    if (!deps) {
      requestAnimationFrame(() => this.render())
      return
    }

    this.container.replaceChildren()
    const inner = el('div', 'welcome__inner')

    const brand = el('div', 'welcome__brand')
    brand.textContent = 'vidus'
    const tagline = el('div', 'welcome__tagline')
    tagline.textContent = 'A flexible, agent-native IDE — built from scratch.'
    inner.append(brand, tagline)

    // Quick actions
    const grid = el('div', 'welcome__actions')
    for (const a of deps.actions) {
      const card = document.createElement('button')
      card.type = 'button'
      card.className = 'welcome__action'
      const icon = el('span', 'welcome__action-icon')
      icon.textContent = a.icon
      const text = el('span', 'welcome__action-text')
      const label = el('span', 'welcome__action-label')
      label.textContent = a.label
      text.appendChild(label)
      if (a.hint) {
        const hint = el('span', 'welcome__action-hint')
        hint.textContent = a.hint
        text.appendChild(hint)
      }
      card.append(icon, text)
      card.addEventListener('click', () => a.run())
      grid.appendChild(card)
    }
    inner.appendChild(grid)

    // Recent folders
    const recent = deps.recentFolders()
    const recentWrap = el('div', 'welcome__recent')
    const recentTitle = el('div', 'welcome__section-title')
    recentTitle.textContent = 'Recent folders'
    recentWrap.appendChild(recentTitle)
    if (recent.length === 0) {
      const empty = el('div', 'welcome__empty')
      empty.textContent = 'No recent folders yet — open one to get started.'
      recentWrap.appendChild(empty)
    } else {
      for (const path of recent) {
        const item = document.createElement('button')
        item.type = 'button'
        item.className = 'welcome__recent-item'
        const name = el('span', 'welcome__recent-name')
        name.textContent = deps.baseName(path)
        const full = el('span', 'welcome__recent-path')
        full.textContent = path
        item.append(name, full)
        item.addEventListener('click', () => deps.openRecent(path))
        recentWrap.appendChild(item)
      }
    }
    inner.appendChild(recentWrap)

    if (deps.version) {
      const footer = el('div', 'welcome__footer')
      footer.textContent = deps.version
      inner.appendChild(footer)
    }

    this.container.appendChild(inner)
  }
}

function el(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag)
  node.className = className
  return node
}
