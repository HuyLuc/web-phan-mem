import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { auth, getSessionUser, refresh, subscribeSession } from './session'
import { Icon } from './Novix'

export function useMenuDismiss() {
  const details = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (details.current && !details.current.contains(event.target as Node)) details.current.open = false
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && details.current?.open) {
        details.current.open = false
        details.current.querySelector('summary')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  return details
}

export default function AccountMenu() {
  const user = useSyncExternalStore(subscribeSession, getSessionUser)
  const details = useMenuDismiss()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { refresh().catch(() => {}) }, [])
  if (!user) return <a className="btn-primary" href="/tai-khoan">{user === undefined ? 'Tài khoản' : 'Đăng nhập'}</a>
  const name = user.full_name.trim() || 'Tài khoản'
  const initials = name.split(/\s+/).slice(-2).map(word => word[0]).join('').toUpperCase()
  return <details className="account-menu" ref={details} name="header-menu">
    <summary aria-label="Mở menu tài khoản" title={name}><span className="account-menu-avatar" aria-hidden="true">{initials}</span><span className="account-menu-name">{name}</span><Icon name="chevron" /></summary>
    <nav className="account-menu-panel" aria-label="Menu tài khoản">
      <div className="account-menu-profile"><strong>{name}</strong><span>{user.email}</span><small>Đã đăng nhập · {user.role === 'admin' ? 'Quản trị viên' : 'Khách hàng'}</small></div>
      <a href="/tai-khoan?tab=wallet"><Icon name="wallet" /> Ví & nạp tiền</a>
      <a href="/tai-khoan?tab=licenses"><Icon name="library" /> Bản quyền của tôi</a>
      <a href="/tai-khoan?tab=orders"><Icon name="orders" /> Đơn hàng</a>
      <a href="/tai-khoan?tab=affiliate"><Icon name="affiliate" /> Tiếp thị liên kết</a>
      {user.role === 'admin' && <a href="/quan-tri">Trang quản trị</a>}
      <button type="button" disabled={busy} onClick={async () => {
        setBusy(true); setError('')
        try { await auth('logout'); window.location.assign('/') }
        catch (error) { setError((error as Error).message); setBusy(false) }
      }}>{busy ? 'Đang đăng xuất…' : 'Đăng xuất'}</button>
      {error && <p role="alert">{error}</p>}
    </nav>
  </details>
}
