import { notify, Skeleton } from './Feedback'
import { useEffect, useState, type FormEvent } from 'react'
import { useMember, type MemberRequest } from './customerApi'
import { Icon } from './Novix'
import './customer.css'
import './support.css'

type Ticket = { id: string; subject: string; status: string; created_at: string; order_id: string | null; license_id: string | null }
type Message = { id: string; is_staff: boolean; body: string; created_at: string }
type Thread = { ticket: Ticket; messages: Message[]; total: number }
const statuses: Record<string, string> = { open: 'Chờ hỗ trợ', in_progress: 'Đang xử lý', resolved: 'Đã giải quyết' }
const date = (value: string) => new Date(value).toLocaleString('vi-VN')

export function SupportWorkspace({ request, admin = false }: { request: MemberRequest; admin?: boolean }) {
  const [items, setItems] = useState<{ items: Ticket[]; total: number } | null>(null)
  const [active, setActive] = useState('')
  const [thread, setThread] = useState<Thread | null>(null)
  const [offset, setOffset] = useState(0)
  const [messageOffset, setMessageOffset] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [orders, setOrders] = useState<{ id: string; order_code: string }[]>([])
  const [licenses, setLicenses] = useState<{ id: string; product_name: string; plan_name: string }[]>([])
  useEffect(() => {
    let alive = true
    setError('')
    request(`support/tickets?offset=${offset}${admin && status ? '&status=' + status : ''}`).then(value => { if (alive) setItems(value) }).catch(error => { if (alive) setError(error.message) })
    return () => { alive = false }
  }, [offset, attempt, status, request])
  useEffect(() => {
    if (!active) return
    let alive = true
    setThread(null)
    request(`support/tickets/${active}?offset=${messageOffset}`).then(value => { if (alive) setThread(value) }).catch(error => { if (alive) setError(error.message) })
    return () => { alive = false }
  }, [active, messageOffset, attempt, request])
  useEffect(() => {
    if (admin) return
    let alive = true
    Promise.all([request('orders/my-orders'), request('licenses/my-licenses')]).then(([orders, licenses]) => { if (alive) { setOrders(orders); setLicenses(licenses) } }).catch(error => { if (alive) setError(error.message) })
    return () => { alive = false }
  }, [request, admin])
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form)
    setBusy(true); setError('')
    try {
      const item = await request('support/tickets', 'POST', { subject: data.get('subject'), body: data.get('body'), order_id: data.get('order_id') || null, license_id: data.get('license_id') || null })
      notify('Đã gửi yêu cầu hỗ trợ.')
      form.reset(); setActive(item.id); setMessageOffset(0); setOffset(0); setAttempt(value => value + 1)
    } catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }
  async function reply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget
    setBusy(true); setError('')
    try {
      await request(`support/tickets/${active}/messages`, 'POST', { body: new FormData(form).get('body') })
      notify('Đã gửi câu trả lời.')
      form.reset(); setMessageOffset(Math.floor((thread?.total || 0) / 50) * 50); setAttempt(value => value + 1)
    } catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }
  async function updateStatus(value: string) {
    setBusy(true); setError('')
    try { await request(`support/tickets/${active}`, 'PATCH', { status: value }); setAttempt(value => value + 1) }
    catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }
  useEffect(() => {
    if (!admin && active) document.getElementById('support-thread')?.focus()
  }, [active, admin])

  return <div className={admin ? 'customer-workspace' : 'support-member'}>
    {error && <p role="alert">{error} <button className="btn-secondary" onClick={() => setAttempt(value => value + 1)}>Thử lại</button></p>}
    {!admin && <section id="contact" className="customer-panel support-contact">
      <h2><Icon name="note" />Gửi yêu cầu hỗ trợ</h2><form onSubmit={create} className="customer-form">
      <label>Tiêu đề<input name="subject" required minLength={3} maxLength={200} placeholder="Bạn cần trợ giúp về điều gì?" /></label>
      <div className="customer-form-row"><label>Đơn hàng liên quan<select name="order_id"><option value="">Không có</option>{orders.map(item => <option key={item.id} value={item.id}>{item.order_code}</option>)}</select></label><label>Bản quyền liên quan<select name="license_id"><option value="">Không có</option>{licenses.map(item => <option key={item.id} value={item.id}>{item.product_name} · {item.plan_name}</option>)}</select></label></div>
      <label>Nội dung<textarea name="body" rows={4} maxLength={5000} required placeholder="Mô tả tình huống và các bước bạn đã thử." /></label>
      <small className="support-safety"><Icon name="shield" />Không gửi mật khẩu, mã kích hoạt hoặc thông tin ngân hàng trong yêu cầu.</small><button className="btn-primary" disabled={busy}>Gửi yêu cầu <Icon name="arrow" /></button>
    </form></section>}
    <div id={admin ? undefined : 'tickets'} className="customer-panel support-inbox"><div className="customer-row"><h2>{!admin && <Icon name="folder" />}{admin ? 'Hộp thư hỗ trợ khách hàng' : 'Yêu cầu của bạn'}</h2>{admin && <select aria-label="Lọc trạng thái hỗ trợ" value={status} onChange={e => { setStatus(e.target.value); setOffset(0) }}><option value="">Mọi trạng thái</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}<button className="btn-secondary" onClick={() => setAttempt(value => value + 1)}>Làm mới</button></div>
      {!items ? <Skeleton label="Đang tải yêu cầu hỗ trợ…" count={2} /> : !items.total ? <p className="support-empty">Chưa có yêu cầu hỗ trợ.</p> : <><div className="customer-ticket-list">{items.items.map(item => <button aria-pressed={active === item.id} className={active === item.id ? 'customer-ticket selected' : 'customer-ticket'} key={item.id} onClick={() => { if (!admin && active === item.id) document.getElementById('support-thread')?.focus()
        setActive(item.id); setMessageOffset(0) }}><strong>{item.subject}</strong>{admin ? <span>{statuses[item.status]} · {date(item.created_at)}</span> : <>
          <span className="support-state" data-status={item.status}>{statuses[item.status]}</span>
          <time dateTime={item.created_at}>{date(item.created_at)}</time>
        </>}</button>)}</div>{(admin || items.total > 20) && <div className="customer-row"><button className="btn-secondary" disabled={!offset} onClick={() => setOffset(value => value - 20)}>Trang trước</button><span>{offset + 1}–{Math.min(offset + 20, items.total)} / {items.total}</span><button className="btn-secondary" disabled={offset + 20 >= items.total} onClick={() => setOffset(value => value + 20)}>Trang sau</button></div>}</>}
    </div>
    {active && <section className="customer-panel" id={admin ? undefined : 'support-thread'} tabIndex={admin ? undefined : -1} aria-label="Hội thoại hỗ trợ">{!thread ? <Skeleton label="Đang tải hội thoại…" /> : <><div className="customer-row"><h2>{thread.ticket.subject}</h2><span className="support-state" data-status={thread.ticket.status}>{statuses[thread.ticket.status]}</span>{admin && <select aria-label="Cập nhật trạng thái yêu cầu" disabled={busy} value={thread.ticket.status} onChange={e => updateStatus(e.target.value)}>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}</div>
      {thread.messages.map(item => <article className={item.is_staff ? 'customer-message staff' : 'customer-message'} key={item.id}><strong>{item.is_staff ? 'Đội ngũ NOVIX' : admin ? 'Khách hàng' : 'Bạn'}</strong><time>{date(item.created_at)}</time><p>{item.body}</p></article>)}
      {(admin || thread.total > 50) && <div className="customer-row"><button className="btn-secondary" disabled={!messageOffset} onClick={() => setMessageOffset(value => value - 50)}>Tin trước</button><span>{messageOffset + 1}–{Math.min(messageOffset + 50, thread.total)} / {thread.total}</span><button className="btn-secondary" disabled={messageOffset + 50 >= thread.total} onClick={() => setMessageOffset(value => value + 50)}>Tin tiếp</button></div>}
      <form onSubmit={reply} className="customer-form"><label>Trả lời<textarea name="body" required maxLength={5000} rows={3} /></label><button className="btn-primary" disabled={busy}>Gửi trả lời</button></form>
    </>}</section>}
  </div>
}

