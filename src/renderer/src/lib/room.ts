import { type DataConnection, Peer } from 'peerjs'
import { hifi, makeRoomCode, PEER_OPTIONS, parseViewerMessage, peerIdFor } from '../../../shared/room'
import type { Address, HostMessage, PageCommand, PageEvent, PageSnapshot, Picture, Settings } from '../../../shared/types'
import { native } from './native'
import { PageSound } from './sound'

const RETRY_MS = 1500
const SILENT_AFTER_MS = 10_000

export interface RoomState {
  status: 'idle' | 'starting' | 'live'
  error: string
  code: string
  addresses: Address[]
  viewers: number
  publicUrl: string
  tunnel: 'off' | 'starting' | 'on'
  tunnelError: string
  /** The video has been playing a while, yet macOS passes on no sound. */
  silent: boolean
}

const IDLE: RoomState = {
  status: 'idle',
  error: '',
  code: '',
  addresses: [],
  viewers: 0,
  publicUrl: '',
  tunnel: 'off',
  tunnelError: '',
  silent: false
}

class Stopped extends Error {}

/**
 * A watch room. It keeps track of who is in it and introduces them to the page, which streams
 * its video straight to each of them.
 */
export class Room {
  private state = IDLE
  private listeners = new Set<() => void>()
  private peer: Peer | null = null
  private viewers = new Map<string, DataConnection>()
  private sound: PageSound | null = null
  private playingSince = 0
  private session = 0

  private fps: Settings['fps'] = 30
  private viewerControl = true
  private source: string | null = null
  private picture: Picture = 'none'
  private paused = false
  private commands: PageCommand[] = []

  getState = (): RoomState => this.state

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private set(patch: Partial<RoomState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  async start(): Promise<void> {
    if (this.state.status !== 'idle') return
    const session = ++this.session
    this.set({ ...IDLE, status: 'starting' })
    this.sound = PageSound.start() // Now, while the click that got us here still counts.
    this.playingSince = 0
    try {
      if (typeof RTCPeerConnection === 'undefined') {
        throw new Error('This computer’s web engine does not support live video.')
      }
      const code = await this.openPeer(session)
      if (session !== this.session) throw new Stopped()
      const addresses = await native.live.start(code)
      if (session !== this.session) throw new Stopped()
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
    this.viewers.clear()
    this.commands = [{ t: 'drop-all' }]
    this.peer?.destroy()
    this.peer = null
    this.sound?.stop()
    this.sound = null
    this.set(IDLE)
    await native.live.stop()
  }

  async openTunnel(): Promise<void> {
    if (this.state.status !== 'live' || this.state.tunnel !== 'off') return
    const session = this.session
    this.set({ tunnel: 'starting', tunnelError: '' })
    try {
      const url = await native.live.tunnel()
      if (session === this.session) this.set({ tunnel: 'on', publicUrl: `${url}/w/${this.state.code}` })
    } catch (error) {
      if (session === this.session) this.set({ tunnel: 'off', tunnelError: String(error) })
    }
  }

  configure({ fps, viewerControl }: Settings): void {
    this.fps = fps
    this.viewerControl = viewerControl
    this.broadcast(this.playing())
  }

  // --- The page ---

  takeCommands(): PageCommand[] {
    const taken = this.commands
    this.commands = []
    return taken
  }

  /** Keeps viewers in step with what the page is doing. */
  follow(snapshot: PageSnapshot | null): void {
    const { source = null, picture = 'none', paused = false } = snapshot ?? {}
    this.listen(picture === 'ok', paused)
    if (picture !== this.picture || paused !== this.paused) {
      this.picture = picture
      this.paused = paused
      this.broadcast(this.playing())
    }
    if (source === this.source) return
    this.source = source
    // Whatever was meant for the last page or video no longer applies.
    this.commands = [{ t: 'drop-all' }]
    for (const viewer of this.viewers.keys()) this.call(viewer)
  }

  private listen(shared: boolean, paused: boolean): void {
    if (!this.sound) return
    this.sound.allowed = shared
    if (!shared || paused) this.playingSince = 0
    else this.playingSince ||= Date.now()
    const since = Math.max(this.playingSince, this.sound.heardAt)
    const silent = this.playingSince > 0 && Date.now() - since > SILENT_AFTER_MS
    if (silent !== this.state.silent) this.set({ silent })
  }

  onPage(event: PageEvent): void {
    if (event.t === 'offer' && event.frame === this.source) {
      const message: HostMessage = { t: 'offer', call: event.call, sdp: event.sdp }
      void this.viewers.get(event.viewer)?.send(message)
    } else if (event.t === 'failed') {
      setTimeout(() => this.call(event.viewer), RETRY_MS)
    }
  }

  /** Asks the page to start streaming to a viewer. */
  private call(viewer: string): void {
    if (!this.source || !this.viewers.has(viewer)) return
    this.commands.push({ t: 'offer', frame: this.source, viewer, fps: this.fps })
  }

  private playing(): HostMessage {
    return { t: 'state', paused: this.paused, picture: this.picture, viewerControl: this.viewerControl }
  }

  // --- Viewers ---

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
    const viewer = connection.connectionId
    connection.on('data', (data) => {
      const message = parseViewerMessage(data)
      if (message?.t === 'hello') this.admit(connection)
      if (!message || !this.viewers.has(viewer)) return
      if (message.t === 'control' && this.viewerControl) this.commands.push({ t: 'playback', action: message.action })
      if (message.t === 'answer' && this.source) {
        this.commands.push({ t: 'answer', frame: this.source, viewer, call: message.call, sdp: message.sdp })
      }
    })
    const leave = () => {
      if (!this.viewers.delete(viewer)) return
      this.commands.push({ t: 'drop', viewer })
      this.announceViewers()
    }
    connection.on('close', leave)
    connection.on('error', leave)
    connection.on('iceStateChanged', (ice) => {
      if (ice === 'failed' || ice === 'closed') leave()
    })
  }

  private admit(connection: DataConnection): void {
    if (!this.peer || this.viewers.has(connection.connectionId)) return
    this.viewers.set(connection.connectionId, connection)
    void connection.send(this.playing())
    this.announceViewers()
    this.call(connection.connectionId)
    if (this.sound) this.peer.call(connection.peer, this.sound.stream, { sdpTransform: hifi })
  }

  private announceViewers(): void {
    this.set({ viewers: this.viewers.size })
    this.broadcast({ t: 'stats', viewers: this.viewers.size })
  }

  private broadcast(message: HostMessage): void {
    for (const connection of this.viewers.values()) {
      if (connection.open) void connection.send(message)
    }
  }
}
