import type { Picture } from '../shared/types'

/** What each frame says about its video. */
export interface FrameReport {
  id: string
  hasVideo: boolean
  paused: boolean
  /** Playing copy-protected media, which must not be shared. */
  protected: boolean
  /** The site does not let scripts read its video. */
  blocked: boolean
  area: number
}

/** One protected frame stops everything: it is better to share too little. */
export function pictureOf(frames: FrameReport[]): Picture {
  const videos = frames.filter((frame) => frame.hasVideo)
  if (frames.some((frame) => frame.protected)) return 'protected'
  if (videos.some((frame) => !frame.blocked)) return 'ok'
  return videos.length ? 'blocked' : 'none'
}

/** Picks the frame whose video to share, staying with the current one unless another starts. */
export function chooseSource(frames: FrameReport[], current: string | null): string | null {
  if (pictureOf(frames) !== 'ok') return null
  const usable = frames.filter((frame) => frame.hasVideo && !frame.blocked)
  const playing = usable.filter((frame) => !frame.paused)
  const pool = playing.length ? playing : usable
  if (pool.some((frame) => frame.id === current)) return current
  return pool.sort((a, b) => b.area - a.area)[0]?.id ?? null
}
