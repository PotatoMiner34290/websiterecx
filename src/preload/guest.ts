/**
 * Runs in every frame of the loaded page. It reports whether that frame's video is
 * playing or DRM-protected, and plays or pauses it when the room asks.
 */
import { ipcRenderer } from 'electron'
import type { GuestState, Playback } from '../shared/types'

const MIN_PLAYER_AREA = 200 * 150

let sawEncryptedMedia = false
let lastSent = ''

const area = (video: HTMLVideoElement) => video.clientWidth * video.clientHeight

function mainVideo(): HTMLVideoElement | null {
  const videos = [...document.querySelectorAll('video')].filter((video) => area(video) >= MIN_PLAYER_AREA)
  const playing = videos.filter((video) => !video.paused)
  return (playing.length ? playing : videos).sort((a, b) => area(b) - area(a))[0] ?? null
}

function report(): void {
  const video = mainVideo()
  const anyKeys = [...document.querySelectorAll('video, audio')].some(
    (media) => (media as HTMLMediaElement).mediaKeys !== null
  )
  const state: GuestState = {
    hasVideo: video !== null,
    paused: video?.paused ?? true,
    protected: anyKeys || sawEncryptedMedia
  }
  const serialized = JSON.stringify(state)
  if (serialized === lastSent) return
  lastSent = serialized
  ipcRenderer.sendToHost('guest:state', state)
}

for (const type of ['play', 'pause', 'ended', 'loadedmetadata']) {
  document.addEventListener(type, report, true)
}
document.addEventListener(
  'encrypted',
  () => {
    sawEncryptedMedia = true
    report()
  },
  true
)
setInterval(report, 1000)

ipcRenderer.on('guest:playback', (_event, action: Playback) => {
  const video = mainVideo()
  if (!video) return
  if (action === 'pause') video.pause()
  // Only resume something already watched, so this never starts an idle ad or preview.
  else if (video.played.length > 0) void video.play().catch(() => {})
})
