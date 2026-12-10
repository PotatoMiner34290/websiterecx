import { app, BrowserWindow, clipboard, components, ipcMain, shell } from 'electron'
import path from 'node:path'
import type { AppInfo, Result } from '../shared/types'
import { isWebUrl } from '../shared/url'
import { controlPlayback, hardenWebSession } from './guests'
import { LiveServer } from './live-server'
import { getSettings, saveSettings } from './settings'
import { Tunnel } from './tunnel'
import { createWindow } from './window'

const OUT_DIR = path.resolve(import.meta.dirname, '..')

app.setName('WebsiteRecX')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
// Builds are not VMP-signed, so let the Widevine module load without that check.
app.commandLine.appendSwitch('no-verify-widevine-cdm')
if (getSettings().disableGpu) app.disableHardwareAcceleration()

let window: BrowserWindow | null = null
const server = new LiveServer(path.join(OUT_DIR, 'viewer'))
const tunnel = new Tunnel()

function stopSharing(): void {
  tunnel.stop()
  server.stop()
}

async function attempt<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, ...(await work()) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** Registers a handler only the app's own UI can reach, never a loaded page. */
function handle<A extends unknown[], R>(channel: string, handler: (...args: A) => R): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!window || event.senderFrame !== window.webContents.mainFrame) throw new Error('Not allowed')
    return handler(...(args as A))
  })
}

function registerIpc(): void {
  handle('app:info', (): AppInfo => ({
    settings: getSettings(),
    platform: process.platform,
    startUrl: process.argv.slice(1).find(isWebUrl) ?? '',
    appVersion: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome
  }))
  handle('app:relaunch', () => {
    app.relaunch()
    app.quit()
  })
  handle('settings:save', (patch: Record<string, unknown>) => saveSettings(patch))
  handle('shell:open', (url: string) => {
    if (isWebUrl(url)) return shell.openExternal(url)
  })
  handle('clipboard:write', (text: string) => clipboard.writeText(String(text)))
  handle('window:toggle-full-screen', () => window?.setFullScreen(!window.isFullScreen()))
  handle('window:always-on-top', (value: boolean) => window?.setAlwaysOnTop(Boolean(value), 'floating'))
  handle('guest:playback', (action: string) => {
    if (action === 'play' || action === 'pause') controlPlayback(action)
  })
  handle('live:start', (code: string) => attempt(() => server.start(String(code))))
  handle('live:tunnel', () =>
    attempt(async () => {
      if (!server.port) throw new Error('Start the room first.')
      return { url: await tunnel.start(server.port) }
    })
  )
  handle('live:stop', stopSharing)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', stopSharing)

  void app.whenReady().then(async () => {
    // The first launch downloads Widevine. Offline, carry on without DRM rather than hang.
    await Promise.race([
      components?.whenReady().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 15_000))
    ])
    hardenWebSession()
    registerIpc()
    window = createWindow(OUT_DIR)
    window.on('closed', () => {
      window = null
    })
  })
}
