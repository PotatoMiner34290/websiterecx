'use strict'

const api = window.webrecx
const $ = (sel) => document.querySelector(sel)

const view = $('#view')
const home = $('#home')
const omni = $('#omni')
const omniInput = $('#omni-input')
const btnShare = $('#btn-share')
const btnTheater = $('#btn-theater')
const btnPin = $('#btn-pin')
const sharePanel = $('#share-panel')
const liveDock = $('#live-dock')
const modal = $('#modal')
const toast = $('#toast')

let config = { fps: 30, disableGpu: false }
let hasNavigated = false
let viewReady = false
let pendingUrl = null
let isFullScreen = false

/* ------------------------------------------------------------------ *
 * small helpers
 * ------------------------------------------------------------------ */

let toastTimer = null
function showToast (message, ms = 3800) {
  toast.textContent = message
  toast.hidden = false
  requestAnimationFrame(() => toast.classList.add('show'))
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.classList.remove('show')
    setTimeout(() => { toast.hidden = true }, 220)
  }, ms)
}

function normalize (input) {
  const value = String(input || '').trim()
  if (!value) return null
  if (/^https?:\/\//i.test(value)) return value
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(value) || /^localhost(:\d+)?/.test(value)) {
    return 'https://' + value
  }
  return 'https://duckduckgo.com/?q=' + encodeURIComponent(value)
}

/* ------------------------------------------------------------------ *
 * navigation
 * ------------------------------------------------------------------ */

function loadIntoView (url) {
  view.loadURL(url).catch((err) => showToast('Load failed: ' + (err.message || err)))
}

view.addEventListener('dom-ready', () => {
  viewReady = true
  if (pendingUrl) {
    const url = pendingUrl
    pendingUrl = null
    loadIntoView(url)
  }
})

function navigate (input) {
  const url = normalize(input)
  if (!url) return
  if (!hasNavigated) {
    hasNavigated = true
    home.hidden = true
    view.classList.add('live')
  }
  try {
    if (viewReady) loadIntoView(url)
    else pendingUrl = url
  } catch {
    pendingUrl = url
  }
  omniInput.value = url
}

function updateOmni (url) {
  if (!url) return
  omniInput.value = url
  omniInput.blur()
}

function setNavState () {
  try {
    $('#btn-back').disabled = !view.canGoBack()
    $('#btn-forward').disabled = !view.canGoForward()
  } catch { /* not attached yet */ }
}

omni.addEventListener('submit', (e) => {
  e.preventDefault()
  navigate(omniInput.value)
})

$('#home-form').addEventListener('submit', (e) => {
  e.preventDefault()
  navigate($('#home-input').value)
})

$('#btn-back').addEventListener('click', () => { try { view.canGoBack() && view.goBack() } catch {} })
$('#btn-forward').addEventListener('click', () => { try { view.canGoForward() && view.goForward() } catch {} })
$('#btn-reload').addEventListener('click', () => { try { view.reload() } catch {} })

$('#btn-external').addEventListener('click', () => {
  let url = ''
  try { url = view.getURL() } catch {}
  if (!/^https?:/i.test(url)) url = normalize(omniInput.value) || ''
  if (/^https?:/i.test(url)) api.openExternal(url)
  else showToast('Nothing loaded to open')
})

view.addEventListener('did-navigate', (e) => { updateOmni(e.url); setNavState() })
view.addEventListener('did-navigate-in-page', (e) => { if (e.isMainFrame) { updateOmni(e.url); setNavState() } })
view.addEventListener('did-stop-loading', setNavState)
view.addEventListener('did-attach', setNavState)
view.addEventListener('page-title-updated', (e) => {
  document.title = e.title ? `${e.title} — WebsiteRecX` : 'WebsiteRecX'
})
view.addEventListener('did-fail-load', (e) => {
  if (e.errorCode !== -3) showToast(`Could not load: ${e.errorDescription || e.errorCode}`)
})
view.addEventListener('enter-html-full-screen', () => document.body.classList.add('theater'))
view.addEventListener('leave-html-full-screen', () => document.body.classList.remove('theater'))
view.addEventListener('render-process-gone', () => showToast('The page stopped. Reload to continue.'))

