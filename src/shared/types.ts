export interface Settings {
  fps: 30 | 60
  viewerControl: boolean
}

export interface Address {
  ip: string
  iface: string
  url: string
}

export type Playback = 'play' | 'pause'
export type Shortcut = 'share' | 'focus-url' | 'escape' | 'reload-page' | 'full-screen'

/** Whether the page has a video friends can be shown, and if not, why. */
export type Picture = 'ok' | 'none' | 'protected' | 'blocked'

/** What the app asks of the script inside the page (`src/page`). */
export type PageCommand =
  | { t: 'playback'; action: Playback }
  | { t: 'offer'; frame: string; viewer: string; fps: number }
  | { t: 'answer'; frame: string; viewer: string; call: string; sdp: string }
  | { t: 'drop'; viewer: string }
  | { t: 'drop-all' }

export type PageEvent =
  | { t: 'offer'; viewer: string; call: string; frame: string; sdp: string }
  | { t: 'failed'; viewer: string; call: string }
  | { t: 'shortcut'; shortcut: Shortcut }

/** What the script inside the page answers. */
export interface PageSnapshot {
  url: string
  title: string
  fullScreen: boolean
  paused: boolean
  picture: Picture
  /** The frame with the video being shared. Changes when the page does. */
  source: string | null
  events: PageEvent[]
}

/** Messages between the host and viewers, over the room's data channel. */
export type HostMessage =
  | { t: 'stats'; viewers: number }
  | { t: 'state'; paused: boolean; picture: Picture; viewerControl: boolean }
  | { t: 'offer'; call: string; sdp: string }
export type ViewerMessage =
  | { t: 'hello' }
  | { t: 'control'; action: Playback }
  | { t: 'answer'; call: string; sdp: string }
