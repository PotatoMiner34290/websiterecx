'use strict'

const {
  app, BrowserWindow, session, ipcMain, desktopCapturer, screen,
  shell, webContents, components
} = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const { spawn } = require('node:child_process')
const liveServer = require('./live-server')

const APP_NAME = 'WebsiteRecX'
const WEB_PARTITION = 'persist:web'

const DEFAULTS = {
  disableGpu: false,
  fps: 30,
  captureMode: 'screen'
}

let config = { ...DEFAULTS }
let mainWindow = null

/* ------------------------------------------------------------------ *
 * settings
 * ------------------------------------------------------------------ */

function configPath () {
  return path.join(app.getPath('userData'), 'settings.json')
}

function loadConfig () {
  try {
    config = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(configPath(), 'utf8')) }
  } catch {
    config = { ...DEFAULTS }
  }
}

function persistConfig () {
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true })
    fs.writeFileSync(configPath(), JSON.stringify(config, null, 2))
  } catch (err) {
    console.error('[config] save failed:', err.message)
  }
}

loadConfig()
if (config.disableGpu) app.disableHardwareAcceleration()

app.setName(APP_NAME)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

// Only meaningful in castLabs builds, where Widevine ships as a component.
// An unsigned build needs this so the CDM loads without VMP signing.
app.commandLine.appendSwitch('no-verify-widevine-cdm')

/* ------------------------------------------------------------------ *
 * web session
 * ------------------------------------------------------------------ */

function chromeUserAgent () {
  return app.userAgentFallback
    .replace(/\sElectron\/[\d.]+/i, '')
    .replace(/\sWebsiteRecX\/[\d.]+/i, '')
    .replace(/\swebsiterecx\/[\d.]+/i, '')
}

function hardenWebSession () {
  const ses = session.fromPartition(WEB_PARTITION)
  ses.setUserAgent(chromeUserAgent())

  // Pages must never be able to grab your screen.
  ses.setDisplayMediaRequestHandler((_request, callback) => callback({}))

  const allow = new Set([
    'fullscreen', 'media', 'mediaKeySystem', 'audioCapture', 'videoCapture',
    'clipboard-sanitized-write', 'pointerLock', 'background-sync',
    'idle-detection', 'notifications'
  ])

  ses.setPermissionRequestHandler((_wc, permission, callback) => callback(allow.has(permission)))
  ses.setPermissionCheckHandler((_wc, permission) => allow.has(permission))
}

/* ------------------------------------------------------------------ *
 * window
 * ------------------------------------------------------------------ */

function createWindow () {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 720,
    minHeight: 480,
    frame: false,
    show: false,
    backgroundColor: '#0a0a0d',
    title: APP_NAME,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
      spellcheck: false
    }
  })

  // Page-side controller that lets a watch party drive play/pause on the
  // site's own <video>. It never touches the stream or its protection.
  mainWindow.webContents.on('will-attach-webview', (_event, webPreferences) => {
    webPreferences.preload = path.join(__dirname, 'sync-preload.js')
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
  })

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'))

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
    mainWindow.focus()
  })

  const pushState = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return
    mainWindow.webContents.send('win:state', {
      maximized: mainWindow.isMaximized(),
      fullScreen: mainWindow.isFullScreen(),
      alwaysOnTop: mainWindow.isAlwaysOnTop()
    })
  }

  for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'always-on-top-changed']) {
    mainWindow.on(ev, pushState)
  }

  mainWindow.on('closed', () => {
    liveServer.stop()
    mainWindow = null
  })

  mainWindow.webContents.on('will-navigate', (e) => e.preventDefault())
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
}

/* ------------------------------------------------------------------ *
 * shortcuts
 * ------------------------------------------------------------------ */

function broadcast (command) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('shortcut', command)
  }
}

function toggleFullScreen () {
  if (mainWindow) mainWindow.setFullScreen(!mainWindow.isFullScreen())
}

