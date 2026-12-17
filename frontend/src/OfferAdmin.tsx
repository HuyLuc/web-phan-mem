import { confirmAdmin } from './AdminDialog'
import { useEffect, useState, type FormEvent } from 'react'
import type { MemberRequest } from './customerApi'
import { money } from './catalog'
import { duration, offerPrice, timeVN, type Item, type Offer } from './Shopping'

const labels = { trial: 'Dùng thử', combo: 'Combo hai phần mềm', sale: 'Giảm giá theo giờ' }

export default function OfferAdmin({ api }: { api: MemberRequest }) {
  const [plans, setPlans] = useState<Item[]>([])
  const [offers, setOffers] = useState<Offer[]>([])
  const [kind, setKind] = useState<Offer['kind']>('trial')
  const [first, setFirst] = useState('')
  const [pending, setPending] = useState(true)
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [message, setMessage] = useState('')
  const productId = plans.find(p => p.id === first)?.product
  const others = plans.filter(p => p.product !== productId)
  useEffect(() => {
    let live = true
    setPending(true)
    api('offers').then(data => {
      if (live) { setPlans(data.plans); setOffers(data.offers) }
    }).catch(e => { if (live) setMessage(e.message) }).finally(() => { if (live) setPending(false) })
    return () => { live = false }
  }, [attempt])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const start = String(data.get('start')) + ':00+07:00'
    const end = String(data.get('end')) + ':00+07:00'
    if (Date.parse(start) >= Date.parse(end)) { setMessage('Thời điểm kết thúc phải sau thời điểm bắt đầu.'); return }
    setBusy(true)
    try {
      await api('offers', 'POST', { title: data.get('title'), kind, plan_id: first, second_id: data.get('second'),
        days: Number(data.get('days')), percent: Number(data.get('percent')), starts_at: start, ends_at: end })
      form.reset(); setFirst(''); setKind('trial')
      setMessage('Đã lưu bản nháp. Kiểm tra nội dung rồi bật khi sẵn sàng.')
      setAttempt(n => n + 1)
    } catch (e) { setMessage((e as Error).message) }
    finally { setBusy(false) }
  }

  async function toggle(offer: Offer) {
    const verb = offer.enabled ? 'Tắt' : 'Bật'
    if (!await confirmAdmin(verb + ' chương trình', 'Ưu đãi “' + offer.title + '” sẽ được ' + verb.toLowerCase() + '.', offer.enabled)) return
    setBusy(true)
    try {
      await api('offers/' + offer.id, 'PATCH', { enabled: !offer.enabled })
      setMessage('Đã cập nhật chương trình.')
      setAttempt(n => n + 1)
    } catch (e) { setMessage((e as Error).message) }
    finally { setBusy(false) }
  }

  const option = (item: Item) => <option key={item.id} value={item.id}>{item.name} · {item.plan} · {duration(item.days)} · {money.format(item.price)}</option>
  return <section className="customer-panel nv-offers">
    <div className="customer-row"><h2>Chương trình ưu đãi</h2>
      <button className="btn-secondary" disabled={busy || pending} onClick={() => { setMessage(''); setAttempt(v => v + 1) }}>Làm mới</button></div>
    <p>Tất cả mốc giờ theo giờ Việt Nam. Khuyến mãi và combo không cộng dồn mã giảm giá. Một tài khoản chỉ được thử một lần cho mỗi phần mềm, trên một máy.</p>
    {message && <p role="status">{message}</p>}
    {pending ? <p>Đang tải…</p> : plans.length === 0 ? <p className="editor-empty">Chưa có gói đủ điều kiện. Hãy công khai phần mềm trả phí cùng bộ cài và bật ít nhất một gói có giá lớn hơn 0 ₫.</p> :
      <form onSubmit={save} className="customer-form">
        <label>Chương trình<select value={kind} onChange={e => setKind(e.target.value as Offer['kind'])}>
          {Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Tên hiển thị<input name="title" required minLength={2} maxLength={100} /></label>
        <label>Gói bản quyền<select required value={first} onChange={e => setFirst(e.target.value)}>
          <option value="">Chọn gói</option>{plans.map(option)}</select></label>
        {kind === 'combo' && <label>Gói của phần mềm thứ hai<select name="second" required key={first}>
          <option value="">{others.length ? 'Chọn gói khác' : 'Cần thêm phần mềm trả phí'}</option>{others.map(option)}</select></label>}
        {kind === 'trial' ? <label>Số ngày dùng thử<input key="trial" type="number" name="days" min="1" max="90" required /></label> :
          <label>Giảm mỗi gói (%)<input key="percent" type="number" name="percent" min="1" max="99" required /></label>}
        <label>Bắt đầu<input type="datetime-local" name="start" required /></label>
        <label>Kết thúc<input type="datetime-local" name="end" required /></label>
        <button className="btn-primary" disabled={busy}>Lưu bản nháp</button>
      </form>}
    {offers.map(o => {
      const expired = Date.parse(o.ends_at) <= Date.now()
      const state = expired ? 'Đã hết hạn' : !o.enabled ? 'Chưa bật' : !o.items.length ? 'Thiếu gói hoặc bộ cài'
        : Date.parse(o.starts_at) > Date.now() ? 'Đã hẹn giờ' : 'Đang mở'
      return <article key={o.id}>
        <strong>{o.title} · {state}</strong>
        <p>{labels[o.kind]} · {o.kind === 'trial' ? o.days + ' ngày' : 'Giảm ' + o.percent + '%'}</p>
        <p>{timeVN(o.starts_at)} → {timeVN(o.ends_at)}</p>
        <p>{o.items.map(i => i.name + ' · ' + i.plan).join(' + ') || 'Gói không còn khả dụng'}</p>
        {o.items.length > 0 && o.kind !== 'trial' && <p>Tổng sau giảm · {money.format(offerPrice(o))}</p>}
        {!expired && <button className="btn-secondary" disabled={busy || (!o.enabled && !o.items.length)}
          onClick={() => toggle(o)}>{o.enabled ? 'Tắt' : 'Bật'}</button>}
      </article>
    })}
  </section>
}
