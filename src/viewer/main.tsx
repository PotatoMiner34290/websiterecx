import { Maximize, Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { type ComponentProps, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { HostMessage, Picture } from '../shared/types'
import { ViewerSession, type ViewerState } from './session'
import './style.css'

const HIDE_CONTROLS_MS = 2500

const NOTICES: Record<Exclude<ViewerState['phase'], 'watching'>, [title: string, text: string]> = {
  connecting: ['Finding the room', 'This only takes a moment.'],
  waiting: ['You’re in', 'Waiting for the picture.'],
  ended: ['That’s a wrap', 'The host stopped the room.'],
  'not-found': ['This room isn’t open', 'Check the link, or ask the host to start it again.'],
  failed: ['Couldn’t connect', 'Your network may be blocking video calls. Try another one, such as mobile data.']
}

const PICTURES: Partial<Record<Picture, [title: string, text: string]>> = {
  none: ['You’re in', 'Waiting for the host to play something.'],
  protected: [
    'The host is watching something copy-protected',
    'It can’t be shared. The picture returns when they open something else.'
  ],
  blocked: ['This site doesn’t allow sharing', 'The picture returns when the host opens something else.']
}

type Playing = Extract<HostMessage, { t: 'state' }>

function Viewer({ code }: { code: string }) {
  const [state, setState] = useState<ViewerState>({ phase: 'connecting' })
  const [playing, setPlaying] = useState<Playing>({ t: 'state', paused: false, picture: 'ok', viewerControl: true })
  const [viewers, setViewers] = useState(1)
  const [muted, setMuted] = useState(false)
  const [idle, setIdle] = useState(false)
  const session = useRef<ViewerSession | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const idleTimer = useRef(0)

  useEffect(() => {
    const current = new ViewerSession(code, {
      onState: setState,
      onMessage: (message) => {
        if (message.t === 'stats') setViewers(message.viewers)
        else if (message.t === 'state') setPlaying(message)
      }
    })
    session.current = current
    return () => current.dispose()
  }, [code])

  const stream = state.phase === 'watching' ? state.stream : null
  useEffect(() => {
    const element = video.current
    if (!element || !stream) return
    element.srcObject = stream
    // Browsers refuse sound before a click, so fall back to muted and offer it.
    element.play().catch(() => {
      setMuted(true)
      element.muted = true
      void element.play().catch(() => {})
    })
  }, [stream])

  const wake = () => {
    setIdle(false)
    clearTimeout(idleTimer.current)
    idleTimer.current = window.setTimeout(() => setIdle(true), HIDE_CONTROLS_MS)
  }
  useEffect(wake, [stream])

  const toggleMute = () => {
    if (video.current) video.current.muted = !muted
    setMuted(!muted)
  }

  const toggleFullScreen = () => {
    const element = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    if (document.fullscreenElement) void document.exitFullscreen()
    else if (document.documentElement.requestFullscreen) void document.documentElement.requestFullscreen().catch(() => {})
    else element?.webkitEnterFullscreen?.() // iPhone
  }

  const notice = state.phase !== 'watching' && state.phase !== 'waiting' ? NOTICES[state.phase] : (PICTURES[playing.picture] ?? (stream ? null : NOTICES.waiting))

  return (
    <div
      className={`fixed inset-0 bg-black ${idle && !notice ? 'cursor-none' : ''}`}
      onPointerMove={wake}
      onPointerDown={wake}
      onKeyDown={wake}
    >
      <video ref={video} playsInline muted={muted} className="size-full object-contain" />

      {notice && (
        <div role="status" className="absolute inset-0 grid place-items-center bg-room p-8">
          <div className="max-w-[40ch]">
            <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em] text-balance">{notice[0]}</h1>
            <p className="mt-2 text-[16px] text-dim">{notice[1]}</p>
            {['ended', 'not-found', 'failed'].includes(state.phase) && (
              <button
                type="button"
                onClick={() => location.reload()}
                className="mt-6 h-11 rounded-xl bg-ticket px-6 font-semibold text-ticket-ink transition-colors hover:bg-white"
              >
                Try again
              </button>
            )}
          </div>
        </div>
      )}

      {stream && !notice && muted && (
        <button
          type="button"
          onClick={toggleMute}
          className="absolute top-[max(16px,env(safe-area-inset-top))] left-1/2 flex h-11 -translate-x-1/2 items-center gap-2 rounded-xl bg-ticket px-5 font-semibold text-ticket-ink"
        >
          <VolumeX size={18} /> Turn on sound
        </button>
      )}

      {stream && !notice && (
        <div
          className={`absolute inset-x-0 bottom-0 flex items-center gap-1 bg-linear-to-t from-black/85 to-transparent px-4 pt-16 pb-[max(12px,env(safe-area-inset-bottom))] transition-opacity duration-200 focus-within:opacity-100 ${
            idle && !playing.paused ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {playing.viewerControl && (
            <Control
              label={playing.paused ? 'Play for everyone' : 'Pause for everyone'}
              onClick={() => session.current?.control(playing.paused ? 'play' : 'pause')}
            >
              {playing.paused ? <Play size={22} fill="currentColor" /> : <Pause size={22} fill="currentColor" />}
            </Control>
          )}
          <Control label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}>
            {muted ? <VolumeX size={22} /> : <Volume2 size={22} />}
          </Control>
          <span className="flex-1 px-2 text-ivory tabular-nums">
            {playing.paused ? 'Paused' : `${viewers} watching`}
          </span>
          <Control label="Full screen" onClick={toggleFullScreen}>
            <Maximize size={20} />
          </Control>
        </div>
      )}
    </div>
  )
}

function Control({ label, ...props }: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="grid size-11 place-items-center rounded-lg text-ivory transition-colors hover:bg-white/15"
      {...props}
    />
  )
}

const root = document.getElementById('root')
const code = location.pathname.match(/^\/w\/([A-Z0-9]+)$/)?.[1]
if (root && code) createRoot(root).render(<Viewer code={code} />)
