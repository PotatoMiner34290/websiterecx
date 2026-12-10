export interface Settings {
  disableGpu: boolean
  fps: 30 | 60
  viewerControl: boolean
}

export interface AppInfo {
  settings: Settings
  platform: string
  startUrl: string
  appVersion: string
  electron: string
  chrome: string
}

export interface Address {
  ip: string
  iface: string
  url: string
}

export interface WindowState {
  fullScreen: boolean
  alwaysOnTop: boolean
}

export type Shortcut = 'share' | 'focus-url' | 'escape' | 'reload-page'
export type Playback = 'play' | 'pause'
export type Result<T> = ({ ok: true } & T) | { ok: false; error: string }

/** What each frame of the loaded page reports about its video. */
export interface GuestState {
  hasVideo: boolean
  paused: boolean
  /** The frame is playing DRM-protected media, which must not be shared. */
  protected: boolean
}

/** Messages between the host and viewers, over the room's data channel. */
export type HostMessage =
  | { t: 'stats'; viewers: number }
  | { t: 'state'; paused: boolean; protected: boolean; viewerControl: boolean }
export type ViewerMessage = { t: 'hello' } | { t: 'control'; action: Playback }

export interface Api {
  info(): Promise<AppInfo>
  saveSettings(patch: Partial<Settings>): Promise<Settings>
  relaunch(): Promise<void>
  openExternal(url: string): Promise<void>
  copy(text: string): Promise<void>
  toggleFullScreen(): Promise<void>
  setAlwaysOnTop(value: boolean): Promise<void>
  controlPlayback(action: Playback): Promise<void>
  startServer(code: string): Promise<Result<{ addresses: Address[]; local: string }>>
  startTunnel(): Promise<Result<{ url: string }>>
  stopSharing(): Promise<void>
  onWindowState(callback: (state: WindowState) => void): () => void
  onShortcut(callback: (shortcut: Shortcut) => void): () => void
}
