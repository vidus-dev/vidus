import { app, Menu, type BrowserWindow, type MenuItemConstructorOptions } from 'electron'
import { checkForUpdatesManually } from './updater'

/**
 * The native application menu. Single responsibility: define the OS menu shell and
 * forward clicks to the renderer's command registry over IPC (`menu:invoke`).
 *
 * Custom items show their accelerator but DON'T register it (`registerAccelerator:
 * false`) — the renderer's keybinding service is the single source of truth for
 * shortcuts, so this avoids double-firing. Only genuine window/app roles (quit,
 * reload, devtools, fullscreen, …) register their own standard accelerators.
 */
export function buildAppMenu(getWindow: () => BrowserWindow | null): Menu {
  const isMac = process.platform === 'darwin'

  const send = (id: string): void => {
    getWindow()?.webContents.send('menu:invoke', id)
  }

  /** A command item: display-only accelerator + click → renderer command. */
  const cmd = (label: string, id: string, accelerator?: string): MenuItemConstructorOptions => ({
    label,
    accelerator,
    registerAccelerator: false,
    click: () => send(id)
  })

  const sep: MenuItemConstructorOptions = { type: 'separator' }
  const template: MenuItemConstructorOptions[] = []

  if (isMac) {
    template.push({
      label: app.name,
      submenu: [
        cmd('About Vidus', 'help.about'),
        sep,
        { role: 'services' },
        sep,
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        sep,
        { role: 'quit' }
      ]
    })
  }

  template.push({
    label: 'File',
    submenu: [
      cmd('New File', 'file.new', 'CmdOrCtrl+N'),
      cmd('New Terminal', 'terminal.new', 'CmdOrCtrl+`'),
      cmd('Open Folder…', 'workspace.open'),
      sep,
      cmd('Save', 'file.save', 'CmdOrCtrl+S'),
      cmd('Save As…', 'file.saveAs', 'CmdOrCtrl+Shift+S'),
      sep,
      cmd('Run File (no debug)', 'file.run', 'CmdOrCtrl+F5'),
      sep,
      cmd('Settings', 'view.settings', 'CmdOrCtrl+,'),
      sep,
      isMac ? { role: 'close' } : { role: 'quit' }
    ]
  })

  template.push({
    label: 'Edit',
    submenu: [
      cmd('Undo', 'edit.undo', 'CmdOrCtrl+Z'),
      cmd('Redo', 'edit.redo', 'CmdOrCtrl+Y'),
      sep,
      cmd('Cut', 'edit.cut', 'CmdOrCtrl+X'),
      cmd('Copy', 'edit.copy', 'CmdOrCtrl+C'),
      cmd('Paste', 'edit.paste', 'CmdOrCtrl+V'),
      cmd('Select All', 'edit.selectAll', 'CmdOrCtrl+A'),
      sep,
      cmd('Find', 'editor.find', 'CmdOrCtrl+F'),
      cmd('Replace', 'editor.replace', 'CmdOrCtrl+H'),
      sep,
      cmd('Go to Definition', 'editor.goToDefinition', 'F12'),
      cmd('Rename Symbol', 'editor.rename', 'F2'),
      cmd('Format Document', 'editor.format', 'Shift+Alt+F'),
      sep,
      cmd('Toggle Comment', 'editor.toggleComment', 'CmdOrCtrl+/'),
      cmd('Go to Line…', 'editor.gotoLine')
    ]
  })

  template.push({
    label: 'Selection',
    submenu: [
      cmd('Move Line Up', 'editor.moveLineUp', 'Alt+Up'),
      cmd('Move Line Down', 'editor.moveLineDown', 'Alt+Down'),
      cmd('Duplicate Line', 'editor.duplicateLine', 'Shift+Alt+Down'),
      cmd('Delete Line', 'editor.deleteLine', 'CmdOrCtrl+Shift+K')
    ]
  })

  template.push({
    label: 'View',
    submenu: [
      cmd('Command Palette…', 'view.commandPalette', 'CmdOrCtrl+Shift+P'),
      cmd('Go to File…', 'file.quickOpen', 'CmdOrCtrl+P'),
      cmd('Color Theme…', 'theme.select'),
      sep,
      cmd('Reset Layout', 'layout.reset'),
      cmd('Toggle Lock Layout', 'layout.lock'),
      cmd('Reopen Closed Tab', 'view.reopenClosed', 'CmdOrCtrl+Shift+T'),
      sep,
      cmd('Increase Font Size', 'font.increase', 'CmdOrCtrl+='),
      cmd('Decrease Font Size', 'font.decrease', 'CmdOrCtrl+-'),
      sep,
      { role: 'reload' },
      { role: 'toggleDevTools' },
      { role: 'togglefullscreen' }
    ]
  })

  template.push({
    label: 'Run',
    submenu: [
      cmd('Start / Continue Debugging', 'debug.start', 'F5'),
      cmd('Stop Debugging', 'debug.stop', 'Shift+F5'),
      sep,
      cmd('Start Configuration…', 'debug.selectConfig'),
      cmd('Restart Last Configuration', 'debug.rerunConfig'),
      sep,
      cmd('Step Over', 'debug.stepOver', 'F10'),
      cmd('Step Into', 'debug.stepInto', 'F11'),
      cmd('Step Out', 'debug.stepOut', 'Shift+F11'),
      sep,
      cmd('Toggle Breakpoint', 'debug.toggleBreakpoint', 'F9'),
      sep,
      cmd('Run Without Debugging', 'file.run', 'CmdOrCtrl+F5')
    ]
  })

  template.push({
    label: 'Terminal',
    submenu: [
      cmd('New Terminal', 'terminal.new', 'CmdOrCtrl+`'),
      sep,
      cmd('Run Task…', 'tasks.run', 'CmdOrCtrl+Shift+B'),
      cmd('Rerun Last Task', 'tasks.rerun')
    ]
  })

  if (isMac) {
    template.push({
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }]
    })
  }

  template.push({
    role: 'help',
    submenu: [
      cmd('Welcome', 'view.welcome'),
      // Update check is a main-process action, so it runs directly (not via the
      // renderer command bridge).
      { label: 'Check for Updates…', click: () => void checkForUpdatesManually(getWindow) },
      cmd('About Vidus', 'help.about')
    ]
  })

  return Menu.buildFromTemplate(template)
}
