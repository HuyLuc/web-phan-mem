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
    try { await action(new FormData(event.currentTarget)); setMessage('Đã lưu thay đổi thành công.') }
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
    <div className="admin-container">
      <div className="admin-header">
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: 'var(--color-midnight-ink)', margin: 0 }}>
            Quản trị hệ thống · Dub Console
          </h1>
          <p style={{ fontSize: 13, color: 'var(--color-fog)', margin: '4px 0 0' }}>
            Quản lý danh mục sản phẩm, cấu hình giá và đối soát webhook ngân hàng.
          </p>
        </div>
        <a className="btn-secondary" href="/">
          ← Trở về Storefront
        </a>
      </div>

      <div className="admin-tabs">
        <button className={`admin-tab ${tab === 'catalog' ? 'active' : ''}`} onClick={() => setTab('catalog')}>
          Danh mục sản phẩm
        </button>
        <button className={`admin-tab ${tab === 'webhooks' ? 'active' : ''}`} onClick={() => setTab('webhooks')}>
          Đối soát Webhook VietQR
        </button>
        <button className={`admin-tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
          Cấu hình hệ thống
        </button>
      </div>

      {message && <div style={{ color: '#166534', background: '#dcfce7', border: '1px solid #bbf7d0', padding: 10, borderRadius: 6, marginBottom: 16, fontSize: 13 }}>{message}</div>}

      {tab === 'catalog' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div className="account-card" style={{ padding: 24 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 16px' }}>
              {product ? 'Chỉnh sửa: ' + product.name : 'Thêm phần mềm mới'}
            </h2>
            <form onSubmit={e => save(e, async form => {
              const body = Object.fromEntries(form)
              const saved = await api(product ? 'products/' + product.id : 'products', product ? 'PUT' : 'POST', {
                ...body, is_free: form.get('is_free') === 'on'
              })
              setProducts(cur => product ? cur.map(p => p.id === saved.id ? saved : p) : [saved, ...cur])
              setCurrent(saved.id)
            })}>
              <label>Tên phần mềm <input name="name" defaultValue={product?.name ?? ''} required /></label>
              <label>Đường dẫn tĩnh (Slug) <input name="slug" defaultValue={product?.slug ?? ''} required /></label>
              <label>Mô tả ngắn gọn <textarea name="short_description" rows={2} defaultValue={product?.short_description ?? ''} required /></label>
              <label>Nội dung chi tiết (Markdown) <textarea name="content_md" rows={4} defaultValue={product?.content_md ?? ''} /></label>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer' }}>
                  <input type="checkbox" name="is_free" defaultChecked={product?.is_free ?? false} />
                  <span>Phần mềm miễn phí</span>
                </label>
                <select name="status" defaultValue={product?.status ?? 'active'}>
                  <option value="active">Đang kích hoạt</option>
                  <option value="draft">Bản nháp</option>
                  <option value="archived">Lưu trữ</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button className="btn-primary" disabled={busy}>Lưu thông tin</button>
                {product && <button type="button" className="btn-secondary" onClick={() => setCurrent('')}>Hủy chọn</button>}
              </div>
            </form>
          </div>

          <div>
            <h3 style={{ fontSize: 14, fontWeight: 600, margin: '0 0 12px' }}>Danh sách sản phẩm hiện có</h3>
            <div className="tx-table-wrap">
              <table className="tx-table">
                <thead>
                  <tr>
                    <th>Tên ứng dụng</th>
                    <th>Loại</th>
                    <th>Trạng thái</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map(p => (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 500 }}>{p.name}</td>
                      <td>
                        <span className={`feature-pill ${p.is_free ? 'mint' : 'blue'}`} style={{ padding: '2px 8px', fontSize: 11 }}>
                          {p.is_free ? 'Miễn phí' : 'Bản quyền'}
                        </span>
                      </td>
                      <td style={{ color: 'var(--color-fog)' }}>{p.status}</td>
                      <td>
                        <button className="btn-secondary" style={{ fontSize: 11, padding: '3px 8px' }} onClick={() => setCurrent(p.id)}>
                          Sửa
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : tab === 'webhooks' ? (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Nhật ký Webhook thanh toán VietQR</h2>
            <button className="btn-secondary" onClick={loadWebhooks}>Làm mới ↻</button>
          </div>

          <div className="tx-table-wrap">
            <table className="tx-table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Cổng TT</th>
                  <th>Mã GD Đối tác</th>
                  <th>Trạng thái đối soát</th>
                  <th>Ghi chú / Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {webhooks.length > 0 ? (
                  webhooks.map(wh => (
                    <tr key={wh.id}>
                      <td style={{ color: 'var(--color-fog)' }}>{new Date(wh.processed_at).toLocaleString('vi-VN')}</td>
                      <td><span className="os-pill">{wh.provider}</span></td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{wh.external_tx_ref}</td>
                      <td>
                        <span className={`feature-pill ${wh.match_status === 'MATCHED' ? 'mint' : wh.match_status === 'PENDING' ? 'tangerine' : 'blue'}`} style={{ padding: '2px 8px', fontSize: 11 }}>
                          {wh.match_status}
                        </span>
                      </td>
                      <td>
                        {wh.match_status !== 'MATCHED' && wh.match_status !== 'MANUAL_RESOLVED' ? (
                          <button
                            className="btn-primary"
                            style={{ fontSize: 11, padding: '4px 8px' }}
                            onClick={() => setManualLogId(wh.id)}
                          >
                            Cộng ví thủ công
                          </button>
                        ) : (
                          <span style={{ color: 'var(--color-mint-text)', fontSize: 12 }}>✓ Đã xử lý</span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: 24, color: 'var(--color-fog)' }}>
                      Chưa có nhật ký giao dịch webhook nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {manualLogId && (
            <div className="qr-modal-backdrop">
              <div className="qr-modal-container">
                <div className="qr-modal-head">
                  <h3 className="qr-modal-title">Cộng ví thủ công cho giao dịch</h3>
                  <button className="btn-ghost" onClick={() => setManualLogId('')}>✕</button>
                </div>
                <form onSubmit={e => handleManualCredit(e, manualLogId)} style={{ display: 'grid', gap: 14 }}>
                  <label>
                    Email khách hàng
                    <input name="user_email" type="email" required placeholder="khachhang@example.com" />
                  </label>
                  <label>
                    Số tiền cần cộng (VNĐ)
                    <input name="amount_vnd" type="number" required placeholder="50000" />
                  </label>
                  <label>
                    Ghi chú đối soát
                    <textarea name="admin_note" rows={2} placeholder="Khớp lệnh thủ công theo sao kê ngân hàng..." />
                  </label>
                  <button className="btn-primary" disabled={busy} style={{ width: '100%', justifyContent: 'center' }}>
                    Xác nhận cộng ví ngay
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="account-card" style={{ maxWidth: 540 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 16px' }}>Cấu hình tham số hệ thống</h2>
          <form onSubmit={e => save(e, async () => {
            const val = (document.getElementById('sys-val') as HTMLInputElement).value
            await api('settings/' + key, 'PUT', { value: val })
            setSettings(cur => ({ ...cur, [key]: val }))
          })}>
            <label>
              Tham số
              <select value={key} onChange={e => setKey(e.target.value)}>
                <option value="maintenance_mode">Chế độ bảo trì hệ thống</option>
                <option value="min_deposit_vnd">Hạn mức nạp tối thiểu</option>
                <option value="vietqr_template">Mẫu giao diện VietQR</option>
              </select>
            </label>
            <label>
              Giá trị
              <input id="sys-val" defaultValue={String(settings[key] ?? '')} required />
            </label>
            <button className="btn-primary" style={{ marginTop: 12 }}>Lưu cấu hình</button>
          </form>
        </div>
      )}
    </div>
  )
}
