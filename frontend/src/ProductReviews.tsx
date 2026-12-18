import { confirmAdmin as confirmAction } from './AdminDialog'
import { useEffect, useState, type FormEvent } from 'react'
import { useMember, type MemberRequest } from './customerApi'
import './customer.css'

type Review = { id: string; rating: number; body: string; status: string; moderation_note: string | null; created_at: string; updated_at: string }
type PublicReview = { id: string; rating: number; body: string; display_name: string; created_at: string }
const statusLabel: Record<string,string> = { pending: 'Đang chờ duyệt', approved: 'Đã công khai', hidden: 'Chưa công khai' }
const stars = (rating: number) => '★'.repeat(rating) + '☆'.repeat(5 - rating)

export default function ProductReviews({ slug }: { slug: string }) {
  const member = useMember()
  const [data, setData] = useState<{ items: PublicReview[]; total: number; average: number | null } | null>(null)
  const [own, setOwn] = useState<{ eligible: boolean; review: Review | null } | null>(null)
  const [offset, setOffset] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    fetch(`/api/v1/products/${encodeURIComponent(slug)}/reviews?offset=${offset}`, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error('Chưa tải được đánh giá.')
      setData(await response.json())
    }).catch(error => { if (!controller.signal.aborted) setError(error.message) })
    return () => controller.abort()
  }, [slug, offset, attempt])
  useEffect(() => {
    if (!member.session) return
    let active = true; setOwn(null)
    member.request(`products/${encodeURIComponent(slug)}/my-review`).then(value => { if (active) setOwn(value) }).catch(error => { if (active) setError(error.message) })
    return () => { active = false }
  }, [member.request, slug, attempt])
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setMessage(''); setBusy(true)
    const form = new FormData(event.currentTarget)
    try {
      await member.request(`products/${encodeURIComponent(slug)}/my-review`, 'PUT', { rating: Number(form.get('rating')), body: form.get('body') })
      setMessage('Đã gửi đánh giá. NOVIX sẽ xem xét trước khi công khai.'); setAttempt(value => value + 1)
    } catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }
  async function remove() {
    if (!await confirmAction('Xóa đánh giá', 'Đánh giá của bạn về phần mềm này sẽ bị xóa.', true)) return
    setBusy(true); setError('')
    try { await member.request(`products/${encodeURIComponent(slug)}/my-review`, 'DELETE'); setMessage('Đã xóa đánh giá.'); setAttempt(value => value + 1) }
    catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }
  return <section id="danh-gia" className="customer-panel product-reviews"><div className="customer-row"><h2>Đánh giá từ người đã mua</h2>{data?.average !== null && data?.average !== undefined && <strong>{data.average.toFixed(1)} / 5 · {data.total} đánh giá</strong>}</div>
    <p>Chỉ đánh giá đã duyệt từ khách có đơn mua hoàn tất, chưa hoàn tiền được công khai.</p>
    {error && <p role="alert">{error} <button className="btn-secondary" onClick={() => setAttempt(value => value + 1)}>Thử lại</button></p>}{message && <p role="status">{message}</p>}
    {!data ? <p role="status">Đang tải đánh giá…</p> : !data.total ? <p>Chưa có đánh giá công khai.</p> : <>{data.items.map(item => <article className="customer-message" key={item.id}><div className="customer-row"><strong>{item.display_name}</strong><span className="feature-pill blue">Đã mua</span><span className="review-stars" aria-label={`${item.rating} trên 5 sao`}>{stars(item.rating)}</span></div><time>{new Date(item.created_at).toLocaleDateString('vi-VN')}</time><p>{item.body}</p></article>)}<div className="customer-row"><button className="btn-secondary" disabled={!offset} onClick={() => setOffset(value => value - 20)}>Đánh giá trước</button><span>{offset + 1}–{Math.min(offset + 20,data.total)} / {data.total}</span><button className="btn-secondary" disabled={offset + 20 >= data.total} onClick={() => setOffset(value => value + 20)}>Đánh giá tiếp</button></div></>}
    {member.loading ? <p role="status">Đang kiểm tra quyền đánh giá…</p> : !member.session ? <p><a className="btn-secondary" href={'/tai-khoan?return_url=' + encodeURIComponent(`/san-pham/${slug}#danh-gia`)}>Đăng nhập để đánh giá</a></p> : own && <>
      {own.review && <div className="customer-message"><strong>Đánh giá của bạn · {statusLabel[own.review.status]}</strong>{own.review.moderation_note && <p>Phản hồi từ NOVIX: {own.review.moderation_note}</p>}{!own.eligible && <p>{own.review.body}</p>}<button className="btn-secondary" disabled={busy} onClick={remove}>Xóa đánh giá</button></div>}
      {own.eligible ? <form className="customer-form" key={own.review?.updated_at || 'new'} onSubmit={save}><fieldset className="review-rating"><legend>Đánh giá của bạn</legend>{[1,2,3,4,5].map(value => <label key={value}><input type="radio" name="rating" value={value} defaultChecked={(own.review?.rating || 5) === value} required />{value} <span aria-hidden="true">★</span></label>)}</fieldset><label>Chia sẻ trải nghiệm<textarea name="body" minLength={10} maxLength={2000} required rows={4} defaultValue={own.review?.body || ''} placeholder="Điều bạn thích hoặc muốn phần mềm cải thiện…" /></label><small>Không đưa thông tin cá nhân hoặc mã bản quyền vào đánh giá. Chỉnh sửa sẽ gửi đánh giá về trạng thái chờ duyệt.</small><button className="btn-primary" disabled={busy}>{own.review ? 'Cập nhật và gửi duyệt' : 'Gửi đánh giá'}</button></form> : <p>Bạn có thể đánh giá sau khi có đơn mua hợp lệ cho phần mềm này.</p>}
    </>}
  </section>
}

