import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Settings, Shortcut } from '../../shared/types'
import { Home } from './components/Home'
import { SettingsPanel } from './components/SettingsPanel'
import { SharePanel } from './components/SharePanel'
import { TitleBar } from './components/TitleBar'
import { isDocked, native } from './lib/native'
import { usePage } from './lib/page'
import { Room } from './lib/room'
import { loadSettings, saveSettings } from './lib/settings'

const TITLE_BAR = 46
const PANEL = 360
/** Theater mode starts after its hint has been read: the page would cover it. */
const THEATER_HINT_MS = 1800

const room = new Room()

export function App({ startUrl }: { startUrl: string | null }) {
  const [settings, setSettings] = useState(loadSettings)
  const [fullScreen, setFullScreen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const [panel, setPanel] = useState<'share' | 'settings' | null>(null)
  const [theater, setTheater] = useState<'off' | 'starting' | 'on'>('off')
  const [notice, setNotice] = useState('')
  const address = useRef<HTMLInputElement>(null)

  const roomState = useSyncExternalStore(room.subscribe, room.getState)
  const page = usePage(room, runShortcut, setNotice)
  const { open: pageOpen, picture } = page.state
  const immersive = pageOpen && (theater === 'on' || page.state.fullScreen)

  const toggleShare = () => setPanel((open) => (open === 'share' ? null : 'share'))
  const toggleFullScreen = () => void native.window.setFullscreen(!fullScreen)
  const toggleTheater = () => setTheater((now) => (now === 'off' ? 'starting' : 'off'))
  const togglePin = () => void native.window.setAlwaysOnTop(!pinned).then(() => setPinned(!pinned))

  const save = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    saveSettings(next)
  }

  /** Closes the topmost thing only. */
  const dismiss = useCallback(() => {
    if (theater !== 'off') setTheater('off')
    else setPanel(null)
  }, [theater])

  function runShortcut(shortcut: Shortcut) {
    if (shortcut === 'share') {
      setTheater('off')
      toggleShare()
    } else if (shortcut === 'focus-url') {
      setTheater('off')
      void native.window.setFocus()
      requestAnimationFrame(() => address.current?.focus())
    } else if (shortcut === 'reload-page') {
      if (pageOpen) void page.go('reload')
    } else if (shortcut === 'full-screen') toggleFullScreen()
    else dismiss()
  }

  useEffect(() => {
    if (startUrl) page.open(startUrl)
  }, [])

  useEffect(() => room.configure(settings), [settings])

  useEffect(() => {
    void native.page.layout(immersive ? 0 : TITLE_BAR, panel && !immersive ? PANEL : 0)
  }, [immersive, panel])

  useEffect(() => {
    const read = () => void native.window.isFullscreen().then(setFullScreen)
    const unlisten = native.window.onResized(read)
    return () => void unlisten.then((stop) => stop())
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (theater !== 'starting') return
    const timer = setTimeout(() => {
      setTheater('on')
      void page.go('focus')
    }, THEATER_HINT_MS)
    return () => clearTimeout(timer)
  }, [theater])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      const mod = event.metaKey || event.ctrlKey
      const typing = event.target instanceof HTMLInputElement && event.target.type !== 'checkbox'
      if (key === 'f9') runShortcut('share')
      else if (key === 'f11' || (mod && event.shiftKey && key === 'f')) runShortcut('full-screen')
      else if (mod && key === 'l') runShortcut('focus-url')
      else if (key === 'f5' || (mod && key === 'r')) runShortcut('reload-page')
      else if (key === 'escape') runShortcut('escape')
      else if (typing || mod || event.altKey) return
      else if (key === 't' && pageOpen && isDocked) toggleTheater()
      else if (key === 'p') togglePin()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="flex h-full flex-col">
      <TitleBar
        fullScreen={fullScreen}
        page={page.state}
        room={roomState}
        pinned={pinned}
        panel={panel}
        notice={theater === 'starting' ? 'Press Esc to leave theater mode' : notice}
        addressRef={address}
        onOpen={page.open}
        onHome={() => {
          void room.stop()
          setTheater('off')
          page.close()
        }}
        onGo={page.go}
        onExternal={() => void native.openExternal(page.state.url)}
        onShare={toggleShare}
        onTheater={toggleTheater}
        onPin={togglePin}
        onSettings={() => setPanel((open) => (open === 'settings' ? null : 'settings'))}
      />

      {/* The page itself is drawn by the system, on top of everything in this row but the panel. */}
      <div className="flex min-h-0 flex-1">
        <div className={`relative min-w-0 flex-1 ${pageOpen && isDocked ? 'bg-black' : ''}`}>
          {!pageOpen && <Home onOpen={page.open} />}
          {pageOpen && !isDocked && (
            <p className="grid h-full place-items-center p-8 text-center text-dim">
              {page.state.title || 'The page'} is open in its own window.
            </p>
          )}
        </div>

        {panel && (
          <aside style={{ width: PANEL }} className="shrink-0 overflow-y-auto border-l border-line bg-panel p-5">
            {panel === 'share' ? (
              <SharePanel
                room={roomState}
                pageOpen={pageOpen}
                picture={picture}
                onStart={() => void room.start()}
                onStop={() => void room.stop()}
                onTunnel={() => void room.openTunnel()}
              />
            ) : (
              <SettingsPanel settings={settings} onChange={save} />
            )}
          </aside>
        )}
      </div>
    </div>
  )
}
