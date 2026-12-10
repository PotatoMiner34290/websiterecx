import { app, type BrowserWindow, session, type WebContents } from 'electron'
import type { Playback } from '../shared/types'
import { isWebUrl } from '../shared/url'

export const WEB_PARTITION = 'persist:web'

// Camera, microphone and notifications are deliberately absent: any site can be opened here.
const ALLOWED_PERMISSIONS = new Set<string>([
  'fullscreen',
  'mediaKeySystem',
  'clipboard-sanitized-write',
  'pointerLock',
  'storage-access',
  'top-level-storage-access'
])

let guest: WebContents | null = null

function chromeUserAgent(): string {
  return app.userAgentFallback.replace(/\s(Electron|WebsiteRecX)\/\S+/gi, '')
}

export function hardenWebSession(): void {
  const web = session.fromPartition(WEB_PARTITION)
  web.setUserAgent(chromeUserAgent())
  web.setDisplayMediaRequestHandler((_request, callback) => callback({}))
  web.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(ALLOWED_PERMISSIONS.has(permission))
  })
  web.setPermissionCheckHandler((_contents, permission) => ALLOWED_PERMISSIONS.has(permission))
}

/** Lets the app's own UI capture the loaded page, and nothing else on the computer. */
export function allowPageCapture(window: BrowserWindow): void {
  window.webContents.session.setDisplayMediaRequestHandler((request, callback) => {
    const trusted = !window.isDestroyed() && request.frame === window.webContents.mainFrame
    if (!trusted || !guest || guest.isDestroyed()) {
      callback({})
      return
    }
    callback({ video: guest.mainFrame, audio: guest.mainFrame, enableLocalEcho: true })
  })
}

export function attachGuests(window: BrowserWindow, guestPreload: string): void {
  window.webContents.on('will-attach-webview', (event, preferences, params) => {
    if (params.partition !== WEB_PARTITION || params.src !== 'about:blank') {
      event.preventDefault()
      return
    }
    preferences.preload = guestPreload
    preferences.nodeIntegration = false
    preferences.nodeIntegrationInSubFrames = true // run the preload in embedded players too
    preferences.contextIsolation = true
    preferences.sandbox = true
    preferences.backgroundThrottling = false
  })

  window.webContents.on('did-attach-webview', (_event, contents) => {
    guest = contents
    contents.once('destroyed', () => {
      if (guest === contents) guest = null
    })
    openPopupsAsWindows(contents)
  })
}

/** Real popups keep `window.opener`, which "Sign in with…" flows need. */
function openPopupsAsWindows(contents: WebContents): void {
  contents.setWindowOpenHandler(({ url }) => {
    if (!isWebUrl(url) && url !== 'about:blank') return { action: 'deny' }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: 1000,
        height: 760,
        autoHideMenuBar: true,
        webPreferences: { partition: WEB_PARTITION, contextIsolation: true, nodeIntegration: false, sandbox: true }
      }
    }
  })
  contents.on('did-create-window', (popup) => openPopupsAsWindows(popup.webContents))
}

export function controlPlayback(action: Playback): void {
  if (!guest || guest.isDestroyed()) return
  for (const frame of guest.mainFrame.framesInSubtree) {
    if (!frame.isDestroyed()) frame.send('guest:playback', action)
  }
}