const faqs = [
  ['Làm thế nào để mua phần mềm?', 'Đăng nhập, chọn phần mềm và gói bản quyền, sau đó kiểm tra đơn hàng. Nếu số dư chưa đủ, làm theo hướng dẫn nạp tiền trong tài khoản.'],
  ['Đã chuyển khoản nhưng ví chưa có tiền?', 'Kiểm tra số tài khoản nhận, số tiền và nội dung chuyển khoản của lệnh nạp. Không chuyển thêm lần nữa khi chưa đối chiếu. Hãy gửi yêu cầu hỗ trợ kèm thời điểm chuyển và mã lệnh.'],
  ['Tìm bộ cài và mã bản quyền ở đâu?', 'Vào Tài khoản → Bản quyền của tôi để xem giấy phép và tải bộ cài. Chọn đúng hệ điều hành và làm theo hướng dẫn kích hoạt trong phần mềm.'],
  ['Có thể đổi máy sử dụng không?', 'Bạn có thể quản lý thiết bị trong Bản quyền của tôi. Gỡ máy cũ trước khi kích hoạt trên máy mới nếu đã đạt giới hạn thiết bị của gói.'],
  ['Quên mật khẩu thì làm gì?', 'Chọn Quên mật khẩu ở trang đăng nhập. Liên kết gửi về email đăng ký dùng một lần và hết hạn sau 30 phút. Tài khoản đăng nhập Google tiếp tục dùng Google.'],
  ['Gia hạn và yêu cầu hoàn tiền thế nào?', 'Mở Bản quyền của tôi để xem lựa chọn gia hạn. Nếu cần hoàn tiền hoặc có vấn đề với đơn hàng, gửi yêu cầu hỗ trợ và chọn đúng đơn hàng liên quan để được xem xét theo chính sách hoàn tiền.'],
]

