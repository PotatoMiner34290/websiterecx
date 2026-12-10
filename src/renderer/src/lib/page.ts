import { useCallback, useEffect, useRef, useState } from 'react'
import type { PageEvent, PageSnapshot, Picture, Shortcut } from '../../../shared/types'
import { toUrl } from '../../../shared/url'
import { native } from './native'
import type { Room } from './room'

const SYNC_MS = 250

export interface PageState {
  open: boolean
  url: string
  title: string
  loading: boolean
  fullScreen: boolean
  picture: Picture
  paused: boolean
}

const CLOSED: PageState = {
  open: false,
  url: '',
  title: '',
  loading: false,
  fullScreen: false,
  picture: 'none',
  paused: false
}

/** Owns the page that shows the site, and carries messages between it and the room. */
export function usePage(room: Room, onShortcut: (shortcut: Shortcut) => void, onError: (message: string) => void) {
  const [state, setState] = useState(CLOSED)
  const shortcut = useRef(onShortcut)
  shortcut.current = onShortcut

  const isOpen = state.open
  useEffect(() => {
    if (!isOpen) return
    let stopped = false

    const apply = (snapshot: PageSnapshot | null) => {
      room.follow(snapshot)
      for (const event of snapshot?.events ?? []) handle(event)
      if (!snapshot) return
      const { url, title, fullScreen, picture, paused } = snapshot
      const address = url.startsWith('http') ? { url } : {}
      setState((prev) => (prev.open ? { ...prev, ...address, title, fullScreen, picture, paused } : prev))
    }
    const handle = (event: PageEvent) => {
      if (event.t === 'shortcut') shortcut.current(event.shortcut)
      else room.onPage(event)
    }

    void (async () => {
      while (!stopped) {
        const snapshot = await native.page.sync(room.takeCommands()).catch(() => null)
        if (!stopped) apply(snapshot)
        await new Promise((resolve) => setTimeout(resolve, SYNC_MS))
      }
    })()
    return () => {
      stopped = true
      room.follow(null)
    }
  }, [isOpen, room])

  useEffect(() => {
    const unlisten = native.page.onLoading((loading) => setState((prev) => ({ ...prev, loading })))
    return () => void unlisten.then((stop) => stop())
  }, [])

  useEffect(() => {
    void native.window.setTitle(state.open && state.title ? `${state.title} · WebsiteRecX` : 'WebsiteRecX')
  }, [state.open, state.title])

  const open = useCallback(
    (input: string) => {
      const url = toUrl(input)
      if (!url) return
      setState((prev) => ({ ...prev, open: true, url, loading: true }))
      native.page.open(url).catch((error) => {
        setState(CLOSED)
        onError(`Could not open that page. ${error}`)
      })
    },
    [onError]
  )

  const close = useCallback(() => {
    setState(CLOSED)
    void native.page.close()
  }, [])

  return { state, open, close, go: native.page.go }
}
