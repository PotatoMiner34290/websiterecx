/**
 * Runs in every frame of the loaded page, before the page's own scripts. It finds the video,
 * plays or pauses it, and streams it straight to viewers when asked.
 *
 * The app talks only to the top frame, through `window.__wcx`. Frames talk to each other with
 * messages that carry a token the page never sees.
 */
import type { PageCommand, PageEvent, PageSnapshot, Shortcut } from '../shared/types'
import { VideoShare } from './share'
import { chooseSource, type FrameReport, pictureOf } from './source'

const TOKEN = '__WCX_TOKEN__' // filled in by the app
const REPORT_MS = 500
const FORGET_FRAME_MS = 4000
const MIN_PLAYER_AREA = 200 * 150

type Envelope = { report: FrameReport } | { event: PageEvent } | { command: PageCommand }

const isTop = window === window.top
const id = Math.random().toString(36).slice(2)
/** Kept from before the page could replace it. */
const post: (this: Window, message: unknown, target: string) => void = window.postMessage
const share = new VideoShare(id, emit)

let sawEncryptedMedia = false

// --- This frame's video ---

const area = (video: HTMLVideoElement) => video.clientWidth * video.clientHeight

function mainVideo(): HTMLVideoElement | null {
  const videos = [...document.querySelectorAll('video')].filter((video) => area(video) >= MIN_PLAYER_AREA)
  const playing = videos.filter((video) => !video.paused)
  return (playing.length ? playing : videos).sort((a, b) => area(b) - area(a))[0] ?? null
}

function usesCopyProtection(): boolean {
  sawEncryptedMedia ||= [...document.querySelectorAll('video, audio')].some((element) => {
    const media = element as HTMLMediaElement & { webkitKeys?: unknown }
    return Boolean(media.mediaKeys || media.webkitKeys)
  })
  return sawEncryptedMedia
}

function report(): void {
  const isProtected = usesCopyProtection()
  const video = mainVideo()
  share.update(isProtected ? null : video)
  send({
    report: {
      id,
      hasVideo: video !== null,
      paused: video?.paused ?? true,
      protected: isProtected,
      blocked: share.blocked,
      area: video ? area(video) : 0
    }
  })
}

for (const type of ['play', 'pause', 'ended', 'loadedmetadata']) document.addEventListener(type, report, true)
for (const type of ['encrypted', 'webkitneedkey']) {
  document.addEventListener(
    type,
    () => {
      sawEncryptedMedia = true
      report()
    },
    true
  )
}
setInterval(report, REPORT_MS)

function run(command: PageCommand): void {
  switch (command.t) {
    case 'playback': {
      const video = mainVideo()
      if (command.action === 'pause') video?.pause()
      // Only resume something already watched, so this never starts an idle ad or preview.
      else if (video && video.played.length > 0) void video.play().catch(() => {})
      break
    }
    case 'offer':
      if (command.frame === id && !usesCopyProtection()) void share.offer(command.viewer, command.fps, mainVideo())
      break
    case 'answer':
      if (command.frame === id) void share.answer(command.viewer, command.call, command.sdp)
      break
    case 'drop':
      share.drop(command.viewer)
      break
    case 'drop-all':
      share.dropAll()
  }
}

// --- Shortcuts pressed while the page has focus ---

const mac = navigator.platform.startsWith('Mac')

function shortcutFor(event: KeyboardEvent): Shortcut | null {
  const key = event.key.toLowerCase()
  const mod = mac ? event.metaKey : event.ctrlKey
  if (key === 'f9') return 'share'
  if (key === 'f11' || (mod && event.shiftKey && key === 'f')) return 'full-screen'
  if (mod && key === 'l') return 'focus-url'
  if (key === 'f5' || (mod && key === 'r')) return 'reload-page'
  return key === 'escape' ? 'escape' : null
}

window.addEventListener(
  'keydown',
  (event) => {
    const shortcut = event.isTrusted ? shortcutFor(event) : null
    if (!shortcut) return
    emit({ t: 'shortcut', shortcut })
    // The page still gets Escape: it may be closing something of its own.
    if (shortcut === 'escape') return
    event.preventDefault()
    event.stopImmediatePropagation()
  },
  true
)

// --- Talking between frames ---

function send(envelope: Envelope): void {
  if (isTop) receive(envelope)
  else post.call(window.top as Window, { [TOKEN]: envelope }, '*')
}

function emit(event: PageEvent): void {
  send({ event })
}

// Registered before any of the page's own listeners, which never get to see the token.
window.addEventListener(
  'message',
  (event) => {
    const data: unknown = event.data
    if (typeof data !== 'object' || data === null || !(TOKEN in data)) return
    event.stopImmediatePropagation()
    const envelope = (data as Record<string, Envelope>)[TOKEN] as Envelope
    if (isTop && 'report' in envelope) {
      children.set(envelope.report.id, { window: event.source as Window, origin: event.origin })
    }
    receive(envelope)
  },
  true
)

/** Frames that proved they run this script. Only they are sent commands, never a frame the page made up. */
const children = new Map<string, { window: Window; origin: string }>()
const frames = new Map<string, { report: FrameReport; at: number }>()
let events: PageEvent[] = []
let source: string | null = null

function receive(envelope: Envelope): void {
  if ('command' in envelope) {
    run(envelope.command)
    for (const { window: frame, origin } of children.values()) {
      post.call(frame, { [TOKEN]: envelope }, origin === 'null' ? '*' : origin)
    }
  } else if (isTop) {
    if ('event' in envelope) events.push(envelope.event)
    else frames.set(envelope.report.id, { report: envelope.report, at: Date.now() })
  }
}

// --- Talking to the app ---

function snapshot(): PageSnapshot {
  for (const [frame, { at }] of frames) {
    if (Date.now() - at <= FORGET_FRAME_MS) continue
    frames.delete(frame)
    children.delete(frame)
  }
  const reports = [...frames.values()].map(({ report }) => report)
  const withVideo = reports.filter((frame) => frame.hasVideo)
  source = chooseSource(reports, source)
  const sent = events
  events = []
  return {
    url: location.href,
    title: document.title,
    fullScreen: document.fullscreenElement !== null,
    paused: withVideo.length > 0 && withVideo.every((frame) => frame.paused),
    picture: pictureOf(reports),
    source,
    events: sent
  }
}

if (isTop) {
  Object.defineProperty(window, '__wcx', {
    value: (token: string, commands: PageCommand[]) => {
      if (token !== TOKEN) return null
      for (const command of commands) receive({ command })
      return JSON.stringify(snapshot())
    }
  })
}
