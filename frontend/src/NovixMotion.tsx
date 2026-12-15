import { useEffect, useRef, useState } from 'react'

export function ScrollEffects() {
  const progress = useRef<HTMLDivElement>(null)
  const [away, setAway] = useState(false)
  useEffect(() => {
    const root = document.documentElement
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const motion = () => { root.dataset.motion = preference.matches ? 'paused' : 'on' }
    motion()
    preference.addEventListener('change', motion)
    let frame = 0
    let distance = 1
    let wasAway = false
    let wasScrolled = false
    const paint = () => {
      frame = 0
      progress.current?.style.setProperty('--page-progress', String(distance ? Math.min(1, Math.max(0, window.scrollY / distance)) : 0))
      const scrolled = window.scrollY > 24
      const nextAway = window.scrollY > window.innerHeight * .8
      if (scrolled !== wasScrolled) { root.toggleAttribute('data-scrolled', scrolled); wasScrolled = scrolled }
      if (nextAway !== wasAway) { setAway(nextAway); wasAway = nextAway }
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint) }
    const measure = () => { distance = Math.max(0, root.scrollHeight - window.innerHeight); schedule() }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', measure)
    const observer = new ResizeObserver(measure)
    observer.observe(document.body)
    measure()
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', measure)
      preference.removeEventListener('change', motion)
      delete root.dataset.motion
      root.removeAttribute('data-scrolled')
    }
  }, [])
  return <>
    <div className="novix-page-progress" ref={progress} aria-hidden="true" />
    {away && <button className="novix-back-top" type="button" aria-label="Về đầu trang" title="Về đầu trang" onClick={() => {
      window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" /></svg></button>}
  </>
}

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

export function useHeroLayout() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const stage = ref.current
    const navigation = document.querySelector<HTMLElement>('.nav-wrapper')
    if (!stage || !navigation) return
    const measure = () => stage.style.setProperty('--scene-header-height', `${navigation.getBoundingClientRect().height}px`)
    measure()
    const sizeObserver = new ResizeObserver(measure)
    sizeObserver.observe(navigation)
    const pointer = window.matchMedia('(hover: hover) and (pointer: fine)')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let visible = false
    let frame = 0
    let x = 0
    let y = 0
    const paint = () => {
      frame = 0
      stage.style.setProperty('--hero-pointer-x', `${x}px`)
      stage.style.setProperty('--hero-pointer-y', `${y}px`)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(paint) }
    const reset = () => { x = 0; y = 0; schedule() }
    const move = (event: PointerEvent) => {
      if (!visible || document.hidden || reduced.matches || !pointer.matches || event.pointerType !== 'mouse') return
      const bounds = stage.getBoundingClientRect()
      x = Math.max(-1, Math.min(1, (event.clientX - bounds.left) / bounds.width * 2 - 1)) * 8
      y = Math.max(-1, Math.min(1, (event.clientY - bounds.top) / bounds.height * 2 - 1)) * 5
      schedule()
    }
    const updateVisibility = () => {
      stage.classList.toggle('is-scene-visible', visible && !document.hidden)
      if (!visible || document.hidden) reset()
    }
    const visibilityObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      updateVisibility()
    })
    visibilityObserver.observe(stage)
    stage.addEventListener('pointermove', move)
    stage.addEventListener('pointerleave', reset)
    pointer.addEventListener('change', reset)
    reduced.addEventListener('change', reset)
    document.addEventListener('visibilitychange', updateVisibility)
    return () => {
      sizeObserver.disconnect()
      visibilityObserver.disconnect()
      cancelAnimationFrame(frame)
      stage.removeEventListener('pointermove', move)
      stage.removeEventListener('pointerleave', reset)
      pointer.removeEventListener('change', reset)
      reduced.removeEventListener('change', reset)
      document.removeEventListener('visibilitychange', updateVisibility)
      stage.style.removeProperty('--hero-pointer-x')
      stage.style.removeProperty('--hero-pointer-y')
      stage.classList.remove('is-scene-visible')
    }
  }, [])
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
