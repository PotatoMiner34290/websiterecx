import { type DataConnection, Peer } from 'peerjs'
import { PEER_OPTIONS, peerIdFor } from '../shared/room'
import type { HostMessage, Playback, ViewerMessage } from '../shared/types'

const RETRY_MS = 2500
const MAX_RETRIES = 5

export type ViewerState =
  | { phase: 'connecting' | 'waiting' }
  | { phase: 'watching'; stream: MediaStream }
  | { phase: 'ended' | 'not-found' | 'failed' }

interface Handlers {
  onState: (state: ViewerState) => void
  onMessage: (message: HostMessage) => void
}

/** Joins a room, retrying for a while in case the host is still getting ready. */
export class ViewerSession {
  private peer: Peer | null = null
  private connection: DataConnection | null = null
  private retries = 0
  private retryTimer = 0
  private disposed = false

  constructor(
    private readonly code: string,
    private readonly handlers: Handlers
  ) {
    this.connect()
  }

  control(action: Playback): void {
    const message: ViewerMessage = { t: 'control', action }
    if (this.connection?.open) void this.connection.send(message)
  }

  dispose(): void {
    this.disposed = true
    clearTimeout(this.retryTimer)
    this.peer?.destroy()
  }

  private emit(state: ViewerState): void {
    if (!this.disposed) this.handlers.onState(state)
  }

  private connect(): void {
    this.emit({ phase: 'connecting' })
    const peer = new Peer(PEER_OPTIONS)
    this.peer = peer

    peer.on('open', () => {
      const connection = peer.connect(peerIdFor(this.code), { reliable: true })
      this.connection = connection
      connection.on('open', () => {
        this.retries = 0
        this.emit({ phase: 'waiting' })
        const hello: ViewerMessage = { t: 'hello' }
        void connection.send(hello)
      })
      connection.on('data', (data) => this.handlers.onMessage(data as HostMessage))
      connection.on('close', () => this.emit({ phase: 'ended' }))
      connection.on('iceStateChanged', (ice) => {
        if (ice === 'failed') this.emit({ phase: 'failed' })
      })
    })

    peer.on('call', (call) => {
      if (call.peer !== peerIdFor(this.code)) {
        call.close()
        return
      }
      call.answer()
      call.on('stream', (stream) => this.emit({ phase: 'watching', stream }))
      call.on('close', () => this.emit({ phase: 'ended' }))
    })

    peer.on('error', (error) => {
      // Once connected, the matchmaking server is no longer needed.
      if (this.connection?.open) return
      const missing = error.type === 'peer-unavailable'
      if (!missing && error.type !== 'network' && error.type !== 'server-error') {
        this.emit({ phase: 'failed' })
        return
      }
      peer.destroy()
      if (this.retries >= MAX_RETRIES) {
        this.emit({ phase: missing ? 'not-found' : 'failed' })
        return
      }
      this.retries += 1
      this.retryTimer = window.setTimeout(() => {
        if (!this.disposed) this.connect()
      }, RETRY_MS)
    })
  }
}
