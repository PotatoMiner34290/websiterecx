import { gathered, RTC_CONFIG } from '../shared/room'
import type { PageEvent } from '../shared/types'

const MAX_BITRATE = 8_000_000
const MAX_WIDTH = 1920
const MAX_HEIGHT = 1080
const IDLE_MS = 300

/** On a Mac scripts cannot hear most videos, so the app captures the sound itself. */
const SENDS_SOUND = !navigator.platform.startsWith('Mac')

/** Taken before the page can replace it: it handles viewers' network addresses. */
const Connection = window.RTCPeerConnection

interface Call {
  id: string
  connection: RTCPeerConnection
}

/**
 * Streams one video to each viewer. The video is copied onto a canvas because Safari's engine
 * cannot capture one directly, which also lets the page swap videos without anyone rejoining.
 */
export class VideoShare {
  /** The site serves its video in a way that stops scripts from reading it. */
  blocked = false

  private calls = new Map<string, Call>()
  private video: HTMLVideoElement | null = null
  private canvas: HTMLCanvasElement | null = null
  private picture: CanvasRenderingContext2D | null = null
  private stream: MediaStream | null = null
  private fps = 30
  private lastDrawn = 0
  private readable = new WeakMap<HTMLVideoElement, { src: string; ok: boolean }>()

  private audio: AudioContext | null = null
  private sound: MediaStreamAudioDestinationNode | null = null
  private wired = new WeakSet<HTMLMediaElement>()

  constructor(
    private readonly frame: string,
    private readonly emit: (event: PageEvent) => void
  ) {
    // Browsers keep sound processing off until someone interacts with the page.
    for (const type of ['pointerdown', 'keydown']) {
      window.addEventListener(type, () => this.calls.size && void this.audio?.resume(), true)
    }
  }

  /** Follows the page's current video. Nothing is shared while there is none. */
  update(video: HTMLVideoElement | null): void {
    this.blocked = video !== null && !this.canRead(video)
    const usable = this.blocked ? null : video
    if (usable !== this.video) {
      this.video = usable
      if (usable && this.calls.size) this.watch(usable)
    }
    if (!usable) this.dropAll()
    if (!this.calls.size || !usable) return
    // A paused video produces no new frames, but someone may just have joined.
    if (performance.now() - this.lastDrawn > IDLE_MS) this.draw(usable)
    this.wireSound(usable)
  }

  async offer(viewer: string, fps: number, video: HTMLVideoElement | null): Promise<void> {
    this.drop(viewer)
    this.fps = fps
    this.update(video)
    if (!this.video || !Connection) return
    const stream = this.open()
    void this.audio?.resume()

    const call: Call = { id: crypto.randomUUID(), connection: new Connection(RTC_CONFIG) }
    const { connection } = call
    const first = this.calls.size === 0
    this.calls.set(viewer, call)
    if (first) this.watch(this.video)
    this.update(this.video)

    for (const track of stream.getTracks()) connection.addTrack(track, stream)
    connection.addEventListener('connectionstatechange', () => {
      if (this.calls.get(viewer) !== call) return
      if (connection.connectionState === 'connected') preferQuality(connection)
      if (connection.connectionState === 'failed') {
        this.drop(viewer)
        this.emit({ t: 'failed', viewer, call: call.id })
      }
    })
    await connection.setLocalDescription(await connection.createOffer())
    await gathered(connection)
    const sdp = connection.localDescription?.sdp
    if (sdp && this.calls.get(viewer) === call) {
      this.emit({ t: 'offer', viewer, call: call.id, frame: this.frame, sdp })
    }
  }

  async answer(viewer: string, id: string, sdp: string): Promise<void> {
    const call = this.calls.get(viewer)
    if (call?.id !== id) return
    await call.connection.setRemoteDescription({ type: 'answer', sdp }).catch(() => {
      this.drop(viewer)
      this.emit({ t: 'failed', viewer, call: id })
    })
    preferQuality(call.connection)
  }

  drop(viewer: string): void {
    this.calls.get(viewer)?.connection.close()
    this.calls.delete(viewer)
  }

  dropAll(): void {
    for (const viewer of [...this.calls.keys()]) this.drop(viewer)
  }

  private open(): MediaStream {
    if (this.stream) return this.stream
    this.canvas = document.createElement('canvas')
    this.canvas.width = 1280
    this.canvas.height = 720
    this.picture = this.canvas.getContext('2d', { alpha: false })
    this.stream = this.canvas.captureStream()
    for (const track of this.stream.getVideoTracks()) track.contentHint = 'detail' // sharp over smooth
    if (!SENDS_SOUND) return this.stream
    this.audio = new AudioContext()
    this.sound = this.audio.createMediaStreamDestination()
    for (const track of this.sound.stream.getAudioTracks()) this.stream.addTrack(track)
    return this.stream
  }

  private watch(video: HTMLVideoElement): void {
    const next = () => {
      if (this.video !== video || !this.calls.size) return
      // Displays and videos drift, so allow frames that arrive a little early.
      if (performance.now() - this.lastDrawn > 700 / this.fps) this.draw(video)
      if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(next)
      else requestAnimationFrame(next)
    }
    next()
  }

  private draw(video: HTMLVideoElement): void {
    const { canvas, picture } = this
    if (!canvas || !picture || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
    const scale = Math.min(1, MAX_WIDTH / video.videoWidth, MAX_HEIGHT / video.videoHeight)
    const width = Math.round((video.videoWidth * scale) / 2) * 2
    const height = Math.round((video.videoHeight * scale) / 2) * 2
    if (!width || !height) return
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    picture.drawImage(video, 0, 0, width, height)
    this.lastDrawn = performance.now()
  }

  /**
   * Sends the video's sound to viewers as well as the speakers. It cannot be undone, and would
   * silence the video for the host if sound processing were still off, so that comes first.
   */
  private wireSound(video: HTMLVideoElement): void {
    const { audio, sound } = this
    if (!audio || !sound || audio.state !== 'running' || this.wired.has(video)) return
    this.wired.add(video)
    try {
      const source = audio.createMediaElementSource(video)
      source.connect(sound)
      source.connect(audio.destination)
    } catch {
      // The page already processes this video's sound itself. Viewers get the picture only.
    }
  }

  private canRead(video: HTMLVideoElement): boolean {
    const known = this.readable.get(video)
    if (known?.src === video.currentSrc) return known.ok
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return true
    const test = document.createElement('canvas')
    test.width = test.height = 1
    const picture = test.getContext('2d')
    let ok = true
    try {
      picture?.drawImage(video, 0, 0, 1, 1)
      picture?.getImageData(0, 0, 1, 1)
    } catch {
      ok = false
    }
    this.readable.set(video, { src: video.currentSrc, ok })
    return ok
  }
}

/** Browsers cap video near 2.5 Mbps and blur it by default. Films need the opposite trade. */
function preferQuality(connection: RTCPeerConnection): void {
  for (const sender of connection.getSenders()) {
    if (sender.track?.kind !== 'video') continue
    const parameters = sender.getParameters()
    parameters.degradationPreference = 'maintain-resolution'
    for (const encoding of parameters.encodings) encoding.maxBitrate = MAX_BITRATE
    void sender.setParameters(parameters).catch(() => {})
  }
}