/* ------------------------------------------------------------------ *
 * services
 * ------------------------------------------------------------------ */

const SERVICES = [
  { name: 'YouTube', url: 'https://www.youtube.com', color: '#ff4040', letter: 'Y' },
  { name: 'Netflix', url: 'https://www.netflix.com', color: '#e50914', letter: 'N' },
  { name: 'Crunchyroll', url: 'https://www.crunchyroll.com', color: '#f47521', letter: 'C' },
  { name: 'Prime Video', url: 'https://www.primevideo.com', color: '#00a8e1', letter: 'P' },
  { name: 'Disney+', url: 'https://www.disneyplus.com', color: '#0d6efd', letter: 'D' },
  { name: 'Twitch', url: 'https://www.twitch.tv', color: '#9146ff', letter: 'T' },
  { name: 'Max', url: 'https://www.max.com', color: '#8a2be2', letter: 'M' },
  { name: 'Vimeo', url: 'https://vimeo.com', color: '#1ab7ea', letter: 'V' }
]

const servicesEl = $('#services')
for (const service of SERVICES) {
  const btn = document.createElement('button')
  btn.className = 'service'
  btn.type = 'button'
  btn.innerHTML = `<span class="bulb" style="background:${service.color}">${service.letter}</span>${service.name}`
  btn.addEventListener('click', () => navigate(service.url))
  servicesEl.appendChild(btn)
}

for (const btn of document.querySelectorAll('[data-external]')) {
  btn.addEventListener('click', () => api.openExternal(btn.dataset.external))
}

/* ------------------------------------------------------------------ *
 * window controls
 * ------------------------------------------------------------------ */

$('#btn-min').addEventListener('click', () => api.window.minimize())
$('#btn-max').addEventListener('click', () => api.window.toggleMaximize())
$('#btn-close').addEventListener('click', () => api.window.close())

btnPin.addEventListener('click', async () => {
  const on = !btnPin.classList.contains('on')
  const actual = await api.window.setAlwaysOnTop(on)
  btnPin.classList.toggle('on', actual)
  showToast(actual ? 'Window pinned above others' : 'Pin off', 1600)
})

function setTheater (on) {
  document.body.classList.toggle('theater', on)
  btnTheater.classList.toggle('on', on)
  const hint = $('#theater-hint')
  if (on) {
    hint.hidden = false
    clearTimeout(setTheater.timer)
    setTheater.timer = setTimeout(() => { hint.hidden = true }, 2600)
  } else {
    hint.hidden = true
  }
}

btnTheater.addEventListener('click', () => setTheater(!document.body.classList.contains('theater')))

/* ------------------------------------------------------------------ *
 * live sharing
 * ------------------------------------------------------------------ */

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function makeCode () {
  let code = ''
  for (let i = 0; i < 6; i += 1) code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  return code
}

const live = {
  active: false,
  peer: null,
  code: '',
  link: '',
  stream: null,
  display: null,
  canvas: null,
  geo: null,
  raf: 0,
  geoTimer: 0,
  viewers: new Map(),
  addresses: [],
  pinned: false,
  starting: false
}

function setShareIdle (message = '') {
  $('#share-idle').hidden = false
  $('#share-active').hidden = true
  $('#share-idle-hint').textContent = message
  $('#share-start').disabled = false
  $('#share-start').textContent = 'Start live room'
}

function setShareLive () {
  $('#share-idle').hidden = true
  $('#share-active').hidden = false
  $('#share-link').value = live.link
  $('#share-public-hint').textContent =
    'Phone won\'t open the link? Try another address below, or start a tunnel so it works over the internet.'
  populateAddresses()
  updateViewerCount()
}

function populateAddresses () {
  const select = $('#share-addr')
  const list = live.addresses || []

  if (list.length < 2) {
    select.hidden = true
    return
  }

  select.innerHTML = ''
  for (const entry of list) {
    const option = document.createElement('option')
    option.value = entry.url
    option.textContent = `${entry.ip}  (${entry.iface})`
    option.selected = entry.url === live.link
    select.appendChild(option)
  }
  select.hidden = false
}

