import { BrowserWindow, Menu, shell, type WebContents } from 'electron'
import path from 'node:path'
import type { Shortcut, WindowState } from '../shared/types'
import { isWebUrl } from '../shared/url'
import { allowPageCapture, attachGuests } from './guests'

const isMac = process.platform === 'darwin'

export const TITLEBAR_HEIGHT = 46

export function createWindow(outDir: string): BrowserWindow {
  // Without a custom menu, Electron's default one lets Ctrl+R reload the app and drop the room.
  Menu.setApplicationMenu(
    isMac ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null
  )

  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 720,
    minHeight: 480,
    show: false,
    backgroundColor: '#12100e',
    title: 'WebsiteRecX',
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    trafficLightPosition: { x: 16, y: 16 },
    titleBarOverlay: isMac ? undefined : { color: '#12100e', symbolColor: '#b9b2a8', height: TITLEBAR_HEIGHT - 1 },
    webPreferences: {
      preload: path.join(outDir, 'preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  })

  attachGuests(window, path.join(outDir, 'preload/guest.cjs'))
  allowPageCapture(window)

  window.once('ready-to-show', () => window.show())

  const pushState = () => {
    const state: WindowState = { fullScreen: window.isFullScreen(), alwaysOnTop: window.isAlwaysOnTop() }
    window.webContents.send('window:state', state)
  }
  window.on('enter-full-screen', pushState)
  window.on('leave-full-screen', pushState)
  window.on('always-on-top-changed', pushState)

  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isWebUrl(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  installShortcuts(window, window.webContents)
  window.webContents.on('did-attach-webview', (_event, guest) => installShortcuts(window, guest))

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void window.loadURL(devUrl)
  else void window.loadFile(path.join(outDir, 'renderer/index.html'))

  return window
}

function installShortcuts(window: BrowserWindow, contents: WebContents): void {
  const fromPage = contents !== window.webContents

  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    const key = input.key.toLowerCase()
    const mod = isMac ? input.meta : input.control
    const send = (shortcut: Shortcut) => window.webContents.send('shortcut', shortcut)

    if (key === 'f9') send('share')
    else if (key === 'f11' || (mod && input.shift && key === 'f')) window.setFullScreen(!window.isFullScreen())
    else if (mod && key === 'l') send('focus-url')
    else if (key === 'f5' || (mod && key === 'r')) send('reload-page')
    else {
      // The app handles its own Escape; the page's must be forwarded, and still reach the page.
      if (key === 'escape' && fromPage) send('escape')
      return
    }
    event.preventDefault()
  })
}
