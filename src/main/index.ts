import { app, BrowserWindow, Menu } from 'electron'
import { join } from 'path'
import { loadWindowState, trackWindowState } from './window-state'
import { registerFiles } from './files'
import { registerAgent } from './agent'
import { registerTerminal } from './terminal'
import { registerLsp } from './lsp'
import { registerDebug } from './debug'
import { registerSettings } from './settings'
import { registerCsp } from './security'
import { registerLogging } from './logging'
import { initAutoUpdate } from './updater'
import { buildAppMenu } from './menu'

let mainWindow: BrowserWindow | null = null

function createWindow(): BrowserWindow {
  const state = loadWindowState()
  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 640,
    minHeight: 480,
    show: false,
    // Show the native application menu (File/Edit/View/…). On macOS it's the global
    // menu bar; on Windows/Linux it sits in the window frame.
    autoHideMenuBar: false,
    // Neutral backdrop avoids a white flash before the renderer themes itself.
    backgroundColor: '#0e1014',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  if (state.maximized) win.maximize()
  trackWindowState(win)

  win.once('ready-to-show', () => win.show())
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  mainWindow = win
  return win
}

app.whenReady().then(() => {
  registerLogging()
  registerCsp(Boolean(process.env['ELECTRON_RENDERER_URL']))
  registerFiles(() => mainWindow)
  registerAgent(() => mainWindow)
  registerTerminal(() => mainWindow)
  registerLsp(() => mainWindow)
  registerDebug(() => mainWindow)
  registerSettings()
  Menu.setApplicationMenu(buildAppMenu(() => mainWindow))
  createWindow()
  initAutoUpdate(() => mainWindow)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
