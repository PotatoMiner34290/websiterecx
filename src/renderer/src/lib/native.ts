import { Channel, invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { openUrl } from '@tauri-apps/plugin-opener'
import type { Address, PageCommand, PageSnapshot } from '../../../shared/types'

export const isMac = navigator.platform.startsWith('Mac')
/** The site sits in the app's window, except on Linux where it gets its own (see `page.rs`). */
export const isDocked = !navigator.platform.startsWith('Linux')

export const native = {
  startUrl: () => invoke<string | null>('start_url'),
  openExternal: (url: string) => openUrl(url),
  window: getCurrentWindow(),

  page: {
    open: (url: string) => invoke<void>('page_open', { url }),
    close: () => invoke<void>('page_close'),
    go: (action: 'back' | 'forward' | 'reload' | 'focus') => invoke<void>('page_go', { action }),
    /** How much room to leave around the page for the app's own UI. */
    layout: (top: number, right: number) => invoke<void>('page_layout', { top, right }),
    sync: (commands: PageCommand[]) => invoke<PageSnapshot | null>('page_sync', { commands }),
    onLoading: (callback: (loading: boolean) => void) =>
      listen<boolean>('page-loading', ({ payload }) => callback(payload))
  },

  sound: {
    /** Delivers packets of 32-bit floats: the sample rate, then interleaved stereo sound. */
    start: (onPacket: (packet: ArrayBuffer) => void) => invoke<void>('sound_start', { channel: new Channel(onPacket) }),
    stop: () => invoke<void>('sound_stop')
  },

  live: {
    start: (code: string) => invoke<Address[]>('live_start', { code }),
    tunnel: () => invoke<string>('live_tunnel'),
    stop: () => invoke<void>('live_stop')
  }
}
