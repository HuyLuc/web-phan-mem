import { useEffect, useRef, useState, type FormEvent } from 'react'
import { auth } from './session'
import './account.css'
import { AuthHeading, AuthIntro, PasswordField } from './MemberAuth'
import { Icon } from './Novix'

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
        sitekey: key, size: box.current.clientWidth < 300 ? 'compact' : 'normal',
        callback: onToken, 'expired-callback': () => onToken(''), 'error-callback': () => onToken(''),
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
  return <><div ref={box} className="auth-challenge" />{error && <p className="member-error" role="alert">{error}</p>}</>
}

export default function PasswordRecovery({ reset = false }: { reset?: boolean }) {
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get('token') || '')
  const [challenge, setChallenge] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [mismatch, setMismatch] = useState(false)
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
    setMismatch(false)
    setBusy(true)
    try {
      const result = await auth(reset ? 'reset-password' : 'forgot-password', reset
        ? { token, password: form.get('password') }
        : { email: form.get('email'), challenge })
      setMessage(result.message); if (reset) setDone(true)
    } catch (error) { setError((error as Error).message) }
    finally { setBusy(false); if (!reset) setAttempt(value => value + 1) }
  }
  const missingLink = reset && !token
  const title = done ? 'Đã đổi mật khẩu' : missingLink ? 'Liên kết không hợp lệ'
    : reset ? 'Đặt mật khẩu mới' : 'Quên mật khẩu?'

  return <section className="account-wrap member-auth">
    <AuthIntro />
    <div className="account-card recovery-card">
      <AuthHeading title={title} icon="shield" />
      {missingLink && <p className="member-description">Mở liên kết trong email đặt lại mật khẩu hoặc yêu cầu một liên kết mới.</p>}
      {!reset && !message && <p className="member-description">Nhập email đăng ký tài khoản NOVIX để nhận liên kết đặt lại mật khẩu.</p>}
      {error && <div className="member-error" role="alert">
        {error} {reset && <a href="/quen-mat-khau">Y?u c?u li?n k?t m?i</a>}
      </div>}
      {message && <p className="member-info" role="status">{message}</p>}

      {missingLink ? <a className="btn-primary auth-submit" href="/quen-mat-khau">Yêu cầu liên kết mới</a>
        : done ? <a className="btn-primary auth-submit" href="/tai-khoan">Đăng nhập với mật khẩu mới</a>
        : <form onSubmit={submit} onInput={() => setMismatch(false)}>
          {reset ? <>
            <PasswordField mode="reset" />
            <PasswordField mode="confirm" />
            {mismatch && <div className="member-error" role="alert">Hai m?t kh?u ch?a kh?p.</div>}
          </> : <>
            <label>Email đăng ký
              <input name="email" type="email" autoComplete="email" placeholder="name@example.com" maxLength={255} required />
            </label>
            <RecoveryChallenge onToken={setChallenge} attempt={attempt} />
          </>}
          <button type="submit" className="btn-primary auth-submit" disabled={busy}>
            {busy ? 'Đang xử lý…' : reset ? 'Lưu mật khẩu mới' : message ? 'Gửi lại liên kết' : 'Gửi liên kết đặt lại'}
            {!busy && <Icon name="arrow" />}
          </button>
        </form>}

      <div className="recovery-links">
        {!done && <a href="/tai-khoan"><Icon name="arrow" />Quay lại đăng nhập</a>}
        {reset && error && <a href="/quen-mat-khau">Yêu cầu liên kết mới</a>}
        <a href="/ho-tro">Cần trợ giúp?</a>
      </div>
    </div>
  </section>
}
