import type { Settings } from '../../../shared/types'

const KEY = 'settings'
const DEFAULTS: Settings = { fps: 30, viewerControl: true }

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
    return { fps: saved.fps === 60 ? 60 : 30, viewerControl: saved.viewerControl ?? DEFAULTS.viewerControl }
  } catch {
    return DEFAULTS
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(settings))
}