function installShortcuts (contents) {
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    const key = String(input.key || '').toLowerCase()
    const ctrl = input.control || input.meta

    if (key === 'f9') {
      event.preventDefault()
      broadcast('share')
      return
    }
    if (key === 'f11') {
      event.preventDefault()
      toggleFullScreen()
      return
    }
    if (ctrl && key === 'l') {
      event.preventDefault()
      broadcast('focus-url')
      return
    }
    if (ctrl && input.shift && key === 'f') {
      event.preventDefault()
      toggleFullScreen()
      return
    }
    if (key === 'escape') broadcast('escape')
  })
}

/* ------------------------------------------------------------------ *
 * webview guests
 * ------------------------------------------------------------------ */

app.on('web-contents-created', (_event, contents) => {
  installShortcuts(contents)
  if (contents.getType() !== 'webview') return

  contents.setWindowOpenHandler(({ url }) => {
    if (!/^https?:\/\//i.test(url)) return { action: 'deny' }

    const popup = new BrowserWindow({
      width: 1000,
      height: 760,
      autoHideMenuBar: true,
      backgroundColor: '#0a0a0d',
      webPreferences: {
        partition: WEB_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })
    popup.loadURL(url)
    popup.webContents.setWindowOpenHandler(({ url: inner }) => {
      if (/^https?:/i.test(inner)) popup.loadURL(inner)
      return { action: 'deny' }
    })
    return { action: 'deny' }
  })
})

/* ------------------------------------------------------------------ *
 * window controls
 * ------------------------------------------------------------------ */

ipcMain.on('win:minimize', () => mainWindow?.minimize())
ipcMain.on('win:close', () => mainWindow?.close())
ipcMain.on('win:toggle-maximize', () => {
  if (!mainWindow) return
  mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize()
})
ipcMain.handle('win:fullscreen', (_e, value) => {
  if (!mainWindow) return false
  mainWindow.setFullScreen(Boolean(value))
  return mainWindow.isFullScreen()
})
ipcMain.handle('win:always-on-top', (_e, value) => {
  if (!mainWindow) return false
  mainWindow.setAlwaysOnTop(Boolean(value), 'screen-saver')
  return mainWindow.isAlwaysOnTop()
})

/* ------------------------------------------------------------------ *
 * config
 * ------------------------------------------------------------------ */

ipcMain.handle('config:get', () => ({
  ...config,
  startUrl: process.argv.slice(1).find((arg) => /^https?:\/\//i.test(arg)) || '',
  appVersion: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome
}))

ipcMain.handle('config:set', (_e, patch = {}) => {
  const before = { ...config }
  config = { ...config, ...patch }
  persistConfig()
  return { config, restartRequired: before.disableGpu !== config.disableGpu }
})

ipcMain.handle('app:relaunch', () => {
  app.relaunch()
  app.exit(0)
})

ipcMain.handle('shell:open', (_e, url) => {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url)
})

/* ------------------------------------------------------------------ *
 * capture source (used by live sharing)
 * ------------------------------------------------------------------ */

let pendingSource = null

function installCaptureHandler () {
  session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
    const source = pendingSource
    pendingSource = null
    if (!source) {
      callback({})
      return
    }
    callback({ video: source, audio: 'loopback' })
  }, { useSystemPicker: false })
}

ipcMain.handle('capture:prepare', async () => {
  if (!mainWindow) return { ok: false, error: 'No window' }

  const screens = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
  const display = screen.getDisplayMatching(mainWindow.getBounds())
  const source = screens.find((s) => String(s.display_id) === String(display.id)) || screens[0]

  if (!source) return { ok: false, error: 'No capturable display found.' }

  pendingSource = source
  return { ok: true, name: source.name }
})

ipcMain.handle('capture:bounds', () => {
  if (!mainWindow) return null
  const bounds = mainWindow.getBounds()
  const display = screen.getDisplayMatching(bounds)
  return {
    bounds,
    display: {
      x: display.bounds.x,
      y: display.bounds.y,
      width: display.bounds.width,
      height: display.bounds.height
    }
  }
})

