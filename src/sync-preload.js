'use strict'

/**
 * Runs inside the page (webview guest). It never touches DRM or the stream
 * itself — it only reads and drives the HTML5 <video> element that the site's
 * own player already created, so a group can stay in step.
 */

const { ipcRenderer } = require('electron')

let suppressUntil = 0
const attached = new WeakSet()

function pickVideo () {
  const videos = Array.from(document.querySelectorAll('video'))
  if (videos.length === 0) return null

  const playing = videos.find((v) => !v.paused && v.readyState >= 2)
  if (playing) return playing

  let best = videos[0]
  for (const v of videos) {
    if (v.clientWidth * v.clientHeight > best.clientWidth * best.clientHeight) best = v
  }
  return best
}

function snapshot () {
  const v = pickVideo()
  if (!v) return null
  return {
    time: v.currentTime,
    paused: v.paused,
    rate: v.playbackRate,
    duration: Number.isFinite(v.duration) ? v.duration : 0,
    title: document.title
  }
}

function emit (type, extra) {
  if (Date.now() < suppressUntil) return
  const state = snapshot()
  if (!state) return
  ipcRenderer.sendToHost('wc:event', { type, ...state, ...extra })
}

function attach (video) {
  if (!video || attached.has(video)) return
  attached.add(video)

  video.addEventListener('play', () => emit('play'))
  video.addEventListener('pause', () => emit('pause'))
  video.addEventListener('seeked', () => emit('seek'))
  video.addEventListener('ratechange', () => emit('rate'))
  video.addEventListener('ended', () => emit('pause'))
}

function scan () {
  const v = pickVideo()
  if (v) attach(v)
}

function watchForPlayers () {
  scan()
  const observer = new MutationObserver(() => scan())
  observer.observe(document.documentElement, { childList: true, subtree: true })
  setInterval(scan, 2000)
}

ipcRenderer.on('wc:command', (_event, command) => {
  const v = pickVideo()
  if (!v) return

  suppressUntil = Date.now() + 900

  if (typeof command.time === 'number' && Number.isFinite(command.time)) {
    const drift = Math.abs(v.currentTime - command.time)
    if (drift > 1.2) {
      try { v.currentTime = command.time } catch { /* live streams reject seeks */ }
    }
  }

  if (command.action === 'play') {
    const p = v.play()
    if (p && typeof p.catch === 'function') p.catch(() => {})
  } else if (command.action === 'pause') {
    v.pause()
  }
})

ipcRenderer.on('wc:askstate', () => {
  const state = snapshot()
  if (state) ipcRenderer.sendToHost('wc:state', state)
})

watchForPlayers()
