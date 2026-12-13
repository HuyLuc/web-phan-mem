import { useEffect, useRef, useState, type FormEvent } from 'react'
import { auth } from './session'
import './account.css'

function RecoveryChallenge({ onToken, attempt }: { onToken: (token: string) => void; attempt: number }) {
  const box = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const key = import.meta.env.VITE_TURNSTILE_SITE_KEY
    if (!key || !box.current) return
    let active = true
    let widget: string | undefined
    const render = () => {
      if (active && box.current && window.turnstile) widget = window.turnstile.render(box.current, {
        sitekey: key, callback: onToken, 'expired-callback': () => onToken(''), 'error-callback': () => onToken(''),
      })
    }
    if (window.turnstile) render()
    else {
      const script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.onload = render
      script.onerror = () => { if (active) setError('Không tải được xác minh. Vui lòng tải lại trang.') }
      document.head.append(script)
    }
    return () => { active = false; if (widget) window.turnstile?.remove(widget); onToken('') }
  }, [onToken, attempt])
  return <><div ref={box} />{error && <p role="alert">{error}</p>}</>
}

export default function PasswordRecovery({ reset = false }: { reset?: boolean }) {
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token') || '')
  const [challenge, setChallenge] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (reset) history.replaceState(null, '', location.pathname)
    const meta = document.createElement('meta')
    meta.name = 'referrer'; meta.content = 'no-referrer'; document.head.append(meta)
    return () => meta.remove()
  }, [reset])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage('')
    const form = new FormData(event.currentTarget)
    if (reset && form.get('password') !== form.get('confirm_password')) { setError('Hai mật khẩu chưa khớp.'); return }
    setBusy(true)
    try {
      const result = await auth(reset ? 'reset-password' : 'forgot-password', reset
        ? { token, password: form.get('password') }
        : { email: form.get('email'), challenge })
      setMessage(result.message); if (reset) setDone(true)
    } catch (error) { setError((error as Error).message) }
    finally { setBusy(false); if (!reset) setAttempt(value => value + 1) }
  }
  return <section className="account-wrap"><div className="account-card">
    <a className="back-link" href="/tai-khoan">← Đăng nhập</a>
    <h1>{reset ? 'Đặt mật khẩu mới' : 'Quên mật khẩu?'}</h1>
    <p className="auth-desc">{reset ? 'Chọn mật khẩu mới từ 10 ký tự để bảo vệ tài khoản của bạn.' : 'Nhập email đăng ký, chúng tôi sẽ gửi liên kết giúp bạn lấy lại quyền truy cập.'}</p>
    {error && <p role="alert">{error}</p>}{message && <p role="status">{message}</p>}
    {reset && !token ? <p>Liên kết không hợp lệ. <a href="/quen-mat-khau">Yêu cầu liên kết mới</a>.</p> : !done && <form onSubmit={submit}>
      {reset ? <><label>Mật khẩu mới<input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label><label>Nhập lại mật khẩu<input name="confirm_password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></label></> : <><label>Email đăng ký<input name="email" type="email" autoComplete="email" maxLength={255} required /></label><RecoveryChallenge onToken={setChallenge} attempt={attempt} /></>}
      <button className="btn-primary" disabled={busy}>{busy ? 'Đang xử lý…' : reset ? 'Lưu mật khẩu mới' : 'Gửi liên kết đặt lại'}</button>
    </form>}
    {done && <a className="btn-primary" href="/tai-khoan">Đăng nhập với mật khẩu mới</a>}
    <p><a href="/ho-tro">Cần trợ giúp?</a></p>
  </div></section>
}