function pickAddress (url) {
  if (!url) return
  live.link = url
  $('#share-link').value = url
  $('#share-mode').textContent = 'Local network'
}

function updateViewerCount () {
  const count = live.viewers.size
  const label = count === 1 ? '1 watching' : `${count} watching`
  $('#live-viewers').textContent = label
  $('#share-count').textContent = label
  btnShare.querySelector('.label').textContent = live.active ? label : 'Watch together'
}

async function ensureCode () {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const code = makeCode()
    const started = await api.live.start(code)
    if (!started || !started.ok) throw new Error(started?.error || 'Could not start the local server')
    live.code = code
    live.link = started.lan
    return started
  }
  throw new Error('Could not reserve a room code')
}

function buildCroppedStream (displayStream) {
  const source = document.createElement('video')
  source.muted = true
  source.playsInline = true
  source.srcObject = displayStream

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { alpha: false })
  live.canvas = canvas

  const refreshGeometry = async () => {
    const info = await api.capture.bounds()
    if (!info || !source.videoWidth) return
    const scaleX = source.videoWidth / Math.max(1, info.display.width)
    const scaleY = source.videoHeight / Math.max(1, info.display.height)

    const bx = (info.bounds.x - info.display.x) * scaleX
    const by = (info.bounds.y - info.display.y) * scaleY
    const bw = info.bounds.width * scaleX
    const bh = info.bounds.height * scaleY

    // even dimensions keep every encoder happy
    canvas.width = Math.max(2, Math.round(bw / 2) * 2)
    canvas.height = Math.max(2, Math.round(bh / 2) * 2)
    live.geo = { bx, by, bw, bh }
  }

  const draw = () => {
    if (!live.active) return
    if (live.geo && source.readyState >= 2) {
      ctx.drawImage(source, live.geo.bx, live.geo.by, live.geo.bw, live.geo.bh, 0, 0, canvas.width, canvas.height)
    }
    live.raf = requestAnimationFrame(draw)
  }

  return source.play()
    .catch(() => {})
    .then(async () => {
      await refreshGeometry()
      live.geoTimer = setInterval(refreshGeometry, 1000)
      draw()
      const cropped = canvas.captureStream(config.fps || 30)
      const audio = displayStream.getAudioTracks()
      return new MediaStream([...cropped.getVideoTracks(), ...audio])
    })
}

function callViewer (id, attempt = 0) {
  if (!live.active || !live.stream) return
  try {
    const call = live.peer.call(id, live.stream)
    if (!call && attempt < 3) {
      setTimeout(() => callViewer(id, attempt + 1), 800)
    }
  } catch {
    if (attempt < 3) setTimeout(() => callViewer(id, attempt + 1), 800)
  }
}

function applyRemoteControl (message) {
  try {
    // The viewer's timeline is the stream's, not the page's — never seek on it.
    view.send('wc:command', { action: message.action === 'pause' ? 'pause' : 'play' })
  } catch { /* no page attached */ }
}

function connectPartyPeer () {
  return new Promise((resolve, reject) => {
    const peer = new Peer('wcx-live-' + live.code, { debug: 0 })
    live.peer = peer
    let settled = false

    peer.on('open', () => {
      settled = true
      resolve()
    })

    peer.on('connection', (conn) => {
      conn.on('data', (message) => {
        if (!message) return
        if (message.t === 'hello' && message.viewerId) {
          live.viewers.set(conn.peer, message.viewerId)
          conn.send({ t: 'hello-ack' })
          callViewer(message.viewerId)
          updateViewerCount()
          broadcastStats()
        } else if (message.t === 'control') {
          applyRemoteControl(message)
        }
      })
      conn.on('close', () => {
        live.viewers.delete(conn.peer)
        updateViewerCount()
        broadcastStats()
      })
    })

    peer.on('error', (err) => {
      if (!settled) {
        settled = true
        reject(err)
        return
      }
      if (err.type === 'peer-unavailable') return
      showToast('Room error: ' + (err.type || err.message))
    })
  })
}

