import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { Settings } from '../shared/types'

const DEFAULTS: Settings = { disableGpu: false, fps: 30, viewerControl: true }

const file = () => path.join(app.getPath('userData'), 'settings.json')

function pick(raw: Record<string, unknown>): Partial<Settings> {
  const out: Partial<Settings> = {}
  if (typeof raw.disableGpu === 'boolean') out.disableGpu = raw.disableGpu
  if (raw.fps === 30 || raw.fps === 60) out.fps = raw.fps
  if (typeof raw.viewerControl === 'boolean') out.viewerControl = raw.viewerControl
  return out
}

function load(): Settings {
  try {
    return { ...DEFAULTS, ...pick(JSON.parse(fs.readFileSync(file(), 'utf8'))) }
  } catch {
    return { ...DEFAULTS }
  }
}

let current: Settings | null = null

export function getSettings(): Settings {
  current ??= load()
  return current
}

export function saveSettings(patch: Record<string, unknown>): Settings {
  current = { ...getSettings(), ...pick(patch) }
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true })
    fs.writeFileSync(file(), JSON.stringify(current, null, 2))
  } catch (error) {
    console.error('[settings] save failed:', error)
  }
  return current
}
