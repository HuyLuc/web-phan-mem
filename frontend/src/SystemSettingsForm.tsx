import { useEffect, useState, type FormEvent } from 'react'

type Definition = { label: string; type: 'boolean' | 'integer' | 'string'; min?: number; max?: number }
const MAX_INT = 2147483647
const definitions: Record<string, Definition> = {
  vietqr_bank_id: { label: 'Ngân hàng nhận VietQR', type: 'string' },
  vietqr_account_no: { label: 'Số tài khoản nhận VietQR', type: 'string' },
  vietqr_account_name: { label: 'Tên chủ tài khoản', type: 'string' },
  offline_grace_days: { label: 'Số ngày dùng offline', type: 'integer', min: 1, max: MAX_INT },
  qr_expire_minutes: { label: 'Thời gian hết hạn QR (phút)', type: 'integer', min: 1, max: MAX_INT },
  support_email: { label: 'Email hỗ trợ', type: 'string' },
  support_contact_url: { label: 'Liên kết hỗ trợ', type: 'string' },
  maintenance_mode: { label: 'Chế độ bảo trì hệ thống', type: 'boolean' },
  min_deposit_vnd: { label: 'Hạn mức nạp tối thiểu (VNĐ)', type: 'integer', min: 1, max: MAX_INT },
  deposit_promo_enabled: { label: 'Khuyến mãi nạp ví: Kích hoạt', type: 'boolean' },
  deposit_promo_percent: { label: 'Khuyến mãi nạp ví: Tỷ lệ thưởng (%)', type: 'integer', min: 0, max: 100 },
  deposit_promo_min_vnd: { label: 'Khuyến mãi nạp ví: Mức nạp tối thiểu (VNĐ)', type: 'integer', min: 0, max: MAX_INT },
  deposit_promo_title: { label: 'Khuyến mãi nạp ví: Tiêu đề hiển thị', type: 'string' },
  affiliate_enabled: { label: 'Tiếp thị liên kết: Kích hoạt', type: 'boolean' },
  affiliate_commission_percent: { label: 'Tiếp thị liên kết: Tỷ lệ hoa hồng (%)', type: 'integer', min: 0, max: 100 },
}

function parseValue(key: string, draft: string): string | number | boolean {
  const definition = definitions[key]
  if (!definition) throw Error('Khóa cấu hình không được hỗ trợ.')
  if (definition.type === 'boolean') {
    if (draft === 'true') return true
    if (draft === 'false') return false
    throw Error('Vui lòng chọn Bật hoặc Tắt.')
  }
  if (definition.type === 'integer') {
    const text = draft.trim()
    const value = Number(text)
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(value) || value < definition.min! || value > definition.max!) {
      throw Error(`Giá trị phải là số nguyên từ ${definition.min} đến ${definition.max}; không để trống hoặc nhập số thập phân.`)
    }
    return value
  }
  // Giữ nguyên chuỗi: số tài khoản có số 0 đầu không phải là số tiền.
  if (Array.from(draft).length > 254) throw Error('Giá trị tối đa 254 ký tự.')
  if (key === 'support_email' && draft && (!draft.includes('@') || /\s/.test(draft))) throw Error('Email hỗ trợ không hợp lệ.')
  if (key === 'support_contact_url' && draft) {
    let url: URL
    try { url = new URL(draft) } catch { throw Error('Liên kết hỗ trợ phải là URL http hoặc https hợp lệ.') }
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) throw Error('Liên kết hỗ trợ phải là URL http hoặc https hợp lệ.')
  }
  return draft
}

type Value = string | number | boolean
export default function SystemSettingsForm({ settings, api, onSaved }: {
  settings: Record<string, unknown>
  api: (path: string, method: string, body: { value: Value }) => Promise<{ key: string; value: unknown }>
  onSaved: (key: string, value: Value) => void
}) {
  const [key, setKey] = useState('maintenance_mode')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const definition = definitions[key]
  useEffect(() => { setDraft(settings[key] === undefined ? '' : String(settings[key])) }, [settings, key])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError(''); setMessage('')
    let value: Value
    try { value = parseValue(key, draft) }
    catch (e) { setError((e as Error).message); return }
    setBusy(true)
    try {
      const saved = await api('settings/' + key, 'PUT', { value })
      if (saved?.key !== key || saved.value !== value) throw Error('Phản hồi lưu cấu hình không khớp. Vui lòng tải lại cấu hình để kiểm tra.')
      onSaved(key, value)
      setDraft(String(value))
      setMessage('Đã lưu cấu hình thành công.')
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  return <section className="account-card settings-editor">
    <h2 className="editor-title">Cấu hình hệ thống</h2>
    <form onSubmit={submit} noValidate aria-busy={busy} aria-label="Cấu hình tham số hệ thống">
      <fieldset disabled={busy} style={{ border: 0, padding: 0, minWidth: 0 }}>
        <label>Tham số<select name="setting_key" value={key} onChange={e => { setKey(e.target.value); setError(''); setMessage('') }}>{Object.entries(definitions).map(([name, item]) => <option key={name} value={name}>{item.label}</option>)}</select></label>
        <div className="setting-current"><span>Giá trị đang lưu</span>
          <output aria-label="Giá trị đang lưu">{settings[key] === undefined ? 'Chưa được khởi tạo' : JSON.stringify(settings[key])}</output>
        </div>
        <div className="setting-change">
          <label htmlFor="sys-val">Giá trị mới</label>
          {definition.type === 'boolean' ? <select id="sys-val" name="value" value={draft} aria-invalid={!!error} aria-describedby="setting-hint setting-error" onChange={e => setDraft(e.target.value)}><option value="">Chọn Bật / Tắt</option><option value="true">Bật</option><option value="false">Tắt</option></select> :
            <input id="sys-val" name="value" type="text" inputMode={definition.type === 'integer' ? 'numeric' : undefined} value={draft} aria-invalid={!!error} aria-describedby="setting-hint setting-error" onChange={e => setDraft(e.target.value)} />}
          <p id="setting-hint">{definition.type === 'integer' ? `Nhập số nguyên từ ${definition.min} đến ${definition.max}.` : definition.type === 'boolean' ? 'Chọn Bật hoặc Tắt rồi lưu để áp dụng.' : 'Tối đa 254 ký tự. Giữ nguyên số 0 đầu nếu có.'}</p>
        </div>
        <button className="btn-primary" type="submit" style={{ marginTop: 12 }}>{busy ? 'Đang lưu…' : 'Lưu cấu hình'}</button>
      </fieldset>
      {error && <p id="setting-error" role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </form>
  </section>
}