function broadcastStats () {
  if (!live.peer) return
  const message = { t: 'stats', viewers: live.viewers.size }
  for (const conn of live.peer.connections ? Object.values(live.peer.connections).flat() : []) {
    try { if (conn.open) conn.send(message) } catch {}
  }
}

async function startLive () {
  if (live.active || live.starting) return
  live.starting = true
  $('#share-start').disabled = true
  $('#share-start').textContent = 'Starting…'

  try {
    let ready = false
    let started = null
    for (let attempt = 0; attempt < 4 && !ready; attempt += 1) {
      started = await ensureCode()
      try {
        await connectPartyPeer()
        ready = true
      } catch (err) {
        if (live.peer) {
          try { live.peer.destroy() } catch {}
          live.peer = null
        }
        const taken = err && (err.type === 'unavailable-id' || /is taken/i.test(err.message || ''))
        if (!taken) throw err
        await new Promise((resolve) => setTimeout(resolve, 400))
      }
    }
    if (!ready) throw new Error('Could not reserve a room code')

    const prepare = await api.capture.prepare()
    if (!prepare || !prepare.ok) throw new Error(prepare?.error || 'No capture source')

    const display = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: config.fps || 30 } },
      audio: true
    })

    live.display = display
    live.active = true
    live.stream = await buildCroppedStream(display)

    live.addresses = Array.isArray(started.addresses) ? started.addresses : []
    if (live.addresses.length) live.link = started.lan || live.addresses[0].url

    live.pinned = await api.window.setAlwaysOnTop(true)
    btnPin.classList.toggle('on', Boolean(live.pinned))

    liveDock.hidden = false
    btnShare.classList.add('active')
    setShareLive()
    showToast('Room is live — share the link', 5000)
  } catch (err) {
    live.starting = false
    await stopLive(true)
    setShareIdle('Could not start: ' + (err.message || err))
    showToast('Could not start sharing: ' + (err.message || err))
    return
  }

  live.starting = false
}

async function stopLive (quiet = false) {
  live.active = false

  if (live.raf) cancelAnimationFrame(live.raf)
  if (live.geoTimer) clearInterval(live.geoTimer)
  live.raf = 0
  live.geoTimer = 0
  live.geo = null

  if (live.stream) live.stream.getTracks().forEach((t) => t.stop())
  if (live.display) live.display.getTracks().forEach((t) => t.stop())
  live.stream = null
  live.display = null

  if (live.peer) {
    try { live.peer.destroy() } catch {}
    live.peer = null
  }

  live.viewers.clear()
  await api.live.stop()

  liveDock.hidden = true
  btnShare.classList.remove('active')
  btnShare.querySelector('.label').textContent = 'Watch together'

  if (live.pinned) {
    await api.window.setAlwaysOnTop(false)
    btnPin.classList.remove('on')
    live.pinned = false
  }

  setShareIdle()
  if (!quiet) showToast('Stopped sharing', 2000)
}

function toggleSharePanel (force) {
  const show = typeof force === 'boolean' ? force : sharePanel.hidden
  sharePanel.hidden = !show
}

btnShare.addEventListener('click', () => toggleSharePanel())
$('#share-close').addEventListener('click', () => toggleSharePanel(false))
$('#home-share').addEventListener('click', () => toggleSharePanel(true))
$('#share-start').addEventListener('click', startLive)
$('#share-stop').addEventListener('click', () => stopLive())
$('#live-stop').addEventListener('click', () => stopLive())

async function copyLink () {
  const link = live.link || $('#share-link').value
  if (!link) return
  try {
    await navigator.clipboard.writeText(link)
    showToast('Link copied', 1800)
  } catch {
    $('#share-link').select()
    showToast('Press Ctrl+C to copy', 2500)
  }
}

$('#share-copy-link').addEventListener('click', copyLink)
$('#live-copy').addEventListener('click', copyLink)
$('#share-addr').addEventListener('change', (event) => pickAddress(event.target.value))

