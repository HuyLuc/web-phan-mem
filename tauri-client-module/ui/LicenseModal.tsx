import { useEffect, useRef, useState } from 'react'

export type LicenseInfo = {
  license_key: string; product_slug: string; plan_code: string; hwid: string
  device_name: string; issued_at: number; expires_at: number | null; offline_grace_until: number
}
type Verification = { is_valid: boolean; payload: LicenseInfo | null; error_message: string | null }
// Host phải xác minh bằng khóa công khai được ghim trong binary; không tin payload từ localStorage.
export type LicenseHost = {
  getHardwareId: () => Promise<string>
  verifyToken: (token: string) => Promise<Verification>
  readToken: () => Promise<string | null>
  saveToken: (token: string | null) => Promise<void>
}
type Props = { isOpen: boolean; onClose: () => void; serverUrl: string; productSlug: string
  host: LicenseHost; onLicenseActive?: (info: LicenseInfo | null) => void }

export default function LicenseModal({ isOpen, onClose, serverUrl, productSlug, host, onLicenseActive }: Props) {
  const [key, setKey] = useState('')
  const [license, setLicense] = useState<LicenseInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const verified = useRef<LicenseInfo | null>(null)
  const callbacks = useRef(onLicenseActive)
  callbacks.current = onLicenseActive

  useEffect(() => {
    if (isOpen) dialog.current?.showModal()
    else dialog.current?.close()
  }, [isOpen])

  useEffect(() => {
    let active = true
    host.readToken().then(async token => {
      if (!token) return
      const state = await host.verifyToken(token)
      if (!active) return
      if (state.payload?.product_slug !== productSlug) throw Error('Chứng chỉ thuộc sản phẩm khác.')
      setLicense(state.payload)
      if (!state.is_valid) { setMessage(state.error_message || 'Cần kết nối Internet để xác thực định kỳ bản quyền.'); callbacks.current?.(null); return }
      verified.current = state.payload
      callbacks.current?.(state.payload)
    }).catch(e => { if (active) setMessage(String(e)) })
    return () => { active = false }
  }, [host, productSlug])

  async function request(action: 'activate' | 'validate' | 'deactivate') {
    if (busy) return
    if (action === 'deactivate' && !window.confirm('Gỡ bản quyền máy này để chuyển sang thiết bị khác?')) return
    setBusy(true); setMessage('')
    try {
      const hwid = await host.getHardwareId()
      const response = await fetch(serverUrl.replace(/\/$/, '') + '/api/v1/licenses/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ license_key: license?.license_key || key.trim(), hwid,
          device_name: 'Desktop App', app_version: '1.0.0' }),
      })
      const data = await response.json()
      if (!response.ok) {
        if (action === 'validate' && [403, 404].includes(response.status)) { verified.current = null; callbacks.current?.(null) }
        throw Error(typeof data.detail === 'string' ? data.detail : data.detail?.message || 'Không thể xác thực bản quyền.')
      }
      if (action === 'deactivate') {
        // Chỉ xóa sau khi server xác nhận thành công.
        await host.saveToken(null); setLicense(null); setKey(''); verified.current = null; callbacks.current?.(null)
        setMessage('Đã gỡ kích hoạt máy này.'); return
      }
      if (typeof data.signed_token !== 'string') throw Error('Server chưa trả chứng chỉ hợp lệ.')
      const state = await host.verifyToken(data.signed_token)
      if (!state.is_valid || state.payload?.product_slug !== productSlug || state.payload.hwid !== hwid) throw Error(state.error_message || 'Chứng chỉ không khớp sản phẩm hoặc thiết bị.')
      await host.saveToken(data.signed_token)
      verified.current = state.payload; setLicense(state.payload); callbacks.current?.(state.payload)
      setMessage('Xác thực bản quyền thành công.')
    } catch (e) { setMessage((e as Error).message + ' Nếu mất mạng, kết nối lại rồi thử lại.') }
    finally { setBusy(false) }
  }

  return <dialog ref={dialog} onCancel={e => { e.preventDefault(); if (!busy) onClose() }} aria-labelledby="license-title" style={{ maxWidth: 480, width: 'calc(100% - 32px)', borderRadius: 12, padding: 24 }}>
    <h2 id="license-title">Quản lý bản quyền</h2>
    {message && <p role="status">{message}</p>}
    {license ? <div>
      <p>Gói: {license.plan_code}</p>
      <p>Hạn dùng: {license.expires_at === null ? 'Vĩnh viễn' : new Date(license.expires_at * 1000).toLocaleString('vi-VN')}</p>
      <p>Hạn offline: {new Date(license.offline_grace_until * 1000).toLocaleString('vi-VN')}</p>
      <button disabled={busy} onClick={() => request('validate')}>Thử kết nối lại</button>
      <button disabled={busy} onClick={() => request('deactivate')}>Gỡ kích hoạt máy này</button>
    </div> : <form onSubmit={e => { e.preventDefault(); void request('activate') }}>
      <label htmlFor="license-key">License Key</label>
      <input id="license-key" value={key} onChange={e => setKey(e.target.value)} required minLength={10} disabled={busy} />
      <button disabled={busy || !key.trim()}>Kích hoạt</button>
    </form>}
    <button disabled={busy} onClick={onClose}>Đóng</button>
  </dialog>
}
