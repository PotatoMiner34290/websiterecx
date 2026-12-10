import type { ViewerMessage } from './types'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 10
const MAX_SDP = 64_000

/** PeerJS defaults to relay servers that no longer resolve, which only slows joining down. */
export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }]
}
export const PEER_OPTIONS = { config: RTC_CONFIG }

/** Asks for film-quality stereo rather than the voice-call sound browsers default to. */
export function hifi(sdp: string): string {
  return sdp.replace(/useinbandfec=1/g, 'useinbandfec=1;stereo=1;maxaveragebitrate=160000')
}

const ICE_TIMEOUT_MS = 2000

/** Resolves once the connection knows its own addresses, so they all travel in one message. */
export function gathered(connection: RTCPeerConnection): Promise<void> {
  if (connection.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((resolve) => {
    setTimeout(resolve, ICE_TIMEOUT_MS)
    connection.addEventListener('icegatheringstatechange', () => {
      if (connection.iceGatheringState === 'complete') resolve()
    })
  })
}

/** The code is the only thing keeping strangers out of a room, so it must be unguessable. */
export function makeRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('')
}

export function peerIdFor(code: string): string {
  return `wcx-live-${code}`
}

export function parseViewerMessage(data: unknown): ViewerMessage | null {
  if (typeof data !== 'object' || data === null) return null
  const message = data as Record<string, unknown>
  if (message.t === 'hello') return { t: 'hello' }
  if (message.t === 'control' && (message.action === 'play' || message.action === 'pause')) {
    return { t: 'control', action: message.action }
  }
  if (message.t === 'answer' && typeof message.call === 'string' && typeof message.sdp === 'string') {
    return message.sdp.length <= MAX_SDP ? { t: 'answer', call: message.call, sdp: message.sdp } : null
  }
  return null
}
