'use strict'

const video = document.getElementById('video')
const veil = document.getElementById('veil')
const veilTitle = document.getElementById('veil-title')
const veilText = document.getElementById('veil-text')
const stats = document.getElementById('stats')
const playBtn = document.getElementById('playpause')
const muteBtn = document.getElementById('mute')

const code = location.pathname.split('/').filter(Boolean).pop() || ''
let peer = null
let conn = null
let attempts = 0
let connected = false

function setVeil (title, text) {
  veilTitle.textContent = title
  veilText.textContent = text
  veil.classList.remove('hide')
}

function hideVeil () {
  veil.classList.add('hide')
}

function send (message) {
  if (conn && conn.open) conn.send(message)
}

function connect () {
  peer = new Peer()

  peer.on('open', () => {
    conn = peer.connect('wcx-live-' + code, { reliable: true })

    conn.on('open', () => {
      connected = true
      conn.send({ t: 'hello', viewerId: peer.id })
      setVeil('Waiting for the stream…', 'Connected. The host will start sending shortly.')
    })

    conn.on('data', (msg) => {
      if (!msg) return
      if (msg.t === 'hello-ack') {
        setVeil('Waiting for the stream…', 'Room found. Starting…')
      }
      if (msg.t === 'stats') {
        stats.textContent = `${msg.viewers} watching`
      }
      if (msg.t === 'error') {
        setVeil('Room problem', msg.message || 'The host closed the room.')
      }
    })

    conn.on('close', () => {
      connected = false
      setVeil('Disconnected', 'The host stopped sharing. Reload to rejoin.')
    })
  })

  peer.on('call', (call) => {
    call.answer()
    call.on('stream', (stream) => {
      video.srcObject = stream
      video.play().catch(() => {})
      hideVeil()
      attempts = 0
    })
    call.on('close', () => {
      setVeil('Stream ended', 'The host stopped sharing.')
    })
  })

  peer.on('error', (err) => {
    if (err.type === 'peer-unavailable') {
      attempts += 1
      if (attempts < 5) {
        setVeil('Room not open yet', `Retrying… (${attempts}/5)`)
        setTimeout(connect, 2500)
      } else {
        setVeil('Room not found', 'The code is wrong or the host stopped sharing.')
      }
      return
    }
    setVeil('Connection error', err.type || String(err))
  })
}

playBtn.addEventListener('click', () => {
  const pausing = !video.paused
  if (pausing) video.pause()
  else video.play().catch(() => {})
  playBtn.innerHTML = pausing ? '&#x25B6;' : '&#x23F8;'
  send({ t: 'control', action: pausing ? 'pause' : 'play', time: video.currentTime })
})

muteBtn.addEventListener('click', () => {
  video.muted = !video.muted
  muteBtn.innerHTML = video.muted ? '&#x1F507;' : '&#x1F50A;'
})

document.getElementById('fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen().catch(() => {})
})

video.addEventListener('play', () => { playBtn.innerHTML = '&#x23F8;' })
video.addEventListener('pause', () => { playBtn.innerHTML = '&#x25B6;' })

if (!code) {
  setVeil('No room code', 'Open the full share link from the host.')
} else {
  connect()
}
