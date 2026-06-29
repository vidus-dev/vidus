/**
 * A small, reusable right-click context menu. Single responsibility: render a
 * list of actions at a point and run the chosen one. Used by the explorer now;
 * reusable for tabs/editor later.
 */

export type MenuItem =
  | { label: string; run: () => void; danger?: boolean; checked?: boolean }
  | 'separator'

export function showContextMenu(x: number, y: number, items: MenuItem[]): void {
  // Only one menu at a time.
  document.querySelector('.context-menu')?.remove()

  const menu = document.createElement('div')
  menu.className = 'context-menu'

  for (const item of items) {
    if (item === 'separator') {
      const sep = document.createElement('div')
      sep.className = 'context-menu__sep'
      menu.appendChild(sep)
      continue
    }
    const row = document.createElement('button')
    row.type = 'button'
    row.className =
      'context-menu__item' + (item.danger ? ' is-danger' : '') + (item.checked ? ' is-checked' : '')
    // A leading check column keeps labels aligned whether or not an item is checked.
    const tick = document.createElement('span')
    tick.className = 'context-menu__check'
    tick.textContent = item.checked ? '✓' : ''
    const text = document.createElement('span')
    text.textContent = item.label
    row.append(tick, text)
    row.addEventListener('click', () => {
      close()
      item.run()
    })
    menu.appendChild(row)
  }

  document.body.appendChild(menu)

  // Keep the menu inside the viewport.
  const rect = menu.getBoundingClientRect()
  const left = Math.min(x, window.innerWidth - rect.width - 4)
  const top = Math.min(y, window.innerHeight - rect.height - 4)
  menu.style.left = `${Math.max(4, left)}px`
  menu.style.top = `${Math.max(4, top)}px`

  const close = (): void => {
    menu.remove()
    document.removeEventListener('mousedown', onDocMouseDown, true)
    document.removeEventListener('keydown', onKey, true)
    window.removeEventListener('blur', close)
  }
  const onDocMouseDown = (e: MouseEvent): void => {
    if (!menu.contains(e.target as Node)) close()
  }
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close()
  }
  // Defer so the opening right-click doesn't immediately close it.
  setTimeout(() => {
    document.addEventListener('mousedown', onDocMouseDown, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('blur', close)
  })
}