const searchable = (value: string) => value.toLocaleLowerCase('vi').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').trim()

function Faq() {
  const [search, setSearch] = useState('')
  const terms = searchable(search).split(/\s+/)
  const filtered = faqs.filter(item => {
    const text = searchable(item.join(' '))
    return terms.every(term => text.includes(term))
  })
  return <section className="customer-panel support-faq">
    <h2><Icon name="help" />Câu hỏi thường gặp</h2>
    <div className="customer-form faq-search">
      <Icon name="search" />
      <input type="search" aria-label="Tìm trong hướng dẫn" value={search}
        onChange={e => setSearch(e.target.value)} placeholder="Tìm về bản quyền, đổi máy, nạp tiền…" />
    </div>
    {filtered.map(([question, answer]) => <details className="customer-faq" key={question}>
      <summary>{question}<Icon name="chevron" /></summary>
      <p>{answer}</p>
    </details>)}
    {!filtered.length && <div className="support-empty" role="status">
      Không tìm thấy câu trả lời phù hợp.
      <button className="btn-secondary" onClick={() => setSearch('')}>Xem tất cả câu hỏi</button>
    </div>}
    <a className="support-guide" href="/tai-lieu">Xem tài liệu hướng dẫn <Icon name="arrow" /></a>
  </section>
}

export default function SupportPage() {
  const member = useMember()
  return <div className="customer-page support-page" id="danh-muc">
    <header className="member-heading">
      <span className="member-icon"><Icon name="support" /></span>
      <div><small>NOVIX</small><h1>Trung tâm hỗ trợ</h1></div>
      <nav aria-label="Hỗ trợ khách hàng">
        <a className="btn-secondary" href="#contact">Gửi yêu cầu</a>
        {member.session && <a className="btn-secondary" href="#tickets">Yêu cầu của bạn</a>}
      </nav>
    </header>
    <div className="customer-workspace">
      <Faq />
      {member.session ? <SupportWorkspace request={member.request} /> : (
      <section className="customer-panel support-guest" id="contact">
        <h2><Icon name="user" />Trao đổi với NOVIX</h2>
        {member.loading ? <p role="status">Đang kết nối tài khoản…</p> : <>
          <p>Đăng nhập để gửi yêu cầu, theo dõi tiến độ và trả lời đội ngũ hỗ trợ.</p>
          {member.error && <p role="alert">{member.error}</p>}
          <a className="btn-primary" href="/tai-khoan?return_url=%2Fho-tro">Đăng nhập để gửi yêu cầu <Icon name="arrow" /></a>
          <a className="support-guide" href="/quen-mat-khau">Quên mật khẩu?</a>
        </>}
      </section>)}
    </div>
  </div>
}
