import { useEffect, useRef } from 'react'
import type { AppInfo, Settings } from '../../../shared/types'
import { Button, Switch } from './ui'

interface Props {
  info: AppInfo
  settings: Settings
  onChange: (patch: Partial<Settings>) => void
  onClose: () => void
}

export function SettingsDialog({ info, settings, onChange, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const needsRestart = settings.disableGpu !== info.settings.disableGpu

  useEffect(() => dialog.current?.showModal(), [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="settings-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialog.current) dialog.current.close()
      }}
      className="no-drag m-auto w-[460px] max-w-[calc(100vw-32px)] rounded-2xl bg-panel p-0 text-ivory shadow-[0_24px_60px_-12px_rgb(0_0_0/0.7)] backdrop:bg-black/60"
    >
      <div className="p-6">
        <h2 id="settings-title" className="text-[17px] font-semibold">
          Settings
        </h2>
        <div className="mt-3 divide-y divide-line">
          <Switch
            label="Friends can play and pause"
            hint="Anyone in the room can pause the video for everyone."
            checked={settings.viewerControl}
            onChange={(viewerControl) => onChange({ viewerControl })}
          />
          <Switch
            label="Stream at 60 fps"
            hint="Smoother for sports and games. Uses more upload. Applies to the next room."
            checked={settings.fps === 60}
            onChange={(smooth) => onChange({ fps: smooth ? 60 : 30 })}
          />
          <Switch
            label="Turn off hardware acceleration"
            hint="Try this if video is black or flickers. Needs a restart."
            checked={settings.disableGpu}
            onChange={(disableGpu) => onChange({ disableGpu })}
          />
        </div>
        <p className="mt-4 text-[12px] text-faint">
          WebsiteRecX {info.appVersion}, Electron {info.electron}, Chrome {info.chrome}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          {needsRestart && <Button onClick={() => void window.webrecx.relaunch()}>Restart now</Button>}
          <Button variant="primary" onClick={() => dialog.current?.close()}>
            Done
          </Button>
        </div>
      </div>
    </dialog>
  )
}
