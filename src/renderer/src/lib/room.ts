import { type DataConnection, type MediaConnection, Peer } from 'peerjs'
import { makeRoomCode, PEER_OPTIONS, parseViewerMessage, peerIdFor } from '../../../shared/room'
import type { Address, HostMessage, Settings } from '../../../shared/types'

const MAX_BITRATE = 8_000_000

export interface RoomState {
  status: 'idle' | 'starting' | 'live'
  error: string
  code: string
  addresses: Address[]
  viewers: number
  publicUrl: string
  tunnel: 'off' | 'starting' | 'on'
  tunnelError: string
}

export interface Playing {
  paused: boolean
  protected: boolean
  viewerControl: boolean
}

const IDLE: RoomState = {
  status: 'idle',
  error: '',
  code: '',
  addresses: [],
  viewers: 0,
  publicUrl: '',
  tunnel: 'off',
  tunnelError: ''
}

class Stopped extends Error {}

/** A watch room: captures the page and sends it to every viewer who opens the link. */
export class Room {
  private state = IDLE
  private listeners = new Set<() => void>()
  private peer: Peer | null = null
  private stream: MediaStream | null = null
  private viewers = new Map<string, { connection: DataConnection; call: MediaConnection }>()
  private playing: Playing = { paused: false, protected: false, viewerControl: true }
  private session = 0

  getState = (): RoomState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private set(patch: Partial<RoomState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  async start(fps: Settings['fps']): Promise<void> {
    if (this.state.status !== 'idle') return
    const session = ++this.session
    const checkpoint = () => {
      if (session !== this.session) throw new Stopped()
    }
    this.set({ ...IDLE, status: 'starting' })

    try {
      // First, while the click still counts as a user gesture.
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: fps, max: fps }, width: { ideal: 1920, max: 1920 }, height: { ideal: 1080, max: 1080 } },
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      })
      if (session !== this.session) {
        for (const track of stream.getTracks()) track.stop()
        throw new Stopped()
      }
      this.stream = stream
      const [video] = stream.getVideoTracks()
      if (video) {
        video.contentHint = 'motion'
        video.addEventListener('ended', () => void this.stop())
      }
      this.applyProtection()

      const code = await this.openPeer(session)
      checkpoint()
      const server = await window.webrecx.startServer(code)
      checkpoint()
      if (!server.ok) throw new Error(server.error)
      const addresses = server.addresses.length
        ? server.addresses
        : [{ ip: '127.0.0.1', iface: 'this computer', url: server.local }]
      this.set({ status: 'live', code, addresses })
    } catch (error) {
      if (error instanceof Stopped || session !== this.session) return
      const message = error instanceof Error ? error.message : String(error)
      await this.stop()
      this.set({ error: `Could not start the room. ${message}` })
    }
  }

  async stop(): Promise<void> {
    this.session += 1
    for (const track of this.stream?.getTracks() ?? []) track.stop()
    this.stream = null
    this.viewers.clear()
    this.peer?.destroy()
    this.peer = null
    this.set(IDLE)
    await window.webrecx.stopSharing()
  }

  async openTunnel(): Promise<void> {
    if (this.state.status !== 'live' || this.state.tunnel !== 'off') return
    const session = this.session
    this.set({ tunnel: 'starting', tunnelError: '' })
    const result = await window.webrecx.startTunnel()
    if (session !== this.session) return
    if (result.ok) this.set({ tunnel: 'on', publicUrl: `${result.url}/w/${this.state.code}` })
    else this.set({ tunnel: 'off', tunnelError: result.error })
  }

  /** Keeps viewers in step with what the page is doing. */
  update(playing: Playing): void {
    this.playing = playing
    this.applyProtection()
    this.broadcast(this.playingMessage())
  }

  /** DRM-protected media plays locally but is never sent out. */
  private applyProtection(): void {
    for (const track of this.stream?.getTracks() ?? []) track.enabled = !this.playing.protected
  }

  private playingMessage(): HostMessage {
    return { t: 'state', ...this.playing }
  }

  private async openPeer(session: number): Promise<string> {
    const code = makeRoomCode()
    const peer = new Peer(peerIdFor(code), PEER_OPTIONS)
    this.peer = peer
    await new Promise<void>((resolve, reject) => {
      peer.once('open', () => resolve())
      peer.once('error', reject)
      peer.once('close', () => reject(new Stopped()))
    })
    // Losing the matchmaking server only stops new viewers from joining, so quietly rejoin.
    peer.on('disconnected', () => {
      setTimeout(() => {
        if (session === this.session && peer.disconnected && !peer.destroyed) peer.reconnect()
      }, 2000)
    })
    peer.on('error', (error) => console.warn('[room]', error.type, error.message))
    peer.on('connection', (connection) => this.accept(connection))
    return code
  }

  private accept(connection: DataConnection): void {
    connection.on('data', (data) => {
      const message = parseViewerMessage(data)
      if (message?.t === 'hello') this.admit(connection)
      if (message?.t === 'control' && this.playing.viewerControl && this.viewers.has(connection.connectionId)) {
        void window.webrecx.controlPlayback(message.action)
      }
    })
    const leave = () => {
      const viewer = this.viewers.get(connection.connectionId)
      if (!viewer) return
      this.viewers.delete(connection.connectionId)
      viewer.call.close()
      this.announceViewers()
    }
    connection.on('close', leave)
    connection.on('error', leave)
    connection.on('iceStateChanged', (ice) => {
      if (ice === 'failed' || ice === 'closed') leave()
    })
  }

  private admit(connection: DataConnection): void {
    if (!this.peer || !this.stream || this.viewers.has(connection.connectionId)) return
    const call = this.peer.call(connection.peer, this.stream)
    if (!call) return
    this.viewers.set(connection.connectionId, { connection, call })
    preferQuality(call)
    void connection.send(this.playingMessage())
    this.announceViewers()
  }

  private announceViewers(): void {
    this.set({ viewers: this.viewers.size })
    this.broadcast({ t: 'stats', viewers: this.viewers.size })
  }

  private broadcast(message: HostMessage): void {
    for (const { connection } of this.viewers.values()) {
      if (connection.open) void connection.send(message)
    }
  }
}

/**
 * By default browsers cap video near 2.5 Mbps and shrink the picture to a thumbnail while
 * they work out how fast the connection is. Films need the opposite trade.
 */
function preferQuality(call: MediaConnection): void {
  const connection = call.peerConnection
  const apply = () => {
    for (const sender of connection.getSenders()) {
      if (sender.track?.kind !== 'video') continue
      const parameters = sender.getParameters()
      parameters.degradationPreference = 'maintain-resolution'
      for (const encoding of parameters.encodings) encoding.maxBitrate = MAX_BITRATE
      void sender.setParameters(parameters).catch((error) => console.warn('[room] quality', error))
    }
  }
  apply()
  connection.addEventListener('connectionstatechange', () => {
    if (connection.connectionState === 'connected') apply()
  })
}
