import { useEffect, useRef, useState } from 'react'

export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useEffect(() => {
    const element = ref.current
    if (!element || !('IntersectionObserver' in window)) return
    // Content remains visible if JavaScript or the observer is unavailable.
    element.dataset.reveal = 'waiting'
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        element.dataset.reveal = 'visible'
        observer.disconnect()
      }
    }, { threshold: 0.08 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return ref
}

export function useSceneMotion() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const stage = ref.current
    const navigation = document.querySelector<HTMLElement>('.nav-wrapper')
    if (!stage || !navigation) return
    // The mobile navigation can wrap or change height as fonts load.
    const measure = () => stage.style.setProperty('--scene-header-height', `${navigation.getBoundingClientRect().height}px`)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(navigation)
    return () => observer.disconnect()
  }, [])
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  const enabled = !reduced

  useEffect(() => {
    document.documentElement.dataset.motion = enabled ? 'on' : 'paused'
    return () => { delete document.documentElement.dataset.motion }
  }, [enabled])

  useEffect(() => {
    const stage = ref.current
    if (!stage || !enabled) return
    const desktop = window.matchMedia('(min-width: 769px) and (pointer: fine)')
    let frame = 0
    let visible = true
    let pointerX = 0
    let pointerY = 0
    const paint = () => {
      frame = 0
      const bounds = stage.getBoundingClientRect()
      const progress = Math.max(0, Math.min(1, -bounds.top / bounds.height))
      stage.style.setProperty('--scene-scroll', `${progress * (desktop.matches ? 100 : 32)}px`)
      stage.style.setProperty('--scene-x', `${pointerX}px`)
      stage.style.setProperty('--scene-y', `${pointerY}px`)
    }
    const schedule = () => {
      if (!frame && visible) frame = requestAnimationFrame(paint)
    }
    const move = (event: PointerEvent) => {
      if (!desktop.matches || event.pointerType !== 'mouse') return
      const bounds = stage.getBoundingClientRect()
      pointerX = ((event.clientX - bounds.left) / bounds.width - 0.5) * 16
      pointerY = ((event.clientY - bounds.top) / bounds.height - 0.5) * 10
      schedule()
    }
    const reset = () => { pointerX = 0; pointerY = 0; schedule() }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.01
      stage.classList.toggle('is-scene-visible', visible)
      if (visible) schedule()
    }, { threshold: [0, 0.01] })
    observer.observe(stage)
    stage.addEventListener('pointermove', move)
    stage.addEventListener('pointerleave', reset)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    schedule()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
      stage.removeEventListener('pointermove', move)
      stage.removeEventListener('pointerleave', reset)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      stage.classList.remove('is-scene-visible')
      for (const name of ['--scene-scroll', '--scene-x', '--scene-y']) stage.style.removeProperty(name)
    }
  }, [enabled])

  return { ref }
}

export function Horizon() {
  return <div className="novix-landscape" aria-hidden="true">
    <div className="novix-sun" />
    <div className="novix-orbit novix-orbit-outer" />
    <div className="novix-orbit novix-orbit-inner" />
    <svg className="novix-ridge novix-ridge-far" viewBox="0 0 1440 360" preserveAspectRatio="none"><path d="M0 210 100 170 185 195 330 90 410 140 515 65 640 165 735 120 820 175 955 45 1060 110 1150 65 1290 165 1440 100V360H0Z" /></svg>
    <svg className="novix-ridge novix-ridge-middle" viewBox="0 0 1440 320" preserveAspectRatio="none"><path d="M0 95 130 140 245 90 370 180 480 135 610 210 765 140 875 175 1010 90 1100 135 1205 75 1325 130 1440 65V320H0Z" /></svg>
    <div className="novix-mist" />
    <svg className="novix-ridge novix-ridge-near" viewBox="0 0 1440 240" preserveAspectRatio="none"><path d="M0 95Q170 5 330 125T650 135T970 115T1250 95T1440 60V240H0Z" /></svg>
    <svg className="novix-pines" viewBox="0 0 1440 220" preserveAspectRatio="xMidYMax slice"><path d="m22 35-19 40h12L0 105h18L0 137h22v33h7v-33h22l-19-32h17L34 75h12L27 35Zm63 40L70 106h9l-14 25h16l-16 29h20v24h6v-24h19l-16-29h15l-14-25h9L90 75Zm1250-5-20 42h13l-18 32h20l-23 39h27v27h7v-27h26l-22-39h19l-18-32h13l-20-42Zm80-58-27 57h17l-25 45h26l-30 52h36v42h9v-42h33l-29-52h25l-23-45h16l-26-57Z" /></svg>
    <div className="novix-fireflies">{Array.from({ length: 8 }, (_, index) => <i key={index} style={{ left: `${10 + index * 11}%`, top: `${24 + (index * 17) % 55}%`, animationDelay: `${index * -1.7}s` }} />)}</div>
    <div className="novix-landscape-fade" />
  </div>
}
