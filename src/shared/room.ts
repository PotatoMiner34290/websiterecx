import type { ViewerMessage } from './types'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 10

/** PeerJS defaults to relay servers that no longer resolve, which only slows joining down. */
export const PEER_OPTIONS = {
  config: { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] }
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
  return null
}
