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

  if (loading) return <section className="account-wrap" aria-busy="true">Đang kiểm tra phiên đăng nhập…</section>
  if (session && admin && session.user.role === 'admin') {
    return <AdminPanel token={session.access_token} renew={async () => { const next = await refresh(); setSession(next); return next.access_token }} />
  }
  return <section className="account-wrap">
    <a href="/">← Kho phần mềm</a>
    <h1>{session ? 'Tài khoản của bạn' : register ? 'Tạo tài khoản' : 'Đăng nhập'}</h1>
    {message && <p role="alert">{message}</p>}
    {session ? <>
      <div className="account-profile-header">
        <div>
          <p><strong>{session.user.full_name}</strong> · {session.user.email}</p>
          {session.user.role === 'admin' && <p><a className="text-action" href="/quan-tri">Quản trị cửa hàng →</a></p>}
        </div>
        <button className="secondary" onClick={() => { auth('logout').then(() => setSession(null)).catch(e => setMessage(e.message)) }}>Đăng xuất</button>
      </div>
      {admin && <p role="alert">Tài khoản này cần quyền quản trị để truy cập trang quản trị.</p>}
      <WalletView token={session.access_token} renew={async () => { const next = await refresh(); setSession(next); return next.access_token }} />
    </> : <>
      <div ref={googleButton} />
      <form onSubmit={submit}>
        {register && <label>Họ tên<input name="full_name" maxLength={150} autoComplete="name" required /></label>}
        <label>Email<input type="email" name="email" autoComplete="email" required /></label>
        <label>Mật khẩu<input type="password" name="password" autoComplete={register ? 'new-password' : 'current-password'} minLength={register ? 10 : 1} maxLength={128} required /></label>
        <div ref={challengeBox} />
        <button disabled={busy}>{busy ? 'Đang xử lý…' : register ? 'Tạo tài khoản' : 'Đăng nhập bằng email'}</button>
      </form>
      <button className="secondary" onClick={() => { setRegister(!register); setMessage('') }}>{register ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}</button>
    </>}
  </section>
}

export default function Account() { return <AccountView /> }
export function Admin() { return <AccountView admin /> }
