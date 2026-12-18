import { notify } from './Feedback'
import { confirmAdmin as confirmAction } from './AdminDialog'
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { getSessionAccessToken, getSessionUser, refresh, subscribeSession } from './session'
import { money, type Plan } from './catalog'
import './shopping.css'

export type Item = { id: string; product: string; name: string; plan: string; price: number; due: number; devices: number; days: number | null }
export type Offer = { id: string; kind: 'trial' | 'sale' | 'combo'; title: string; percent: number; days: number
  starts_at: string; ends_at: string; enabled: boolean; items: Item[] }
export const timeVN = (value: string) => new Date(value).toLocaleString('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
})
export const duration = (days: number | null) => days === null ? 'Vĩnh viễn' : days + ' ngày'
export const offerPrice = (offer: Offer) => offer.items.reduce((sum, item) => sum + item.due, 0)
export async function shop(path: string, method = 'GET', body?: object) {
  const send = (token: string) => fetch('/api/v1/shop/' + path, { method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  let res = await send(getSessionAccessToken() || (await refresh()).access_token)
  if (res.status === 401) res = await send((await refresh()).access_token)
  const data = await res.json()
  if (!res.ok) throw Error(typeof data.detail === 'string' ? data.detail : data.detail?.message || 'Chưa thể thực hiện. Vui lòng thử lại.')
  return data
}

type Favorite = { id: string; name: string; slug: string }
const Saved = createContext<{ items: Favorite[]; update: (items: Favorite[]) => void; error: string; loading: boolean } | null>(null)
export function Favorites({ children }: { children: ReactNode }) {
  const email = useSyncExternalStore(subscribeSession, getSessionUser)?.email
  const [items, update] = useState<Favorite[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    let live = true
    update([]); setError('')
    if (email) {
      setLoading(true)
      shop('favorites').then(rows => { if (live) update(rows) }).catch(e => { if (live) setError(e.message) })
        .finally(() => { if (live) setLoading(false) })
    }
    return () => { live = false }
  }, [email])
  return <Saved.Provider value={{ items, update, error, loading }}>{children}</Saved.Provider>
}

export function Heart({ product }: { product: Favorite }) {
  const saved = useContext(Saved)!
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const active = saved.items.some(item => item.id === product.id)
  async function toggle() {
    if (!getSessionUser()) {
      location.assign('/tai-khoan?return_url=' + encodeURIComponent('/san-pham/' + product.slug))
      return
    }
    setBusy(true); setError('')
    try {
      await shop('favorites/' + product.id, active ? 'DELETE' : 'PUT')
      saved.update(await shop('favorites'))
      notify(active ? 'Đã bỏ khỏi danh sách yêu thích.' : 'Đã lưu vào danh sách yêu thích.')
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  return <span className="nv-heart"><button type="button" disabled={busy || saved.loading} onClick={toggle}
    aria-label={'Yêu thích ' + product.name} aria-pressed={active}>
    <span aria-hidden="true">{active ? '♥' : '♡'}</span> {active ? 'Đã lưu' : 'Yêu thích'}</button>
    {error && <small role="alert">{error}</small>}</span>
}

export function SavedList() {
  const saved = useContext(Saved)!
  return <details id="yeu-thich" className="nv-saved" open={location.hash === '#yeu-thich'}>
    <summary>Phần mềm yêu thích ({saved.items.length})</summary>
    {saved.error ? <p role="alert">{saved.error}</p> : saved.loading ? <p>Đang tải…</p>
      : !saved.items.length ? <p>Bấm ♡ trên sản phẩm để lưu vào đây.</p>
      : saved.items.map(item => <div key={item.id}><a href={'/san-pham/' + encodeURIComponent(item.slug)}>{item.name}</a>
        <Heart product={item} /></div>)}
  </details>
}

export function Compare({ plans, current, pick }: { plans: Plan[]; current: string; pick: (id: string) => void }) {
  if (plans.length < 2) return null
  return <section className="nv-compare">
    <h2>So sánh gói bản quyền</h2>
    <div className="nv-compare-grid">{plans.map(plan => <article key={plan.id} className={current === plan.id ? 'chosen' : ''}>
      <h3>{plan.name}</h3>
      <strong>{money.format(plan.price_vnd)}</strong>
      <dl><dt>Thời hạn</dt><dd>{duration(plan.duration_days)}</dd>
        <dt>Thiết bị</dt><dd>{plan.max_devices} máy</dd>
        <dt>Mỗi ngày</dt><dd>{plan.duration_days ? '≈ ' + money.format(Math.round(plan.price_vnd / plan.duration_days)) : 'Trả một lần'}</dd></dl>
      <button className="btn-secondary" aria-pressed={current === plan.id} onClick={() => {
        pick(plan.id); document.getElementById('buy')?.focus()
      }}>{current === plan.id ? 'Đang chọn' : 'Chọn gói'}</button>
    </article>)}</div>
  </section>
}

export function useOffers(id?: string) {
  const [data, setData] = useState<{ offers: Offer[]; qr: boolean }>({ offers: [], qr: false })
  const [error, setError] = useState('')
  useEffect(() => {
    if (!id) return
    let live = true
    async function load() {
      try {
        const res = await fetch('/api/v1/shop/offers/' + id)
        if (!res.ok) throw Error()
        const result = await res.json()
        if (live) { setData(result); setError('') }
      } catch { if (live) setError('Chưa tải được ưu đãi. Hãy tải lại trang trước khi mua.') }
    }
    void load()
    const timer = window.setInterval(load, 60000)
    return () => { live = false; clearInterval(timer) }
  }, [id])
  return { ...data, error }
}

export function Programs({ offers, selected, choose }: { offers: Offer[]; selected?: string; choose: (key: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function claim(id: string) {
    if (!getSessionUser()) {
      location.assign('/tai-khoan?return_url=' + encodeURIComponent(location.pathname)); return
    }
    if (!await confirmAction('Bắt đầu dùng thử', 'Mỗi tài khoản chỉ được dùng thử phần mềm này một lần. Thời gian dùng thử bắt đầu ngay khi xác nhận.')) return
    setBusy(true); setError('')
    try {
      await shop('trials/' + id, 'POST')
      location.assign('/tai-khoan?tab=licenses')
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  if (!offers.length) return null
  return <section className="nv-programs"><h3>Ưu đãi đang mở</h3>
    {offers.map(o => <article key={o.id} className={selected === o.id ? 'chosen' : ''}>
      <small>{o.kind === 'trial' ? 'DÙNG THỬ' : (o.kind === 'combo' ? 'COMBO' : 'GIẢM GIÁ') + ' · −' + o.percent + '%'}</small>
      <strong>{o.title}</strong>
      {o.kind === 'trial' ? <p>{o.items[0].plan} · {o.days} ngày · 1 máy · Không tự gia hạn</p>
        : o.items.map(item => <p key={item.id}>{item.name} · {item.plan} · {duration(item.days)} · {item.devices} máy
          <br /><del>{money.format(item.price)}</del> → {money.format(item.due)}</p>)}
      <p>Đến {timeVN(o.ends_at)} (giờ Việt Nam)</p>
      {o.kind === 'trial' ? <button disabled={busy} className="btn-secondary" onClick={() => claim(o.id)}>Dùng thử miễn phí</button>
        : <button className="btn-secondary" aria-pressed={selected === o.id} onClick={() => choose(selected === o.id ? '' : o.id)}>
          {selected === o.id ? 'Bỏ ưu đãi' : 'Chọn ' + (o.kind === 'combo' ? 'combo' : 'ưu đãi') + ' · ' + money.format(offerPrice(o))}</button>}
    </article>)}
    {error && <p role="alert">{error}</p>}
  </section>
}

export type Receipt = { id: string; items: string[]; total: number; status: string; qr_url?: string; payment_url?: string; expires_at?: string }
export function PaymentStatus({ id, initial }: { id: string; initial?: Receipt }) {
  const [info, setInfo] = useState(initial)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!/^[a-f0-9-]{36}$/i.test(id)) { setError('Mã giao dịch không hợp lệ.'); return }
    let live = true
    let timeout: number
    async function poll() {
      try {
        const data: Receipt = await shop('purchases/' + id)
        if (!live) return
        setInfo(data); setError('')
        if (data.status === 'completed') { location.replace('/tai-khoan?tab=licenses'); return }
        if (data.status === 'pending') timeout = window.setTimeout(poll, 5000)
      } catch (e) { if (live) setError((e as Error).message) }
    }
    void poll()
    return () => { live = false; clearTimeout(timeout) }
  }, [id, retry])
  return <section className="nv-payment" aria-label="Tình trạng thanh toán">
    {info?.status === 'pending' && <><strong>Quét mã payOS · {money.format(info.total)}</strong>
      <p>{info.items.join(' + ')}</p>
      <img src={info.qr_url} width="224" height="224" alt="Mã QR thanh toán payOS" />
      <a href={info.payment_url} rel="noreferrer">Mở trang thanh toán payOS</a>
      <p>Chờ xác nhận · Hạn {timeVN(info.expires_at!)} (giờ Việt Nam)</p>
      <p>Chỉ chuyển một lần. Nếu gói hoặc giá thay đổi khi tiền về, khoản đã xác minh sẽ được giữ trong ví.</p></>}
    {info?.status === 'credited' && <p role="status">Tiền đã vào <a href="/tai-khoan">ví của bạn</a>. Chưa cấp bản quyền. Vui lòng xem lại gói và giá.</p>}
    {info?.status === 'expired' && <p>Mã đã hết hạn. Nếu đã chuyển tiền, hãy kiểm tra ví và đơn hàng trước khi mua lại.</p>}
    {info?.status === 'preparing' && <p>Chưa nhận được mã từ payOS. Vui lòng kiểm tra lại.</p>}
    {!info && !error && <p role="status">Đang kiểm tra giao dịch…</p>}
    {error && <p role="alert">{error}</p>}
    {(error || info?.status === 'preparing' || info?.status === 'expired') &&
      <button className="btn-secondary" onClick={() => setRetry(v => v + 1)}>Kiểm tra lại</button>}
  </section>
}
