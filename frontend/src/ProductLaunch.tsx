import { useEffect, useState, type FormEvent } from 'react'
import { money, platformName, type Installer, type Plan } from './catalog'
import type { MemberRequest } from './customerApi'

type Price = Plan & { code: string; is_active: boolean }
type Props = {
  product: { id: string; is_free: boolean; status: string; content_md: string }
  api: MemberRequest
  openReleases: () => void
}

export default function ProductLaunch({ product, api, openReleases }: Props) {
  const [data, setData] = useState<{ plans: Price[]; installers: Installer[] } | null>(null)
  const [editing, setEditing] = useState<Price | null>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const base = 'products/' + product.id

  useEffect(() => {
    let active = true
    Promise.all([api(base + '/plans'), api(base + '/installers')]).then(([plans, installers]) => {
      if (active) setData({ plans, installers })
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [base, attempt])

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!data || busy) return
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      const saved: Price = await api(editing ? 'plans/' + editing.id : base + '/plans', editing ? 'PUT' : 'POST', {
        code: form.get('code'), name: String(form.get('name')).trim(), price_vnd: Number(form.get('price')),
        duration_days: form.get('days') ? Number(form.get('days')) : null,
        max_devices: Number(form.get('devices')), is_active: form.has('active'),
      })
      const plans = [...data.plans.filter(item => item.id !== saved.id), saved].sort((a, b) => a.price_vnd - b.price_vnd)
      setData({ ...data, plans })
      setEditing(undefined)
    } catch (err) { setError((err as Error).message) }
    finally { setBusy(false) }
  }

  if (!data) return <div className="customer-panel" role="status">{error ? <>{error}
    <button className="btn-secondary" onClick={() => { setError(''); setAttempt(x => x + 1) }}>Thử lại</button>
  </> : 'Đang kiểm tra thông tin phát hành…'}</div>

  const checks = [
    { done: !!product.content_md.trim(), label: 'Nội dung giới thiệu' },
    { done: data.installers.length > 0, label: 'Bộ cài đã phát hành' },
    ...product.is_free ? [] : [{ done: data.plans.some(item => item.is_active), label: 'Gói giá đang bật' }],
    { done: product.status === 'published', label: 'Công khai sản phẩm' },
  ]
  return <section className="customer-panel launch-panel">
    <h2>Chuẩn bị phát hành · {checks.filter(item => item.done).length}/{checks.length}</h2>
    <ul>{checks.map(item => <li key={item.label}>
      <strong aria-label={item.done ? 'Đã có' : 'Còn thiếu'}>{item.done ? '✓' : '○'}</strong> {item.label}
    </li>)}</ul>
    {data.installers.map(item => <small key={item.platform}>{platformName(item.platform)} · v{item.version}</small>)}
    <p>{data.installers.length ? 'Hãy tải thử và cài đặt trên máy sạch trước khi công khai.' : 'Cần ít nhất một bộ cài đã phát hành để khách có thể tải hoặc thanh toán.'}</p>
    <button type="button" className="btn-secondary" onClick={openReleases} disabled={busy}>Quản lý bộ cài →</button>
    {!product.is_free && <>
      <h3>Gói bản quyền</h3>
      {data.plans.map(item => <div className="launch-price" key={item.id}>
        <div><b>{item.name} · {money.format(item.price_vnd)}</b>
          <small>{item.duration_days ? item.duration_days + ' ngày' : 'Vĩnh viễn'} · {item.max_devices} thiết bị · {item.is_active ? 'Đang bật' : 'Đã tắt'}</small>
        </div>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setError(''); setEditing(item) }}>Sửa gói</button>
      </div>)}
      {editing === undefined ? <button className="btn-primary" onClick={() => setEditing(null)}>Thêm gói giá</button> :
        <form key={editing?.id ?? 'new'} className="customer-form" onSubmit={save}>
          <label>Tên gói<input name="name" required maxLength={100} pattern=".*\S.*" defaultValue={editing?.name} /></label>
          <label>Mã gói<input name="code" required maxLength={50} pattern="[a-z0-9_\-]+" placeholder="vi-du-30-ngay" defaultValue={editing?.code} /></label>
          <label>Giá (đồng)<input type="number" name="price" required min="0" max="1000000000000" defaultValue={editing?.price_vnd} /></label>
          <label>Thời hạn (ngày)<input type="number" name="days" min="1" max="36500" placeholder="Để trống nếu vĩnh viễn" defaultValue={editing?.duration_days ?? ''} /></label>
          <label>Số thiết bị<input type="number" name="devices" required min="1" max="10000" defaultValue={editing?.max_devices ?? 1} /></label>
          <label className="customer-checkbox"><input type="checkbox" name="active" defaultChecked={editing?.is_active ?? true} /> Bật gói</label>
          {error && <p role="alert">{error}</p>}
          <div className="customer-row"><button className="btn-primary" disabled={busy}>Lưu gói</button>
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setEditing(undefined); setError('') }}>Hủy</button></div>
        </form>}
    </>}
  </section>
}
