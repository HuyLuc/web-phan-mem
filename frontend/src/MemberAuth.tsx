import { useState } from 'react'
import { Icon } from './Novix'
import './member-auth.css'

export function AuthIntro() {
  return <aside className="auth-intro">
    <div className="auth-art" aria-hidden="true" />
    <div>
      <p>Phần mềm của bạn.<br /><span>Một tài khoản NOVIX.</span></p>
      <small>Quản lý bản quyền, tải bộ cài và theo dõi đơn hàng ở cùng một nơi.</small>
    </div>
  </aside>
}

export function AuthHeading({ title, icon = 'user' }: { title: string; icon?: 'user' | 'shield' }) {
  return <header className="member-auth-heading">
    <span className="member-icon"><Icon name={icon} /></span>
    <div>
      <small>Tài khoản NOVIX</small>
      <h1>{title}</h1>
    </div>
  </header>
}

export function PasswordField({ mode }: { mode: 'login' | 'register' | 'reset' | 'confirm' }) {
  const confirm = mode === 'confirm'
  const id = confirm ? 'confirm-password' : 'member-password'
  const hint = mode === 'reset' || mode === 'register'
  const label = confirm ? 'Nhập lại mật khẩu mới' : mode === 'reset' ? 'Mật khẩu mới' : 'Mật khẩu'
  const [visible, setVisible] = useState(false)
  return <div className="auth-password">
    <div className="auth-password-heading">
      <label htmlFor={id}>{label}</label>
      {mode === 'login' && <a href="/quen-mat-khau">Quên mật khẩu?</a>}
    </div>
    <div className="auth-password-control">
      <input id={id} name={confirm ? 'confirm_password' : 'password'} type={visible ? 'text' : 'password'}
        autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? 1 : 10}
        maxLength={128} required placeholder="Nhập mật khẩu" aria-describedby={hint ? 'password-help' : undefined} />
      <button type="button" aria-label={(visible ? 'Ẩn ' : 'Hiện ') + (confirm ? 'mật khẩu xác nhận' : label.toLowerCase())}
        aria-controls={id} onClick={() => setVisible(value => !value)}>
        <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {visible && <path d="M3 3L21 21" />}
        </svg>
      </button>
    </div>
    {hint && <small id="password-help">Dùng ít nhất 10 ký tự.</small>}
  </div>
}
