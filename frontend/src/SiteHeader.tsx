import { QuickSearch } from './QuickSearch'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Brand, Icon, ThemeToggle } from './Novix'
import AccountMenu, { useMenuDismiss } from './AccountMenu'
import { NotificationLink } from './Notifications'
import { getSessionAccessToken, getSessionUser, subscribeSession } from './session'
import './site-header.css'
import NavigationLoader from './NavigationLoader'

export default function SiteHeader() {
  const user = useSyncExternalStore(subscribeSession, getSessionUser)
  const help = useMenuDismiss()
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const menu = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node) && !toggle.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && menuOpen) { setMenuOpen(false); toggle.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [menuOpen])
  const path = location.pathname
  const tab = new URLSearchParams(location.search).get('tab') || 'wallet'
  const token = getSessionAccessToken()
  const admin = path.replace(/\/+$/, '') === '/quan-tri' && user?.role === 'admin'
  const helpActive = path === '/ho-tro' || path === '/tai-lieu'
  return <div className="nav-wrapper site-header" data-console={admin || undefined}>
    <nav className="navigation" aria-label="Điều hướng chính">
      <Brand />
      {admin && <span className="console-title">Quản trị</span>}
      <div className={`nav-links header-nav-links${menuOpen ? ' is-open' : ''}`} id="header-navigation" ref={menu}>
        <a className="nav-link" href="/" aria-current={path === '/' || path.startsWith('/san-pham/') ? 'page' : undefined}><Icon name="grid" /><span>Phần mềm</span></a>
        {!user && <>
          <a className="nav-link" href="/y-tuong" aria-current={path === '/y-tuong' ? 'page' : undefined}><Icon name="note" /><span>Ý tưởng</span></a>
          <a className="nav-link" href="/blog" aria-current={path.startsWith('/blog') ? 'page' : undefined}><Icon name="library" /><span>Blog</span></a>
        </>}
        {user && <>
          <a className="nav-link" href="/tai-khoan?tab=licenses" aria-current={path === '/tai-khoan' && tab === 'licenses' ? 'page' : undefined}><Icon name="library" /><span>Thư viện</span></a>
          <a className="nav-link" href="/tai-khoan?tab=orders" aria-current={path === '/tai-khoan' && tab === 'orders' ? 'page' : undefined}><Icon name="orders" /><span>Đơn hàng</span></a>
          <a className="nav-link" href="/tai-khoan?tab=wallet" aria-current={path === '/tai-khoan' && tab === 'wallet' ? 'page' : undefined}><Icon name="wallet" /><span>Ví & nạp tiền</span></a>
          <a className="nav-link" href="/tai-khoan?tab=affiliate" aria-current={path === '/tai-khoan' && tab === 'affiliate' ? 'page' : undefined}><Icon name="affiliate" /><span>Tiếp thị liên kết</span></a>
        </>}
        <details className="header-help" ref={help} name="header-menu">
          <summary className={`nav-link${helpActive ? ' is-active' : ''}`}><Icon name="help" /><span>Trợ giúp</span><Icon name="chevron" /></summary>
          <nav className="header-help-panel" aria-label="Menu trợ giúp">
            <a href="/gioi-thieu"><Icon name="grid" /><span><strong>Giới thiệu NOVIX</strong></span></a>
            {user && <><a href="/y-tuong"><Icon name="note" /><span><strong>Ý tưởng</strong></span></a>
              <a href="/blog"><Icon name="library" /><span><strong>Blog</strong></span></a></>}
            <a href="/ho-tro" aria-current={path === '/ho-tro' ? 'page' : undefined}><Icon name="support" /><span><strong>Trung tâm hỗ trợ</strong><small>FAQ và yêu cầu hỗ trợ của bạn</small></span></a>
            <a href="/tai-lieu" aria-current={path === '/tai-lieu' ? 'page' : undefined}><Icon name="note" /><span><strong>Hướng dẫn sử dụng</strong><small>Cài đặt, kích hoạt và tải phần mềm</small></span></a>
          </nav>
        </details>
        <button className="nav-link quick-trigger" type="button" aria-label="Tìm kiếm nhanh"
          aria-keyshortcuts="Control+k Meta+k" title="Tìm kiếm nhanh (Ctrl + K / ⌘ K)"
          onClick={() => window.dispatchEvent(new Event('novix-search'))}>
          <Icon name="search" /><span>Tìm kiếm</span><kbd>Ctrl K</kbd>
        </button>
      </div>
      <div className="nav-actions">
        <button className="header-navigation-toggle header-tool" type="button" ref={toggle} aria-label={menuOpen ? 'Đóng điều hướng' : 'Mở điều hướng'} aria-expanded={menuOpen} aria-controls="header-navigation" onClick={() => setMenuOpen(value => !value)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d={menuOpen ? 'm6 6 12 12M6 18 18 6' : 'M4 6h16M4 12h16M4 18h16'} /></svg></button>
        {user && token && <NotificationLink token={token} />}
        <ThemeToggle />
        <AccountMenu />
      </div>
    </nav>
    <QuickSearch closeMenu={closeMenu} />
    <NavigationLoader />
  </div>
}
