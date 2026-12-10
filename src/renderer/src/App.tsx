import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { AppInfo, Settings, WindowState } from '../../shared/types'
import { Home } from './components/Home'
import { SettingsDialog } from './components/SettingsDialog'
import { SharePanel } from './components/SharePanel'
import { TitleBar } from './components/TitleBar'
import { usePage } from './lib/page'
import { Room } from './lib/room'

const room = new Room()

export function App({ info }: { info: AppInfo }) {
  const [settings, setSettings] = useState(info.settings)
  const [win, setWin] = useState<WindowState>({ fullScreen: false, alwaysOnTop: false })
  const [shareOpen, setShareOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [theater, setTheater] = useState(false)
  const [toast, setToast] = useState('')
  const address = useRef<HTMLInputElement>(null)

  const roomState = useSyncExternalStore(room.subscribe, room.getState)
  const page = usePage(setToast)
  const { open: pageOpen, protected: isProtected, paused, htmlFullScreen } = page.state
  const immersive = pageOpen && (theater || htmlFullScreen)

  const save = (patch: Partial<Settings>) => void window.webrecx.saveSettings(patch).then(setSettings)
  const togglePin = () => void window.webrecx.setAlwaysOnTop(!win.alwaysOnTop)
  const toggleTheater = () => setTheater((on) => !on)

  /** Closes the topmost thing only. */
  const dismiss = useCallback(() => {
    if (shareOpen) setShareOpen(false)
    else setTheater(false)
  }, [shareOpen])

  useEffect(() => window.webrecx.onWindowState(setWin), [])

  useEffect(() => {
    if (info.startUrl) page.open(info.startUrl)
  }, [])

  useEffect(() => {
    room.update({ paused, protected: isProtected, viewerControl: settings.viewerControl })
  }, [paused, isProtected, settings.viewerControl])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 5000)
    return () => clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!theater) return
    setToast('Press Esc to leave theater mode')
    page.focus()
  }, [theater])

  useEffect(() =>
    window.webrecx.onShortcut((shortcut) => {
      if (shortcut === 'share') {
        setTheater(false)
        setShareOpen((open) => !open)
      } else if (shortcut === 'focus-url') {
        setTheater(false)
        requestAnimationFrame(() => address.current?.focus())
      } else if (shortcut === 'reload-page') {
        if (pageOpen) page.reload()
      } else {
        dismiss()
      }
    })
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || settingsOpen) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'escape') dismiss()
      else if (key === 't' && pageOpen) toggleTheater()
      else if (key === 'p') togglePin()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="flex h-full flex-col">
      {!immersive && (
        <TitleBar
          mac={info.platform === 'darwin'}
          fullScreen={win.fullScreen}
          page={page.state}
          room={roomState}
          pinned={win.alwaysOnTop}
          shareOpen={shareOpen}
          addressRef={address}
          onOpen={page.open}
          onHome={() => {
            void room.stop()
            page.close()
          }}
          onBack={page.back}
          onForward={page.forward}
          onReload={page.reload}
          onExternal={() => void window.webrecx.openExternal(page.state.url)}
          onShare={() => setShareOpen((open) => !open)}
          onTheater={toggleTheater}
          onPin={togglePin}
          onSettings={() => setSettingsOpen(true)}
        />
      )}

      <div className="relative min-h-0 flex-1">
        {/* Kept mounted behind the home screen: removing it would reload the page. */}
        <div ref={page.host} className={`absolute inset-0 bg-black ${pageOpen ? '' : 'invisible'}`} />
        {!pageOpen && <Home onOpen={page.open} />}

        {shareOpen && !immersive && (
          <SharePanel
            room={roomState}
            pageOpen={pageOpen}
            isProtected={isProtected}
            onStart={() => void room.start(settings.fps)}
            onStop={() => void room.stop()}
            onTunnel={() => void room.openTunnel()}
          />
        )}

        <div
          role="status"
          className={`pointer-events-none absolute bottom-6 left-1/2 z-40 max-w-[80%] -translate-x-1/2 rounded-lg bg-ivory px-4 py-2.5 font-medium text-room transition-opacity duration-200 ${toast ? 'opacity-100' : 'opacity-0'}`}
        >
          {toast}
        </div>
      </div>

      {settingsOpen && (
        <SettingsDialog info={info} settings={settings} onChange={save} onClose={() => setSettingsOpen(false)} />
      )}
    </div>
  )
}
