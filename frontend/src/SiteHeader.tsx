import { useSyncExternalStore } from 'react'
import { Brand, Icon, ThemeToggle } from './Novix'
import AccountMenu, { useMenuDismiss } from './AccountMenu'
import { NotificationLink } from './Notifications'
import { getSessionAccessToken, getSessionUser, subscribeSession } from './session'
import './site-header.css'

export default function SiteHeader() {
  const user = useSyncExternalStore(subscribeSession, getSessionUser)
  const help = useMenuDismiss()
  const path = location.pathname
  const token = getSessionAccessToken()
  const helpActive = path === '/ho-tro' || path === '/tai-lieu'
  return <div className="nav-wrapper site-header">
    <nav className="navigation" aria-label="Điều hướng chính">
      <Brand />
      <div className="nav-links header-nav-links">
        <a className="nav-link" href="/" aria-current={path === '/' || path.startsWith('/san-pham/') ? 'page' : undefined}><Icon name="grid" /><span>Phần mềm</span></a>
        <details className="header-help" ref={help} name="header-menu">
          <summary className={`nav-link${helpActive ? ' is-active' : ''}`}><Icon name="help" /><span>Trợ giúp</span><Icon name="chevron" /></summary>
          <nav className="header-help-panel" aria-label="Menu trợ giúp">
            <a href="/ho-tro" aria-current={path === '/ho-tro' ? 'page' : undefined}><Icon name="support" /><span><strong>Trung tâm hỗ trợ</strong><small>FAQ và yêu cầu hỗ trợ của bạn</small></span></a>
            <a href="/tai-lieu" aria-current={path === '/tai-lieu' ? 'page' : undefined}><Icon name="note" /><span><strong>Hướng dẫn sử dụng</strong><small>Cài đặt, kích hoạt và tải phần mềm</small></span></a>
          </nav>
        </details>
      </div>
      <div className="nav-actions">
        {user && token && <NotificationLink token={token} compact />}
        <ThemeToggle />
        <AccountMenu />
      </div>
    </nav>
  </div>
}
