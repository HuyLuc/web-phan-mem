import { useEffect, useState, type FormEvent } from 'react'

type Product = { id: string; slug: string; name: string; short_description: string; content_md: string; status: string; is_free: boolean }
type Plan = { id: string; code: string; name: string; price_vnd: number; duration_days: number | null; max_devices: number; is_active: boolean }
type Settings = Record<string, unknown>
type WebhookItem = {
  id: string
  provider: string
  external_tx_ref: string
  raw_payload: Record<string, unknown>
  match_status: string
  error_message: string | null
  processed_at: string
}

export default function AdminPanel({ token, renew }: { token: string; renew: () => Promise<string> }) {
  const [tab, setTab] = useState<'catalog' | 'webhooks' | 'settings'>('catalog')
  const [products, setProducts] = useState<Product[]>([])
  const [current, setCurrent] = useState('')
  const [plans, setPlans] = useState<Plan[]>([])
  const [planId, setPlanId] = useState('')
  const [settings, setSettings] = useState<Settings>({})
  const [key, setKey] = useState('maintenance_mode')
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([])
  const [manualLogId, setManualLogId] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const product = products.find(item => item.id === current)
  const plan = plans.find(item => item.id === planId)

  // Preview tab cho kiểm thử / chụp ảnh
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('tab') === 'webhooks') setTab('webhooks')
  }, [])

  async function api(path: string, method = 'GET', data?: object) {
    const send = (access: string) => fetch('/api/v1/admin/' + path, { method,
      headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' }, body: data && JSON.stringify(data) })
    let response = await send(token)
    if (response.status === 401) response = await send(await renew())
    const result = await response.json()
    if (!response.ok) throw Error(result.detail || 'Thao tác chưa thành công.')
    return result
  }

  async function loadWebhooks() {
    try {
      const items = await api('webhooks')
      setWebhooks(items)
    } catch (e) {
      setMessage((e as Error).message)
    }
  }

  useEffect(() => {
    Promise.all([api('products'), api('settings')]).then(([items, values]) => { setProducts(items); setSettings(values) })
      .catch(err => setMessage(err.message))
  }, [])

  useEffect(() => {
    if (tab === 'webhooks') loadWebhooks()
  }, [tab])

  useEffect(() => {
    let active = true
    setPlans([]); setPlanId('')
    if (current) api('products/' + current + '/plans').then(items => { if (active) setPlans(items) })
      .catch(err => { if (active) setMessage(err.message) })
    return () => { active = false }
  }, [current])

  async function save(event: FormEvent<HTMLFormElement>, action: (data: FormData) => Promise<void>) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setMessage('')
    try { await action(new FormData(event.currentTarget)); setMessage('Đã lưu thay đổi.') }
    catch (err) { setMessage((err as Error).message) }
    finally { setBusy(false) }
  }

  async function handleManualCredit(e: FormEvent<HTMLFormElement>, logId: string) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setMessage('')
    try {
      const form = new FormData(e.currentTarget)
      await api('webhooks/' + logId + '/manual-credit', 'POST', {
        user_email: form.get('user_email'),
        amount_vnd: Number(form.get('amount_vnd')),
        admin_note: form.get('admin_note'),
      })
      setMessage('Đã cộng ví thủ công thành công cho khách hàng.')
      setManualLogId('')
      loadWebhooks()
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="account-wrap" style={{ maxWidth: 960 }}>
      <div className="account-duo-card">
        <a className="back-link" href="/tai-khoan">← Quay lại trang cá nhân</a>
        <h1>Bảng quản trị cửa hàng 🦉</h1>
        
        <div className="admin-tabs-nav">
          <button className={`admin-tab-btn ${tab === 'catalog' ? 'active' : ''}`} onClick={() => setTab('catalog')}>
            Sản phẩm & Gói giá
          </button>
          <button className={`admin-tab-btn ${tab === 'webhooks' ? 'active' : ''}`} onClick={() => setTab('webhooks')}>
            Đối soát Webhook VietQR
          </button>
          <button className={`admin-tab-btn ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
            Cấu hình hệ thống
          </button>
        </div>

        {message && <div className="notice-box" role="status">{message}</div>}

        {tab === 'catalog' && (
          <>
            <h2 style={{ fontSize: 20, fontWeight: 900, color: 'var(--color-charcoal)', margin: '20px 0 12px' }}>
              Quản lý sản phẩm
            </h2>
            <label>
              Chọn sản phẩm cần chỉnh sửa:
              <select value={current} onChange={e => setCurrent(e.target.value)}>
                <option value="">+ Thêm sản phẩm mới</option>
                {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.slug})</option>)}
              </select>
            </label>

            <form key={current} onSubmit={e => save(e, async data => {
              const saved = await api(current ? 'products/' + current : 'products', current ? 'PUT' : 'POST',
                { ...Object.fromEntries(data), is_free: data.has('is_free') })
              setProducts(await api('products')); setCurrent(saved.id)
            })}>
              <label>Tên sản phẩm<input name="name" defaultValue={product?.name} required maxLength={200} /></label>
              <label>Đường dẫn tĩnh (slug)<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100} defaultValue={product?.slug} required /></label>
              <label>Mô tả ngắn<textarea name="short_description" defaultValue={product?.short_description} maxLength={2000} /></label>
              <label>Nội dung giới thiệu Markdown<textarea rows={6} name="content_md" defaultValue={product?.content_md} /></label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', margin: '8px 0' }}>
                <input type="checkbox" name="is_free" defaultChecked={product?.is_free ?? false} style={{ width: 20, height: 20 }} />
                <span style={{ fontSize: 14, fontWeight: 700 }}>Phần mềm miễn phí (cho phép tải trực tiếp bộ cài)</span>
              </label>
              <button className="btn-duo-green" style={{ width: 'fit-content' }} disabled={busy}>Lưu thông tin sản phẩm</button>
            </form>

            {current && !product?.is_free && (
              <>
                <h2 style={{ fontSize: 20, fontWeight: 900, color: 'var(--color-charcoal)', margin: '36px 0 12px' }}>
                  Gói bản quyền của sản phẩm
                </h2>
                <label>
                  Chọn gói giá:
                  <select value={planId} onChange={e => setPlanId(e.target.value)}>
                    <option value="">+ Thêm gói giá mới</option>
                    {plans.map(p => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
                  </select>
                </label>
                <form key={planId || 'new'} onSubmit={e => save(e, async data => {
                  const payload = {
                    code: data.get('code'),
                    name: data.get('name'),
                    price_vnd: Number(data.get('price_vnd')),
                    duration_days: data.get('duration_days') ? Number(data.get('duration_days')) : null,
                    max_devices: Number(data.get('max_devices')),
                    is_active: data.has('is_active'),
                  }
                  await api(planId ? `plans/${planId}` : `products/${current}/plans`, planId ? 'PUT' : 'POST', payload)
                  setPlans(await api(`products/${current}/plans`))
                })}>
                  <label>Mã gói (Code)<input name="code" defaultValue={plan?.code} required maxLength={50} /></label>
                  <label>Tên gói hiển thị<input name="name" defaultValue={plan?.name} required maxLength={100} /></label>
                  <label>Giá bán (VNĐ)<input type="number" name="price_vnd" defaultValue={plan?.price_vnd ?? 100000} min={0} required /></label>
                  <label>Thời hạn sử dụng (ngày, để trống nếu Vĩnh viễn)<input type="number" name="duration_days" defaultValue={plan?.duration_days ?? ''} min={1} /></label>
                  <label>Số thiết bị tối đa cho phép<input type="number" name="max_devices" defaultValue={plan?.max_devices ?? 1} min={1} required /></label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', margin: '8px 0' }}>
                    <input type="checkbox" name="is_active" defaultChecked={plan?.is_active ?? true} style={{ width: 20, height: 20 }} />
                    <span style={{ fontSize: 14, fontWeight: 700 }}>Đang mở bán</span>
                  </label>
                  <button className="btn-duo-green" style={{ width: 'fit-content' }} disabled={busy}>Lưu gói giá</button>
                </form>
              </>
            )}
          </>
        )}

        {tab === 'webhooks' && (
          <>
            <h2 style={{ fontSize: 20, fontWeight: 900, color: 'var(--color-charcoal)', margin: '20px 0 12px' }}>
              Lịch sử Đối soát Webhook Ngân hàng ⚡
            </h2>
            <div className="admin-table-container">
              <table className="modern-table">
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Cổng / Đơn vị</th>
                    <th>Mã giao dịch ngoài</th>
                    <th>Trạng thái khớp</th>
                    <th>Chi tiết lỗi</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {webhooks.length ? (
                    webhooks.map((w) => (
                      <tr key={w.id}>
                        <td>{new Date(w.processed_at).toLocaleString('vi-VN')}</td>
                        <td><strong>{w.provider}</strong></td>
                        <td><code>{w.external_tx_ref}</code></td>
                        <td>
                          <span className={`badge-status ${w.match_status.toLowerCase()}`}>
                            {w.match_status}
                          </span>
                        </td>
                        <td style={{ color: 'var(--color-pencil-gray)', fontSize: 13 }}>{w.error_message || '—'}</td>
                        <td>
                          {w.match_status !== 'MATCHED' && w.match_status !== 'DUPLICATE' && (
                            <button
                              className="btn-duo-blue"
                              style={{ fontSize: 11, padding: '4px 10px' }}
                              onClick={() => setManualLogId(manualLogId === w.id ? '' : w.id)}
                            >
                              {manualLogId === w.id ? 'Đóng' : 'Cộng ví'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: 32, color: 'var(--color-pencil-gray)' }}>
                        Chưa có lịch sử webhook nào được ghi nhận. 🦉
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {manualLogId && (
              <div style={{ background: '#fafafa', border: '2px solid var(--color-border)', borderRadius: 18, padding: 24, marginTop: 20 }}>
                <h3 style={{ margin: '0 0 14px', fontSize: 18, fontWeight: 800 }}>Cộng ví thủ công cho giao dịch #{manualLogId.slice(0, 8)}</h3>
                <form onSubmit={(e) => handleManualCredit(e, manualLogId)}>
                  <label>
                    Email người nhận:
                    <input type="email" name="user_email" placeholder="khachhang@example.com" required />
                  </label>
                  <label>
                    Số tiền thực tế cộng vào ví (VNĐ):
                    <input type="number" name="amount_vnd" min={1000} step={1000} placeholder="50000" required />
                  </label>
                  <label>
                    Ghi chú quản trị:
                    <textarea name="admin_note" rows={2} placeholder="Khách chuyển lệch số tiền, đối soát qua sao kê..." required />
                  </label>
                  <button className="btn-duo-green" style={{ width: 'fit-content', marginTop: 12 }} disabled={busy}>Xác nhận cộng tiền vào ví</button>
                </form>
              </div>
            )}
          </>
        )}

        {tab === 'settings' && (
          <>
            <h2 style={{ fontSize: 20, fontWeight: 900, color: 'var(--color-charcoal)', margin: '20px 0 12px' }}>
              Cấu hình hệ thống ⚙️
            </h2>
            <label>
              Tên tham số:
              <select value={key} onChange={e => setKey(e.target.value)}>
                {Object.keys(settings).length ? (
                  Object.keys(settings).map(k => <option key={k} value={k}>{k}</option>)
                ) : (
                  <option value="maintenance_mode">maintenance_mode</option>
                )}
              </select>
            </label>
            <form key={key} onSubmit={e => save(e, async data => {
              const val = data.get('value') as string
              let parsed: unknown = val
              try { parsed = JSON.parse(val) } catch {}
              await api('settings/' + key, 'PUT', { value: parsed })
              setSettings(await api('settings'))
            })}>
              <label>
                Giá trị:
                <textarea rows={4} name="value" defaultValue={typeof settings[key] === 'object' ? JSON.stringify(settings[key], null, 2) : String(settings[key] ?? '')} />
              </label>
              <button className="btn-duo-green" style={{ width: 'fit-content' }} disabled={busy}>Cập nhật cấu hình</button>
            </form>
          </>
        )}
      </div>
    </section>
  )
}
