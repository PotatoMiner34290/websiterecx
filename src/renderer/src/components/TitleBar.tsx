import { ArrowLeft, ArrowRight, ExternalLink, House, Loader2, Maximize, Pin, RotateCw, Settings2, Users } from 'lucide-react'
import { type RefObject, useEffect, useState } from 'react'
import type { PageState } from '../lib/page'
import type { RoomState } from '../lib/room'
import { IconButton } from './ui'

interface Props {
  mac: boolean
  fullScreen: boolean
  page: PageState
  room: RoomState
  pinned: boolean
  shareOpen: boolean
  addressRef: RefObject<HTMLInputElement | null>
  onOpen: (input: string) => void
  onHome: () => void
  onBack: () => void
  onForward: () => void
  onReload: () => void
  onExternal: () => void
  onShare: () => void
  onTheater: () => void
  onPin: () => void
  onSettings: () => void
}

export function TitleBar(props: Props) {
  const { page, room } = props
  const live = room.status === 'live'

  return (
    <header
      data-mac={(props.mac && !props.fullScreen) || undefined}
      className="titlebar drag relative z-30 flex h-[46px] shrink-0 items-center gap-1 border-b border-line bg-room"
    >
      <IconButton label="Home" onClick={props.onHome} disabled={!page.open}>
        <House size={17} />
      </IconButton>
      <IconButton label="Back" onClick={props.onBack} disabled={!page.open || !page.canGoBack}>
        <ArrowLeft size={17} />
      </IconButton>
      <IconButton label="Forward" onClick={props.onForward} disabled={!page.open || !page.canGoForward}>
        <ArrowRight size={17} />
      </IconButton>
      <IconButton label="Reload" onClick={props.onReload} disabled={!page.open}>
        {page.loading && page.open ? <Loader2 size={16} className="animate-spin" /> : <RotateCw size={16} />}
      </IconButton>

      <div className="flex min-w-0 flex-1 justify-center px-2">
        {page.open && <AddressBar url={page.url} inputRef={props.addressRef} onOpen={props.onOpen} />}
      </div>

      <IconButton label="Open in your browser" onClick={props.onExternal} disabled={!page.open}>
        <ExternalLink size={16} />
      </IconButton>
      <IconButton label="Theater mode" shortcut="T" onClick={props.onTheater} disabled={!page.open}>
        <Maximize size={16} />
      </IconButton>
      <IconButton label="Keep on top" shortcut="P" active={props.pinned} onClick={props.onPin}>
        <Pin size={16} />
      </IconButton>
      <IconButton label="Settings" onClick={props.onSettings}>
        <Settings2 size={17} />
      </IconButton>

      <button
        type="button"
        data-share-toggle
        aria-expanded={props.shareOpen}
        title="Watch together (F9)"
        onClick={props.onShare}
        className={`no-drag mx-1.5 flex h-8 shrink-0 items-center gap-2 rounded-lg px-3 text-[13px] font-semibold tabular-nums transition-colors duration-150 ${
          live ? 'bg-live text-white hover:bg-[#c62a22]' : 'bg-ticket text-ticket-ink hover:bg-white'
        }`}
      >
        <Users size={15} strokeWidth={2.25} />
        {live ? `Live · ${room.viewers} watching` : 'Watch together'}
      </button>
    </header>
  )
}

function AddressBar({
  url,
  inputRef,
  onOpen
}: {
  url: string
  inputRef: RefObject<HTMLInputElement | null>
  onOpen: (input: string) => void
}) {
  const [draft, setDraft] = useState(url)
  const [editing, setEditing] = useState(false)

  // Follow the page, but never overwrite what someone is in the middle of typing.
  useEffect(() => {
    if (!editing) setDraft(url)
  }, [url, editing])

  return (
    <form
      className="no-drag w-full max-w-[640px]"
      onSubmit={(event) => {
        event.preventDefault()
        onOpen(draft)
        inputRef.current?.blur()
      }}
    >
      <input
        ref={inputRef}
        aria-label="Address"
        value={draft}
        spellCheck={false}
        placeholder="Search or enter an address"
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => {
          setEditing(true)
          event.target.select()
        }}
        onBlur={() => setEditing(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            event.currentTarget.blur()
          }
        }}
        className="h-8 w-full rounded-lg bg-panel px-3 text-[13px] text-dim outline-none transition-colors focus:bg-raised focus:text-ivory"
      />
    </form>
  )
}
