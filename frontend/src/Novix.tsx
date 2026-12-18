import { useState, type SVGProps } from 'react'
import HeroEmblem from './HeroEmblem'
import { Horizon, useHeroLayout, useReveal } from './NovixMotion'

type IconName = 'star' | 'history' | 'sliders' | 'shield' | 'zap' | 'download' | 'support' | 'search' | 'arrow' | 'sun' | 'moon' | 'folder' | 'image' | 'note' | 'grid' | 'bell' | 'wallet' | 'library' | 'orders' | 'help' | 'chevron' | 'user' | 'affiliate'
const paths: Record<IconName, string> = {
  star: 'M12 3l3 6 6.6 1-4.8 4.6 1.1 6.5-5.9-3-5.9 3 1.1-6.5L2.4 10 9 9Z',
  history: 'M3 4v5h5M3.5 9a9 9 0 1 1 0 6M12 7v5l3 2',
  sliders: 'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  affiliate: 'M9 8 7 6a4 4 0 0 0-5 6l4 4a4 4 0 0 0 6 0m0-8a4 4 0 0 1 6 0l3 3a4 4 0 0 1-5 6l-2-2M8 12l8 0',
  shield: 'M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Zm-4 9 3 3 5-6',
  zap: 'm13 2-9 12h7l-1 8 10-13h-7l1-7Z',
  download: 'M8 17H6a4 4 0 0 1-1-8 7 7 0 0 1 14 0 4 4 0 0 1-1 8h-2M12 12v10m-4-4 4 4 4-4',
  support: 'M4 14v-3a8 8 0 0 1 16 0v3M4 12H2v7h4v-7H4Zm16 0h2v7h-4v-7h2Zm0 7c0 3-3 3-6 3',
  search: 'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  sun: 'M12 1v2m0 18v2M1 12h2m18 0h2M4.2 4.2l1.4 1.4m12.8 12.8 1.4 1.4m0-15.6-1.4 1.4M5.6 18.4l-1.4 1.4M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
  moon: 'M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z',
  folder: 'M3 5h6l2 3h10v12H3V5Zm0 5h18',
  image: 'M3 3h18v18H3V3Zm0 14 6-6 5 5 3-3 4 4M16 7h.01',
  note: 'M5 3h14v18H5V3Zm4 5h6m-6 4h6m-6 4h4',
  grid: 'M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4',
  wallet: 'M20 8V5H5a2 2 0 0 1 0-4h14M3 3v15a3 3 0 0 0 3 3h14V8H5m15 5h-5v4h5m-3-2h.01',
  library: 'M3 4h4v16H3V4Zm7 0h4v16h-4V4Zm7 1 3-1 3 15-3 1-3-15Z',
  orders: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6m-6 4h6',
  help: 'M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3m0 3h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  chevron: 'm7 10 5 5 5-5',
  user: 'M20 21v-2a7 7 0 0 0-14 0v2m11-14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
}
export function Icon({ name, ...props }: SVGProps<SVGSVGElement> & { name: IconName }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={paths[name]} /></svg>
}
export function Brand() {
  return <a className="brand novix-brand" href="/" aria-label="NOVIX — Trang chủ"><img src="/novix-mark-v2.svg" width="36" height="40" alt="" /><span>NOVIX</span></a>
}
export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  function applyTheme(next: boolean) {
    document.documentElement.dataset.theme = next ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next ? '#080f23' : '#F5F7FA')
    setDark(next)
    try { localStorage.setItem('novix-theme', next ? 'dark' : 'light') } catch {}
  }
  return <button className="theme-toggle" type="button" aria-label={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'} aria-pressed={dark} onClick={event => {
    const root = document.documentElement
    if (!document.startViewTransition || root.dataset.motion !== 'on' || root.hasAttribute('data-route-motion')) {
      applyTheme(!dark)
      return
    }
    const box = event.currentTarget.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
    root.style.setProperty('--theme-x', `${x}px`)
    root.style.setProperty('--theme-y', `${y}px`)
    root.style.setProperty('--theme-radius', `${Math.ceil(radius)}px`)
    const transition = document.startViewTransition(() => applyTheme(!dark))
    // Rapid toggles can skip a snapshot. The update callback still applies the theme.
    transition.ready.catch(() => {})
  }}><Icon name={dark ? 'sun' : 'moon'} /></button>
}
export function Hero({ upcoming = false }: { upcoming?: boolean }) {
  const motion = useHeroLayout()
  const [still, setStill] = useState(false)
  const motionLabel = still ? 'Tiếp tục chuyển động minh họa' : 'Tạm dừng chuyển động minh họa'
  const platformReveal = useReveal<HTMLDivElement>()
  return <>
    <div className="novix-hero-stage" ref={motion.ref} data-still={still || undefined}>
    <Horizon />
    <header className="novix-hero">
      <div className="novix-hero-copy">
        <div className="novix-eyebrow"><span /> {upcoming ? 'NOVIX · SẮP RA MẮT' : 'PHẦN MỀM TỐT. TRẢI NGHIỆM TỐT HƠN.'}</div>
        <h1>{upcoming ? <>Phần mềm mới.<br /><span>Sắp có tại NOVIX.</span></> : <>Mọi phần mềm bạn cần.<br /><span>Tất cả ở một nơi.</span></>}</h1>
        <p>{upcoming ? 'Chúng mình đang chuẩn bị những ứng dụng đầu tiên. Bạn muốn có công cụ nào để công việc hằng ngày dễ dàng hơn?' : 'Khám phá những ứng dụng giúp bạn làm việc hiệu quả hơn. Chọn phần mềm, nhận bản quyền và bắt đầu — thật đơn giản.'}</p>
        <div className="novix-hero-actions"><a className="btn-primary" href={upcoming ? '/y-tuong' : '#danh-muc'}>{upcoming ? 'Góp ý phần mềm' : 'Khám phá phần mềm'} <Icon name="arrow" /></a><a className="btn-secondary" href={upcoming ? '#nhan-tin' : '/tai-lieu'}>{upcoming ? 'Nhận tin ra mắt' : 'Hướng dẫn sử dụng'} <Icon name="arrow" /></a></div>
        <div className="novix-trust">
          <div><Icon name="shield" /><span><strong>Bản quyền minh bạch</strong><small>Thông tin gói rõ ràng</small></span></div>
          <div><Icon name="zap" /><span><strong>Kích hoạt thuận tiện</strong><small>Quản lý ngay tại tài khoản</small></span></div>
          <div><Icon name="download" /><span><strong>Tải xuống an toàn</strong><small>Kiểm tra SHA-256</small></span></div>
        </div>
      </div>
      <HeroEmblem />
    </header>
    <div className="novix-scene-toolbar">
      <a className="novix-scroll-hint" href="#danh-muc"><span aria-hidden="true">↓</span> Cuộn để khám phá</a>
      <button className="nv-motion-toggle" type="button" aria-label={motionLabel} title={motionLabel}
        onClick={() => setStill(value => !value)}>
        <svg width="14" height="14" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true">
          <path d={still ? 'M4 2 14 8 4 14Z' : 'M3 2H6V14H3ZM10 2H13V14H10Z'} />
        </svg>
      </button>
    </div>
    </div>
    <div className="novix-platform-strip" ref={platformReveal}><span>CHO CÔNG VIỆC. CHO SÁNG TẠO. CHO BẠN.</span><div><span>Windows</span><i /> <span>macOS</span><i /><span>Linux</span><i /><span>Desktop apps</span></div></div>
  </>
}
