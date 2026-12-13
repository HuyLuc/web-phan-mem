import { useEffect, useState, useSyncExternalStore } from 'react'
import { Brand, Icon, ThemeToggle } from './Novix'
import AccountMenu, { useMenuDismiss } from './AccountMenu'
import { NotificationLink } from './Notifications'
import { getSessionAccessToken, getSessionUser, subscribeSession } from './session'
import './site-header.css'

export default function SiteHeader() {
  const user = useSyncExternalStore(subscribeSession, getSessionUser)
  const help = useMenuDismiss()
  const path = location.pathname
  const [tab, setTab] = useState(() => new URLSearchParams(location.search).get('tab'))
  useEffect(() => {
    const update = () => setTab(new URLSearchParams(location.search).get('tab'))
    window.addEventListener('novix-account-tab', update)
    return () => window.removeEventListener('novix-account-tab', update)
  }, [])
  const token = getSessionAccessToken()
  const helpActive = path === '/ho-tro' || path === '/tai-lieu'
  return <div className="nav-wrapper site-header">
    <nav className="navigation" aria-label="Điều hướng chính">
      <Brand />
      <div className={`nav-links header-nav-links${user ? ' is-member' : ''}`}>
        <a className="nav-link" href="/" aria-current={path === '/' || path.startsWith('/san-pham/') ? 'page' : undefined}><Icon name="grid" /><span>Phần mềm</span></a>
        {user && <>
          <a className="nav-link" href="/tai-khoan?tab=licenses" aria-current={path === '/tai-khoan' && tab === 'licenses' ? 'page' : undefined}><Icon name="library" /><span>Thư viện</span></a>
          <a className="nav-link" href="/tai-khoan?tab=orders" aria-current={path === '/tai-khoan' && tab === 'orders' ? 'page' : undefined}><Icon name="orders" /><span>Đơn hàng</span></a>
        </>}
        <details className="header-help" ref={help} name="header-menu">
          <summary className={`nav-link${helpActive ? ' is-active' : ''}`}><Icon name="help" /><span>Trợ giúp</span><Icon name="chevron" /></summary>
          <nav className="header-help-panel" aria-label="Menu trợ giúp">
            <a href="/ho-tro" aria-current={path === '/ho-tro' ? 'page' : undefined}><Icon name="support" /><span><strong>Trung tâm hỗ trợ</strong><small>FAQ và yêu cầu hỗ trợ của bạn</small></span></a>
            <a href="/tai-lieu" aria-current={path === '/tai-lieu' ? 'page' : undefined}><Icon name="note" /><span><strong>Hướng dẫn sử dụng</strong><small>Cài đặt, kích hoạt và tải phần mềm</small></span></a>
          </nav>
        </details>
      </div>
      <div className="nav-actions">
        {user && <a className="header-tool header-wallet" href="/tai-khoan?tab=wallet" aria-label="Ví và nạp tiền" title="Ví và nạp tiền" aria-current={path === '/tai-khoan' && (!tab || tab === 'wallet') ? 'page' : undefined}><Icon name="wallet" /><span>Ví & nạp tiền</span></a>}
        {user && token && <NotificationLink token={token} compact />}
        <ThemeToggle />
        <AccountMenu />
      </div>
    </nav>
  </div>
}
