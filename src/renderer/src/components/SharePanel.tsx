import { Check, Copy, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Picture } from '../../../shared/types'
import type { RoomState } from '../lib/room'
import { Button } from './ui'

interface Props {
  room: RoomState
  pageOpen: boolean
  picture: Picture
  onStart: () => void
  onStop: () => void
  onTunnel: () => void
}

export function SharePanel({ room, pageOpen, picture, onStart, onStop, onTunnel }: Props) {
  return (
    <section aria-label="Watch together">
      {room.status === 'live' ? (
        <Live room={room} picture={picture} onStop={onStop} onTunnel={onTunnel} />
      ) : (
        <>
          <h2 className="text-[17px] font-semibold">Watch together</h2>
          <p className="mt-1 text-dim">
            {pageOpen
              ? 'Friends see and hear the video on this page, in their own browser. Nothing else is shared.'
              : 'Open something to watch first, then start a room here.'}
          </p>
          {pageOpen && <PictureNote picture={picture} />}
          <Button
            variant="primary"
            className="mt-4 w-full"
            disabled={!pageOpen || room.status === 'starting'}
            onClick={onStart}
          >
            {room.status === 'starting' ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Starting the room
              </>
            ) : (
              'Start a room'
            )}
          </Button>
          {room.error && (
            <p role="alert" className="mt-3 text-[13px] text-live-soft">
              {room.error}
            </p>
          )}
        </>
      )}
    </section>
  )
}

const NOTES: Record<Exclude<Picture, 'ok'>, string> = {
  none: 'No video here yet. Friends see it as soon as you open one.',
  protected: 'This video is copy-protected. It plays for you, but friends will see a message instead.',
  blocked: 'This site doesn’t let its video be shared. Friends will see a message instead.'
}

function PictureNote({ picture }: { picture: Picture }) {
  if (picture === 'ok') return null
  return <p className="mt-3 rounded-lg bg-raised p-3 text-[13px] text-ivory">{NOTES[picture]}</p>
}

function SoundNote() {
  return (
    <p className="mt-3 rounded-lg bg-raised p-3 text-[13px] text-ivory">
      Friends can’t hear this. If the video isn’t muted, allow WebsiteRecX in System Settings, under Privacy & Security,
      Screen & System Audio Recording.
    </p>
  )
}

function Live({ room, picture, onStop, onTunnel }: Pick<Props, 'room' | 'picture' | 'onStop' | 'onTunnel'>) {
  const [selected, setSelected] = useState(room.addresses[0]?.url ?? '')

  return (
    <>
      <h2 className="text-[17px] font-semibold tabular-nums">
        {room.viewers === 0 ? 'Waiting for friends' : room.viewers === 1 ? '1 friend watching' : `${room.viewers} friends watching`}
      </h2>
      <PictureNote picture={picture} />
      {room.silent && <SoundNote />}

      <div className="mt-4">
        <h3 className="font-medium">Anyone, anywhere</h3>
        {room.publicUrl ? (
          <CopyLink url={room.publicUrl} label="Internet link" />
        ) : (
          <Button variant="primary" className="mt-2 w-full" disabled={room.tunnel === 'starting'} onClick={onTunnel}>
            {room.tunnel === 'starting' ? (
              <>
                <Loader2 size={16} className="animate-spin" /> Creating the link
              </>
            ) : (
              'Create an internet link'
            )}
          </Button>
        )}
        {room.tunnelError && (
          <p role="alert" className="mt-2 text-[13px] text-live-soft">
            {room.tunnelError}
          </p>
        )}
      </div>

      <div className="mt-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-medium">On your Wi-Fi</h3>
          {room.addresses.length > 1 && (
            <select
              aria-label="Network address"
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
              className="h-7 min-w-0 rounded-md bg-raised px-1.5 text-[12px] text-dim"
            >
              {room.addresses.map((address) => (
                <option key={address.url} value={address.url}>
                  {address.ip} ({address.iface})
                </option>
              ))}
            </select>
          )}
        </div>
        <CopyLink url={selected} label="Wi-Fi link" />
      </div>

      <Button variant="danger" className="mt-5 w-full" onClick={onStop}>
        Stop the room
      </Button>
    </>
  )
}

function CopyLink({ url, label }: { url: string; label: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <div className="mt-2 flex items-center rounded-lg bg-room p-1 pl-3">
      <input
        readOnly
        aria-label={label}
        value={url}
        onFocus={(event) => event.target.select()}
        className="min-w-0 flex-1 bg-transparent text-[13px] text-dim outline-none"
      />
      <Button
        className="h-7 px-2.5 text-[13px]"
        onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  )
}
