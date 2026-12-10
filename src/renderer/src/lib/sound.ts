import { isMac, native } from './native'

/** Enough to ride out uneven delivery without drifting noticeably from the picture. */
const CUSHION_S = 0.06
const MAX_BEHIND_S = 0.25

/**
 * The page's sound on a Mac, as something that can be sent to viewers. Elsewhere the page
 * sends it along with the picture.
 */
export class PageSound {
  /** Whether friends are meant to hear the page right now. */
  allowed = false
  /** When sound was last heard. Stays at zero when macOS was not allowed to share it. */
  heardAt = 0

  private context = new AudioContext()
  private output = this.context.createMediaStreamDestination()
  private playAt = 0

  /** Null where the page takes care of its own sound. */
  static start(): PageSound | null {
    return isMac ? new PageSound() : null
  }

  private constructor() {
    void this.context.resume()
    void native.sound.start((packet) => this.play(new Float32Array(packet)))
  }

  get stream(): MediaStream {
    return this.output.stream
  }

  stop(): void {
    void native.sound.stop()
    void this.context.close()
  }

  private play(packet: Float32Array): void {
    const [rate = 0] = packet
    const frames = (packet.length - 1) >> 1
    if (!this.allowed || frames === 0 || this.context.state !== 'running') return

    const buffer = this.context.createBuffer(2, frames, rate)
    const left = buffer.getChannelData(0)
    const right = buffer.getChannelData(1)
    let silent = true
    for (let i = 0; i < frames; i++) {
      left[i] = packet[1 + i * 2] ?? 0
      right[i] = packet[2 + i * 2] ?? 0
      if (left[i] || right[i]) silent = false
    }
    if (!silent) this.heardAt = Date.now()

    const now = this.context.currentTime
    if (this.playAt < now || this.playAt > now + MAX_BEHIND_S) this.playAt = now + CUSHION_S
    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.connect(this.output)
    source.start(this.playAt)
    this.playAt += buffer.duration
  }
}
