import { useEffect, useState } from 'react'

type NavigationRequest = Event & {
  destination: { url: string; sameDocument: boolean }
  downloadRequest: string | null
  signal: AbortSignal
}

export default function NavigationLoader() {
  const [phase, setPhase] = useState<'idle' | 'line' | 'label'>('idle')
  useEffect(() => {
    const navigation = (window as Window & { navigation?: EventTarget }).navigation
    let labelTimer = 0
    let expiry = 0
    let pending: AbortSignal | undefined
    function clear() {
      clearTimeout(labelTimer)
      clearTimeout(expiry)
      pending?.removeEventListener('abort', clear)
      pending = undefined
      setPhase('idle')
    }
    function start(signal?: AbortSignal) {
      clear()
      if (signal?.aborted) return
      pending = signal
      signal?.addEventListener('abort', clear, { once: true })
      setPhase('line')
      labelTimer = window.setTimeout(() => setPhase('label'), 500)
      // A server can turn a normal link into a download without replacing the page.
      expiry = window.setTimeout(clear, 15000)
    }
    function navigate(event: Event) {
      const { destination, downloadRequest, signal } = event as NavigationRequest
      if (event.defaultPrevented || destination.sameDocument || downloadRequest != null) return
      if (new URL(destination.url).origin === location.origin) start(signal)
    }
    function click(event: MouseEvent) {
      if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]')
      if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return
      if (link.origin !== location.origin || (link.pathname === location.pathname && link.search === location.search)) return
      start()
    }
    if (navigation) navigation.addEventListener('navigate', navigate)
    else window.addEventListener('click', click)
    window.addEventListener('pageshow', clear)
    window.addEventListener('pagehide', clear)
    return () => {
      navigation?.removeEventListener('navigate', navigate)
      window.removeEventListener('click', click)
      window.removeEventListener('pageshow', clear)
      window.removeEventListener('pagehide', clear)
      clear()
    }
  }, [])

  return <div className="nv-loading" role="status" data-phase={phase}>
    {phase === 'label' && <span><img src="/novix-mark-v2.svg" width="18" height="20" alt="" />Đang tải<i aria-hidden="true" /></span>}
  </div>
}