type AdminReview = Review & { product_name: string; author_name: string; eligible: boolean }
export function AdminReviews({ api }: { api: MemberRequest }) {
  const [status, setStatus] = useState('pending')
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<{ items: AdminReview[]; total: number } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true; setData(null); setError('')
    api(`reviews?status=${status}&offset=${offset}`).then(value => { if (active) setData(value) }).catch(error => { if (active) setError(error.message) })
    return () => { active = false }
  }, [status, offset, attempt])
  async function moderate(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault(); setBusy(true); setError('')
    const form = new FormData(event.currentTarget)
    const decision = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value
    try { await api(`reviews/${id}`, 'PATCH', { status: decision, note: form.get('note') }); setOffset(0); setAttempt(value => value + 1) }
    catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }
  return <section className="customer-panel"><div className="customer-row"><h2>Kiểm duyệt đánh giá</h2><select aria-label="Trạng thái đánh giá" value={status} onChange={e => { setStatus(e.target.value); setOffset(0) }}>{Object.entries(statusLabel).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select><button className="btn-secondary" onClick={() => setAttempt(value => value + 1)}>Làm mới</button></div><p>Duyệt theo nội dung và quy định sử dụng, không theo mức sao.</p>
    {error && <p role="alert">{error}</p>}{!data ? <p role="status">Đang tải…</p> : !data.total ? <p>Không có đánh giá trong trạng thái này.</p> : <>{data.items.map(item => <article className="customer-message" key={item.id}><h3>{item.product_name} · {item.author_name}</h3><p className="review-stars" aria-label={`${item.rating} trên 5 sao`}>{stars(item.rating)}</p><p>{item.body}</p>{!item.eligible && <p>Không còn đơn mua hợp lệ; đánh giá không xuất hiện công khai.</p>}<form className="customer-form" onSubmit={event => moderate(event,item.id)}><label>Ghi chú kiểm duyệt (người viết xem được)<input name="note" minLength={3} maxLength={500} required defaultValue={item.moderation_note || ''} /></label><div className="customer-row"><button className="btn-primary" type="submit" value="approved" disabled={busy || !item.eligible}>Duyệt công khai</button><button className="btn-secondary" type="submit" value="hidden" disabled={busy}>Ẩn đánh giá</button></div></form></article>)}<div className="customer-row"><button className="btn-secondary" disabled={!offset || busy} onClick={() => setOffset(value => value - 20)}>Trang trước</button><span>{offset + 1}–{Math.min(offset + 20,data.total)} / {data.total}</span><button className="btn-secondary" disabled={offset + 20 >= data.total || busy} onClick={() => setOffset(value => value + 20)}>Trang sau</button></div></>}
  </section>
}
