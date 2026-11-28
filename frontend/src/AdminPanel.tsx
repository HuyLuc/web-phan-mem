import { useEffect, useState, type FormEvent } from 'react'

type Product = { id: string; slug: string; name: string; short_description: string; content_md: string; status: string; is_free: boolean }
type Plan = { id: string; code: string; name: string; price_vnd: number; duration_days: number | null; max_devices: number; is_active: boolean }
type Settings = Record<string, unknown>

export default function AdminPanel({ token, renew }: { token: string; renew: () => Promise<string> }) {
  const [products, setProducts] = useState<Product[]>([])
  const [current, setCurrent] = useState('')
  const [plans, setPlans] = useState<Plan[]>([])
  const [planId, setPlanId] = useState('')
  const [settings, setSettings] = useState<Settings>({})
  const [key, setKey] = useState('maintenance_mode')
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
  useEffect(() => {
    Promise.all([api('products'), api('settings')]).then(([items, values]) => { setProducts(items); setSettings(values) })
      .catch(err => setMessage(err.message))
  }, [])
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
  return <section className="account-wrap management">
    <a href="/tai-khoan">← Tài khoản</a><h1>Quản trị cửa hàng</h1>
    <p role="status">{message}</p>
    <h2>Sản phẩm</h2>
    <label>Chọn sản phẩm<select value={current} onChange={e => setCurrent(e.target.value)}>
      <option value="">Tạo sản phẩm</option>{products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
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
      <label><input type="checkbox" name="is_free" defaultChecked={product?.is_free} /> Miễn phí</label>
      <button disabled={busy}>Lưu sản phẩm</button>
    </form>
    {product && <><h2>Gói giá của {product.name}</h2>
      <label>Chọn gói<select value={planId} onChange={e => setPlanId(e.target.value)}>
        <option value="">Tạo gói giá</option>{plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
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
      </form></>}
    <h2>Cấu hình hệ thống</h2>
    <form onSubmit={e => save(e, async data => {
      const value = JSON.parse(String(data.get('value')))
      await api('settings/' + encodeURIComponent(key), 'PUT', { value }); setSettings({ ...settings, [key]: value })
    })}>
      <label>Tham số<select value={key} onChange={e => setKey(e.target.value)}>{Object.keys(settings).map(k => <option key={k}>{k}</option>)}</select></label>
      <label>Giá trị JSON<input key={key + JSON.stringify(settings[key])} name="value" defaultValue={JSON.stringify(settings[key])} required /></label>
      <button disabled={busy || !Object.keys(settings).length}>Lưu cấu hình</button>
    </form>
  </section>
}
