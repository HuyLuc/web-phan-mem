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

  return <section className="account-wrap management">
    <a href="/tai-khoan">← Quay lại trang cá nhân</a>
    <h1>Quản trị cửa hàng</h1>
    <div className="admin-tabs">
      <button className={tab === 'catalog' ? 'active' : ''} onClick={() => setTab('catalog')}>Sản phẩm & Gói</button>
      <button className={tab === 'webhooks' ? 'active' : ''} onClick={() => setTab('webhooks')}>Đối soát Webhook VietQR</button>
      <button className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>Cấu hình hệ thống</button>
    </div>
    {message && <p className="notice" role="status">{message}</p>}

    {tab === 'catalog' && <>
      <h2>Sản phẩm</h2>
      <label>Chọn sản phẩm<select value={current} onChange={e => setCurrent(e.target.value)}>
        <option value="">+ Tạo sản phẩm mới</option>{products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>
      <form key={current} onSubmit={e => save(e, async data => {
        const saved = await api(current ? 'products/' + current : 'products', current ? 'PUT' : 'POST',
          { ...Object.fromEntries(data), is_free: data.has('is_free') })
        setProducts(await api('products')); setCurrent(saved.id)
      })}>
        <label>Tên sản phẩm<input name="name" defaultValue={product?.name} required maxLength={200} /></label>
        <label>Đường dẫn ngắn<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100} defaultValue={product?.slug} required /></label>
        <label>Mô tả ngắn<textarea name="short_description" defaultValue={product?.short_description} maxLength={2000} /></label>
        <label>Nội dung Markdown<textarea rows={6} name="content_md" defaultValue={product?.content_md} /></label>
        <label>Trạng thái<select name="status" defaultValue={product?.status || 'draft'}><option value="draft">Bản nháp</option><option value="published">Công khai</option><option value="archived">Lưu trữ</option></select></label>
        <label><input type="checkbox" name="is_free" defaultChecked={product?.is_free} /> Miễn phí tải thẳng</label>
        <button disabled={busy}>Lưu sản phẩm</button>
      </form>
      {product && <>
        <h2>Gói giá của {product.name}</h2>
        <label>Chọn gói<select value={planId} onChange={e => setPlanId(e.target.value)}>
          <option value="">+ Tạo gói giá mới</option>{plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <form key={current + planId} onSubmit={e => save(e, async data => {
          const fields = Object.fromEntries(data)
          const saved = await api(planId ? 'plans/' + planId : 'products/' + current + '/plans', planId ? 'PUT' : 'POST',
            { ...fields, price_vnd: Number(fields.price_vnd), duration_days: fields.duration_days ? Number(fields.duration_days) : null,
              max_devices: Number(fields.max_devices), is_active: data.has('is_active') })
          setPlans(await api('products/' + current + '/plans')); setPlanId(saved.id)
        })}>
          <label>Tên gói<input required name="name" defaultValue={plan?.name} /></label>
          <label>Mã gói<input required name="code" defaultValue={plan?.code} /></label>
          <label>Giá VNĐ<input required type="number" min={0} name="price_vnd" defaultValue={plan?.price_vnd} /></label>
          <label>Số ngày (để trống nếu vĩnh viễn)<input type="number" min={1} name="duration_days" defaultValue={plan?.duration_days ?? ''} /></label>
          <label>Số máy tối đa<input required type="number" min={1} name="max_devices" defaultValue={plan?.max_devices ?? 1} /></label>
          <label><input type="checkbox" name="is_active" defaultChecked={plan?.is_active ?? true} /> Đang bán</label>
          <button disabled={busy}>Lưu gói giá</button>
        </form>
      </>}
    </>}

    {tab === 'webhooks' && <>
      <h2>Nhật ký Webhook Ngân hàng ({webhooks.length})</h2>
      <button className="text-action" onClick={loadWebhooks}>Làm mới dữ liệu ↻</button>
      <div className="webhook-table-wrap">
        {webhooks.length === 0 ? <p>Chưa có giao dịch webhook nào.</p> : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Mã giao dịch</th>
                <th>Trạng thái</th>
                <th>Ghi chú / Lỗi</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {webhooks.map(log => (
                <tr key={log.id}>
                  <td><small>{new Date(log.processed_at).toLocaleString('vi-VN')}</small></td>
                  <td><code>{log.external_tx_ref}</code></td>
                  <td><span className={'status-badge ' + log.match_status.toLowerCase()}>{log.match_status}</span></td>
                  <td><small>{log.error_message || 'Khớp hợp lệ'}</small></td>
                  <td>
                    {log.match_status === 'UNMATCHED' && (
                      <button className="small-action" onClick={() => setManualLogId(manualLogId === log.id ? '' : log.id)}>
                        {manualLogId === log.id ? 'Đóng' : 'Cộng ví tay'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {manualLogId && (
        <div className="manual-credit-box">
          <h3>Cộng ví thủ công cho giao dịch {webhooks.find(w => w.id === manualLogId)?.external_tx_ref}</h3>
          <form onSubmit={e => handleManualCredit(e, manualLogId)}>
            <label>Email khách hàng<input type="email" name="user_email" required placeholder="khach@example.com" /></label>
            <label>Số tiền thực nhận (VNĐ)<input type="number" name="amount_vnd" min={1000} required placeholder="50000" /></label>
            <label>Lý do / Ghi chú đối soát<input name="admin_note" required placeholder="Khách ghi sai mã NAP, đã xác nhận qua sao kê" /></label>
            <button disabled={busy}>Xác nhận cộng tiền vào ví</button>
          </form>
        </div>
      )}
    </>}

    {tab === 'settings' && <>
      <h2>Cấu hình hệ thống động</h2>
      <form onSubmit={e => save(e, async data => {
        const value = JSON.parse(String(data.get('value')))
        await api('settings/' + encodeURIComponent(key), 'PUT', { value }); setSettings({ ...settings, [key]: value })
      })}>
        <label>Tham số<select value={key} onChange={e => setKey(e.target.value)}>{Object.keys(settings).map(k => <option key={k}>{k}</option>)}</select></label>
        <label>Giá trị JSON<input key={key + JSON.stringify(settings[key])} name="value" defaultValue={JSON.stringify(settings[key])} required /></label>
        <button disabled={busy || !Object.keys(settings).length}>Lưu cấu hình</button>
      </form>
    </>}
  </section>
}