/* ------------------------------------------------------------------ *
 * live server
 * ------------------------------------------------------------------ */

let tunnelProc = null

ipcMain.handle('live:start', async (_e, { code } = {}) => {
  try {
    return { ok: true, ...(await liveServer.start(code || 'ROOM01')) }
  } catch (err) {
    return { ok: false, error: err.message }
  }
})

ipcMain.handle('live:addresses', () => liveServer.addresses())

ipcMain.handle('live:stop', () => {
  liveServer.stop()
  if (tunnelProc) {
    try { tunnelProc.kill() } catch {}
    tunnelProc = null
  }
  return { ok: true }
})

ipcMain.handle('live:tunnel', async () => {
  const port = liveServer.port()
  if (!port) return { ok: false, error: 'Start the room first.' }
  if (tunnelProc && tunnelProc.publicUrl) return { ok: true, url: tunnelProc.publicUrl }

  let binary
  try {
    binary = await ensureCloudflared()
  } catch (err) {
    return { ok: false, error: err.message }
  }

  return new Promise((resolve) => {
    // QUIC/UDP is blocked on plenty of networks (schools, hotspots). HTTP/2 over
    // TCP works everywhere, so force it instead of letting cloudflared stall.
    const proc = spawn(binary, [
      'tunnel',
      '--url', `http://127.0.0.1:${port}`,
      '--no-autoupdate',
      '--protocol', 'http2'
    ], { windowsHide: true })
    tunnelProc = proc
    proc.publicUrl = ''

    let settled = false
    const finish = (result) => {
      if (settled) return
      settled = true
      resolve(result)
    }

    const scan = (text) => {
      const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)
      if (match) {
        proc.publicUrl = match[0]
        finish({ ok: true, url: match[0] })
      }
    }

    proc.stderr.on('data', (d) => scan(d.toString()))
    proc.stdout.on('data', (d) => scan(d.toString()))
    proc.on('error', (err) => finish({ ok: false, error: err.message }))
    proc.on('close', () => {
      tunnelProc = null
      finish({ ok: false, error: 'The tunnel stopped.' })
    })
    setTimeout(() => finish({ ok: false, error: 'Timed out starting the tunnel.' }), 45000)
  })
})

const CLOUDFLARED_URL = 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe'

function downloadFile (url, target, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 6) return reject(new Error('Too many redirects'))
    const mod = url.startsWith('https') ? require('node:https') : require('node:http')

    mod.get(url, { headers: { 'user-agent': 'websiterecx' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        return resolve(downloadFile(res.headers.location, target, redirects + 1))
      }
      if (res.statusCode !== 200) {
        res.resume()
        return reject(new Error('Download failed: HTTP ' + res.statusCode))
      }
      fs.mkdirSync(path.dirname(target), { recursive: true })
      const file = fs.createWriteStream(target)
      res.pipe(file)
      file.on('finish', () => file.close(() => resolve()))
      file.on('error', reject)
    }).on('error', reject)
  })
}

async function ensureCloudflared () {
  const local = path.join(app.getPath('userData'), 'bin', 'cloudflared.exe')

  try {
    if (fs.existsSync(local) && fs.statSync(local).size > 5 * 1024 * 1024) return local
  } catch { /* fall through */ }

  await downloadFile(CLOUDFLARED_URL, local)
  return local
}

/* ------------------------------------------------------------------ *
 * lifecycle
 * ------------------------------------------------------------------ */

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    // castLabs builds load Widevine here; stock Electron resolves without it.
    try {
      if (components && typeof components.whenReady === 'function') {
        await components.whenReady()
      }
    } catch { /* not a Widevine build */ }

    hardenWebSession()
    installCaptureHandler()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    liveServer.stop()
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => liveServer.stop())
}
