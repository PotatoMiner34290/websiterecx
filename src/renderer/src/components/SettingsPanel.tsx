import type { Settings } from '../../../shared/types'
import { Switch } from './ui'

interface Props {
  settings: Settings
  onChange: (patch: Partial<Settings>) => void
}

export function SettingsPanel({ settings, onChange }: Props) {
  return (
    <section aria-label="Settings">
      <h2 className="text-[17px] font-semibold">Settings</h2>
      <div className="mt-3 divide-y divide-line">
        <Switch
          label="Friends can play and pause"
          hint="Anyone in the room can pause the video for everyone."
          checked={settings.viewerControl}
          onChange={(viewerControl) => onChange({ viewerControl })}
        />
        <Switch
          label="Stream at 60 fps"
          hint="Smoother for sports and games. Uses more upload. Applies to friends who join next."
          checked={settings.fps === 60}
          onChange={(smooth) => onChange({ fps: smooth ? 60 : 30 })}
        />
      </div>
    </section>
  )
}