$('#share-public').addEventListener('click', async () => {
  const btn = $('#share-public')
  btn.disabled = true
  btn.textContent = 'Setting up tunnel…'
  $('#share-public-hint').textContent = 'First run downloads a small relay helper, then gives you a public link.'
  const result = await api.live.tunnel()
  btn.disabled = false
  btn.textContent = 'Get an internet link (tunnel)'

  if (!result || !result.ok) {
    $('#share-public-hint').textContent = result?.error || 'Tunnel failed.'
    return
  }

  live.link = `${result.url}/w/${live.code}`
  $('#share-link').value = live.link
  $('#share-mode').textContent = 'Internet (tunnel)'
  $('#share-addr').hidden = true
  $('#share-public-hint').textContent = 'That link works anywhere, including over mobile data.'
  showToast('Public link ready', 3000)
})

/* ------------------------------------------------------------------ *
 * settings
 * ------------------------------------------------------------------ */

const optFps = $('#opt-fps')
const optGpu = $('#opt-gpu')

function fillSettings () {
  optFps.value = String(config.fps || 30)
  optGpu.checked = Boolean(config.disableGpu)
  $('#meta-versions').textContent =
    `WebsiteRecX ${config.appVersion || ''} · Electron ${config.electron || ''} · Chrome ${config.chrome || ''}`
}

optFps.addEventListener('change', async () => {
  const result = await api.setConfig({ fps: Number(optFps.value) })
  config = { ...config, ...(result?.config || {}) }
  if (live.active) showToast('Frame rate applies next time you start a room', 3000)
})

optGpu.addEventListener('change', async () => {
  await api.setConfig({ disableGpu: optGpu.checked })
  if (optGpu.checked) showToast('Restart to apply', 3500)
})

function openSettings () {
  fillSettings()
  modal.hidden = false
}
function closeSettings () { modal.hidden = true }

$('#btn-settings').addEventListener('click', openSettings)
$('#modal-close').addEventListener('click', closeSettings)
$('#modal-done').addEventListener('click', closeSettings)
modal.addEventListener('click', (e) => { if (e.target === modal) closeSettings() })

/* ------------------------------------------------------------------ *
 * keyboard
 * ------------------------------------------------------------------ */

api.onShortcut((command) => {
  if (command === 'share') {
    toggleSharePanel()
  } else if (command === 'focus-url') {
    omniInput.focus()
    omniInput.select()
  } else if (command === 'escape') {
    if (!modal.hidden) { closeSettings(); return }
    if (!sharePanel.hidden) { toggleSharePanel(false); return }
    if (document.body.classList.contains('theater')) setTheater(false)
  }
})

window.addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')

  if (e.key === 'F9') {
    e.preventDefault()
    toggleSharePanel()
    return
  }
  if (e.key === 'F11') {
    e.preventDefault()
    api.window.setFullScreen(!isFullScreen)
    return
  }
  if (typing) {
    if (e.key === 'Escape') document.activeElement.blur()
    return
  }
  if (e.key === 'Escape') {
    if (!modal.hidden) { closeSettings(); return }
    if (!sharePanel.hidden) { toggleSharePanel(false); return }
    if (document.body.classList.contains('theater')) { setTheater(false); return }
  }
  if (e.key === 't' || e.key === 'T') setTheater(!document.body.classList.contains('theater'))
  if (e.key === 'p' || e.key === 'P') btnPin.click()
})

api.window.onState((state) => {
  isFullScreen = Boolean(state.fullScreen)
  btnPin.classList.toggle('on', Boolean(state.alwaysOnTop))
})

/* ------------------------------------------------------------------ *
 * boot
 * ------------------------------------------------------------------ */

api.getConfig().then((cfg) => {
  config = { ...config, ...cfg }
  fillSettings()
  if (cfg.startUrl) navigate(cfg.startUrl)
}).catch(() => {})

window.addEventListener('beforeunload', () => {
  if (live.active) {
    try { live.stream?.getTracks().forEach((t) => t.stop()) } catch {}
    api.live.stop()
  }
})

$('#home-input').focus()
setNavState()
