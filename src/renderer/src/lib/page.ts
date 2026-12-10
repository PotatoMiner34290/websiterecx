import type { WebviewTag } from 'electron'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { GuestState } from '../../../shared/types'
import { toUrl } from '../../../shared/url'

export interface PageState {
  open: boolean
  url: string
  title: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
  htmlFullScreen: boolean
  /** Any frame of the page is playing DRM-protected media. */
  protected: boolean
  paused: boolean
}

const INITIAL: PageState = {
  open: false,
  url: '',
  title: '',
  loading: false,
  canGoBack: false,
  canGoForward: false,
  htmlFullScreen: false,
  protected: false,
  paused: false
}

/** Owns the <webview> that shows the site. */
export function usePage(onError: (message: string) => void) {
  const [state, setState] = useState(INITIAL)
  const view = useRef<WebviewTag | null>(null)
  const ready = useRef(false)
  const pending = useRef<string | null>(null)

  const load = useCallback((url: string) => {
    // Failures also arrive through did-fail-load, which carries a better message.
    if (ready.current) view.current?.loadURL(url).catch(() => {})
    else pending.current = url
  }, [])

  const host = useCallback(
    (container: HTMLDivElement | null) => {
      if (!container) return
      const element = document.createElement('webview') as unknown as WebviewTag
      element.setAttribute('partition', 'persist:web')
      element.setAttribute('allowpopups', 'true')
      element.setAttribute('src', 'about:blank')

      const patch = (next: Partial<PageState>) => setState((prev) => ({ ...prev, ...next }))
      const syncHistory = () => patch({ canGoBack: element.canGoBack(), canGoForward: element.canGoForward() })
      let frames = new Map<string, GuestState>()

      element.addEventListener('dom-ready', () => {
        ready.current = true
        if (pending.current) load(pending.current)
        pending.current = null
      })
      element.addEventListener('did-start-navigation', (event) => {
        if (!event.isMainFrame || event.isInPlace) return
        frames = new Map()
        patch({ protected: false, paused: false })
      })
      element.addEventListener('did-navigate', (event) => {
        if (event.url !== 'about:blank') patch({ url: event.url })
        syncHistory()
      })
      element.addEventListener('did-navigate-in-page', (event) => {
        if (!event.isMainFrame) return
        patch({ url: event.url })
        syncHistory()
      })
      element.addEventListener('did-start-loading', () => patch({ loading: true }))
      element.addEventListener('did-stop-loading', () => patch({ loading: false }))
      element.addEventListener('page-title-updated', (event) => patch({ title: event.title }))
      element.addEventListener('enter-html-full-screen', () => patch({ htmlFullScreen: true }))
      element.addEventListener('leave-html-full-screen', () => patch({ htmlFullScreen: false }))
      element.addEventListener('render-process-gone', () => onError('The page crashed. Reload to continue.'))
      element.addEventListener('did-fail-load', (event) => {
        const aborted = event.errorCode === -3
        if (event.isMainFrame && !aborted) onError(`Could not open that page (${event.errorDescription}).`)
      })
      element.addEventListener('ipc-message', (event) => {
        if (event.channel !== 'guest:state') return
        frames.set(String(event.frameId), event.args[0] as GuestState)
        const all = [...frames.values()]
        const withVideo = all.filter((frame) => frame.hasVideo)
        patch({
          protected: all.some((frame) => frame.protected),
          paused: withVideo.length > 0 && withVideo.every((frame) => frame.paused)
        })
      })

      container.append(element)
      view.current = element
      return () => {
        element.remove()
        view.current = null
        ready.current = false
      }
    },
    [load, onError]
  )

  useEffect(() => {
    document.title = state.open && state.title ? `${state.title} · WebsiteRecX` : 'WebsiteRecX'
  }, [state.open, state.title])

  const open = useCallback(
    (input: string) => {
      const url = toUrl(input)
      if (!url) return
      setState((prev) => ({ ...prev, open: true, url }))
      load(url)
    },
    [load]
  )

  const close = useCallback(() => {
    setState(INITIAL)
    load('about:blank')
  }, [load])

  return {
    state,
    host,
    open,
    close,
    back: () => view.current?.goBack(),
    forward: () => view.current?.goForward(),
    reload: () => view.current?.reload(),
    focus: () => view.current?.focus()
  }
}
