import { useEffect, useRef, useState } from 'react'

type Toast = { text: string; kind: 'success' | 'error' }
const eventName = 'novix-feedback'

export function notify(text: string, kind: Toast['kind'] = 'success') {
  window.dispatchEvent(new CustomEvent<Toast>(eventName, { detail: { text, kind } }))
}

export function ToastHost() {
  const [toast, setToast] = useState<Toast | null>(null)
  const [paused, setPaused] = useState(false)
  const counter = useRef(0)
  useEffect(() => {
    function receive(event: Event) {
      counter.current++
      setPaused(false)
      setToast((event as CustomEvent<Toast>).detail)
    }
    window.addEventListener(eventName, receive)
    return () => window.removeEventListener(eventName, receive)
  }, [])
  useEffect(() => {
    if (!toast || paused) return
    const timer = window.setTimeout(() => setToast(null), toast.kind === 'error' ? 6500 : 3800)
    return () => clearTimeout(timer)
  }, [toast, paused])
  return <div className="feedback-host" aria-live="polite" aria-atomic="true">
    {toast && <div className="feedback-toast" key={counter.current} data-kind={toast.kind}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <span aria-hidden="true">{toast.kind === 'error' ? '!' : '✓'}</span>
      <strong>{toast.text}</strong>
      <button type="button" onClick={() => setToast(null)} aria-label="Đóng thông báo">×</button>
    </div>}
  </div>
}

export function Skeleton({ label, count = 3 }: { label: string; count?: number }) {
  return <div className="loading-rows" role="status" aria-label={label}>
    {Array.from({ length: count }, (_, i) => <div key={i} aria-hidden="true"><i /><i /><i /></div>)}
  </div>
}
