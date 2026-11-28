import { useEffect, useRef, useState, type FormEvent } from 'react'
import AdminPanel from './AdminPanel'
import WalletView from './Wallet'
import './account.css'

type Session = { access_token: string; user: { email: string; full_name: string; role: string } }
type GoogleIdentity = {
  initialize: (options: { client_id: string; callback: (result: {credential: string}) => void }) => void
  renderButton: (element: HTMLElement, options: object) => void
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } }
    turnstile?: {
      render: (el: HTMLElement, options: object) => string
      remove: (id: string) => void
      reset: (id: string) => void
    }
  }
}
const scripts = new Map<string, Promise<void>>()
function loadScript(url: string) {
  if (!scripts.has(url)) {
    scripts.set(url, new Promise<void>((resolve, reject) => {
      const tag = document.createElement('script')
      tag.src = url
      tag.async = true
      tag.onload = () => resolve()
      tag.onerror = () => { scripts.delete(url); tag.remove(); reject(Error('Không tải được dịch vụ xác thực.')) }
      document.head.append(tag)
    }))
  }
  return scripts.get(url)!
}

async function auth(path: string, body?: object) {
  const response = await fetch('/api/v1/auth/' + path, { method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  const data = await response.json()
  if (!response.ok) throw Error(data.detail || 'Không thể kết nối tài khoản.')
  return data
}
let refreshing: Promise<Session> | undefined
function refresh() {
  refreshing ??= auth('refresh').finally(() => { refreshing = undefined }) as Promise<Session>
  return refreshing
}

function AccountView({ admin = false }: { admin?: boolean }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [register, setRegister] = useState(false)
  const [message, setMessage] = useState('')
  const googleButton = useRef<HTMLDivElement>(null)
  const challengeBox = useRef<HTMLDivElement>(null)
  const challenge = useRef('')
  const widget = useRef<string | undefined>(undefined)

  // Xem trước UI nếu có param preview
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('preview') === 'wallet') {
      setSession({
        access_token: 'demo-token',
        user: { email: 'khachhang@example.com', full_name: 'Nguyễn Văn A', role: 'customer' },
      })
      setLoading(false)
    }
    if (params.get('register') === '1') {
      setRegister(true)
    }
  }, [])

  const accept = (value: Session) => {
    setSession(value)
    setMessage('')
    const target = new URLSearchParams(location.search).get('return_url')
    if (target) {
      const url = new URL(target, location.origin)
      if (url.origin === location.origin && url.pathname !== location.pathname) location.assign(url.href)
    }
  }

  useEffect(() => {
    let active = true
    refresh().then(value => { if (active) setSession(value) }).catch(() => {}).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (loading || session) return
    let active = true
    const report = (err: Error) => { if (active) setMessage(err.message) }
    const client = import.meta.env.VITE_GOOGLE_CLIENT_ID
    const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY
    if (client) loadScript('https://accounts.google.com/gsi/client').then(() => {
      if (!active || !googleButton.current) return
      const google = window.google!.accounts.id
      google.initialize({ client_id: client, callback: ({ credential }) => { auth('google', { credential }).then(accept).catch(report) } })
      google.renderButton(googleButton.current, { theme: 'outline', size: 'large', locale: 'vi' })
    }).catch(report)
    if (sitekey) loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit').then(() => {
      if (!active || !challengeBox.current) return
      widget.current = window.turnstile!.render(challengeBox.current, { sitekey,
        callback: (token: string) => { challenge.current = token },
        'expired-callback': () => { challenge.current = '' } })
    }).catch(report)
    return () => { active = false; if (widget.current) window.turnstile?.remove(widget.current); widget.current = undefined; challenge.current = '' }
  }, [loading, session])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget))
      accept(await auth(register ? 'register' : 'login', { ...data, challenge: challenge.current }))
    } catch (error) {
      setMessage((error as Error).message)
      if (widget.current) { challenge.current = ''; window.turnstile?.reset(widget.current) }
    } finally { setBusy(false) }
  }

  if (loading) {
    return (
      <section className="account-wrap">
        <div className="account-card" style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--color-fog)' }}>
          Đang kết nối tài khoản…
        </div>
      </section>
    )
  }

  if (session && admin && session.user.role === 'admin') {
    return <AdminPanel token={session.access_token} renew={async () => { const next = await refresh(); setSession(next); return next.access_token }} />
  }

  return (
    <section className="account-wrap">
      <a className="back-link" href="/">← Về trang chủ</a>
      <div className="account-card">
        <h1>{session ? 'Hồ sơ tài khoản & Ví tiền' : register ? 'Tạo tài khoản mới' : 'Đăng nhập'}</h1>
        <p className="auth-desc">
          {session ? 'Quản lý số dư ví và các giao dịch nạp tiền VietQR tự động.' : 'Truy cập để quản lý bản quyền phần mềm và giao dịch.'}
        </p>

        {message && <div style={{ color: '#b91c1c', fontSize: 13, background: '#fef2f2', padding: 12, borderRadius: 6, marginBottom: 16 }}>{message}</div>}

        {session ? (
          <>
            <div className="profile-bar">
              <div>
                <strong>{session.user.full_name}</strong>
                <p>{session.user.email} · {session.user.role === 'admin' ? 'Quản trị viên hệ thống' : 'Khách hàng'}</p>
                {session.user.role === 'admin' && (
                  <p style={{ marginTop: 8 }}>
                    <a className="btn-secondary" style={{ fontSize: 12, padding: '4px 10px' }} href="/quan-tri">
                      Trang quản trị →
                    </a>
                  </p>
                )}
              </div>
              <button
                className="btn-secondary"
                style={{ color: '#dc2626' }}
                onClick={() => {
                  auth('logout').finally(() => {
                    setSession(null)
                    window.location.href = '/'
                  })
                }}
              >
                Đăng xuất
              </button>
            </div>

            <WalletView
              token={session.access_token}
              renew={async () => {
                const next = await refresh()
                setSession(next)
                return next.access_token
              }}
            />
          </>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid var(--color-ash)', paddingBottom: 12, marginBottom: 20 }}>
              <button
                className={`category-pill ${!register ? 'active' : ''}`}
                onClick={() => { setRegister(false); setMessage('') }}
              >
                Đăng nhập
              </button>
              <button
                className={`category-pill ${register ? 'active' : ''}`}
                onClick={() => { setRegister(true); setMessage('') }}
              >
                Đăng ký tài khoản
              </button>
            </div>

            <form onSubmit={submit}>
              {register && (
                <label>
                  Họ và tên
                  <input name="full_name" required placeholder="Nguyễn Văn A" />
                </label>
              )}
              <label>
                Địa chỉ Email
                <input name="email" type="email" required placeholder="name@example.com" />
              </label>
              <label>
                Mật khẩu
                <input name="password" type="password" required placeholder="••••••••" />
              </label>

              <div ref={challengeBox} style={{ margin: '8px 0' }} />

              <button className="btn-primary" style={{ width: '100%', justifyContent: 'center', padding: '10px 0', fontSize: 14 }} disabled={busy}>
                {busy ? 'Đang xác thực…' : register ? 'Tạo tài khoản' : 'Đăng nhập'}
              </button>
            </form>

            <div style={{ textAlign: 'center', margin: '20px 0', position: 'relative' }}>
              <span style={{ background: '#ffffff', padding: '0 12px', color: 'var(--color-fog)', fontSize: 12, position: 'relative', zIndex: 1 }}>
                hoặc tiếp tục với
              </span>
              <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 1, background: 'var(--color-ash)' }} />
            </div>

            <div ref={googleButton} style={{ display: 'flex', justifyContent: 'center' }} />
          </>
        )}
      </div>
    </section>
  )
}

export default function Account() {
  return <AccountView />
}

export function Admin() {
  return <AccountView admin />
}
