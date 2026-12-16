import { useEffect, useState, type FormEvent } from 'react'
import { useMember, type MemberRequest } from './customerApi'
import './customer.css'

type Ticket = { id: string; subject: string; status: string; created_at: string; order_id: string | null; license_id: string | null }
type Message = { id: string; is_staff: boolean; body: string; created_at: string }
type Thread = { ticket: Ticket; messages: Message[]; total: number }
const statuses: Record<string, string> = { open: 'Chờ hỗ trợ', in_progress: 'Đang xử lý', resolved: 'Đã giải quyết' }
const date = (value: string) => new Date(value).toLocaleString('vi-VN')

const suggestion = new URLSearchParams(window.location.search).get('gop-y') === 'phan-mem'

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
      form.reset(); setActive(item.id); setMessageOffset(0); setOffset(0); setAttempt(value => value + 1)
    } catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }
  async function reply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget
    setBusy(true); setError('')
    try {
      await request(`support/tickets/${active}/messages`, 'POST', { body: new FormData(form).get('body') })
      form.reset(); setMessageOffset(Math.floor((thread?.total || 0) / 50) * 50); setAttempt(value => value + 1)
    } catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }
  async function updateStatus(value: string) {
    setBusy(true); setError('')
    try { await request(`support/tickets/${active}`, 'PATCH', { status: value }); setAttempt(value => value + 1) }
    catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }
  return <div className="customer-workspace">
    {error && <p role="alert">{error} <button className="btn-secondary" onClick={() => setAttempt(value => value + 1)}>Thử lại</button></p>}
    {!admin && <details className="customer-panel" open><summary>{suggestion ? 'Gửi đề xuất phần mềm' : 'Gửi yêu cầu hỗ trợ mới'}</summary><form onSubmit={create} className="customer-form">
      <label>Tiêu đề<input name="subject" defaultValue={suggestion ? 'Đề xuất phần mềm' : ''} required minLength={3} maxLength={200} placeholder="Bạn cần trợ giúp về điều gì?" /></label>
      <div className="customer-form-row"><label>Đơn hàng liên quan<select name="order_id"><option value="">Không có</option>{orders.map(item => <option key={item.id} value={item.id}>{item.order_code}</option>)}</select></label><label>Bản quyền liên quan<select name="license_id"><option value="">Không có</option>{licenses.map(item => <option key={item.id} value={item.id}>{item.product_name} · {item.plan_name}</option>)}</select></label></div>
      <label>Nội dung<textarea name="body" rows={4} maxLength={5000} required placeholder={suggestion ? 'Bạn muốn giải quyết việc gì? Hãy mô tả công cụ bạn cần và hệ điều hành đang dùng.' : 'Mô tả tình huống và các bước bạn đã thử.'} /></label>
      <small>Không gửi mật khẩu, mã kích hoạt hoặc thông tin ngân hàng trong yêu cầu.</small><button className="btn-primary" disabled={busy}>Gửi yêu cầu</button>
    </form></details>}
    <div className="customer-panel"><div className="customer-row"><h2>{admin ? 'Hộp thư hỗ trợ khách hàng' : 'Yêu cầu của bạn'}</h2>{admin && <select aria-label="Lọc trạng thái hỗ trợ" value={status} onChange={e => { setStatus(e.target.value); setOffset(0) }}><option value="">Mọi trạng thái</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}<button className="btn-secondary" onClick={() => setAttempt(value => value + 1)}>Làm mới</button></div>
      {!items ? <p role="status">Đang tải…</p> : !items.total ? <p>Chưa có yêu cầu hỗ trợ.</p> : <><div className="customer-ticket-list">{items.items.map(item => <button className={active === item.id ? 'customer-ticket selected' : 'customer-ticket'} key={item.id} onClick={() => { setActive(item.id); setMessageOffset(0) }}><strong>{item.subject}</strong><span>{statuses[item.status]} · {date(item.created_at)}</span></button>)}</div><div className="customer-row"><button className="btn-secondary" disabled={!offset} onClick={() => setOffset(value => value - 20)}>Trang trước</button><span>{offset + 1}–{Math.min(offset + 20, items.total)} / {items.total}</span><button className="btn-secondary" disabled={offset + 20 >= items.total} onClick={() => setOffset(value => value + 20)}>Trang sau</button></div></>}
    </div>
    {active && <section className="customer-panel" aria-label="Hội thoại hỗ trợ">{!thread ? <p role="status">Đang tải hội thoại…</p> : <><div className="customer-row"><h2>{thread.ticket.subject}</h2><span>{statuses[thread.ticket.status]}</span>{admin && <select aria-label="Cập nhật trạng thái yêu cầu" disabled={busy} value={thread.ticket.status} onChange={e => updateStatus(e.target.value)}>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>}</div>
      {thread.messages.map(item => <article className={item.is_staff ? 'customer-message staff' : 'customer-message'} key={item.id}><strong>{item.is_staff ? 'Đội ngũ NOVIX' : 'Khách hàng'}</strong><time>{date(item.created_at)}</time><p>{item.body}</p></article>)}
      <div className="customer-row"><button className="btn-secondary" disabled={!messageOffset} onClick={() => setMessageOffset(value => value - 50)}>Tin trước</button><span>{messageOffset + 1}–{Math.min(messageOffset + 50, thread.total)} / {thread.total}</span><button className="btn-secondary" disabled={messageOffset + 50 >= thread.total} onClick={() => setMessageOffset(value => value + 50)}>Tin tiếp</button></div>
      <form onSubmit={reply} className="customer-form"><label>Trả lời<textarea name="body" required maxLength={5000} rows={3} /></label><button className="btn-primary" disabled={busy}>Gửi trả lời</button></form>
    </>}</section>}
  </div>
}

const faqs = [
  ['Làm thế nào để mua phần mềm?', 'Đăng nhập, chọn phần mềm và gói bản quyền, sau đó kiểm tra đơn hàng. Nếu số dư chưa đủ, làm theo hướng dẫn nạp tiền trong tài khoản.'],
  ['Đã chuyển khoản nhưng ví chưa có tiền?', 'Kiểm tra số tài khoản nhận, số tiền và nội dung chuyển khoản của lệnh nạp. Không chuyển thêm lần nữa khi chưa đối chiếu; hãy gửi yêu cầu hỗ trợ kèm thời điểm chuyển và mã lệnh.'],
  ['Tìm bộ cài và mã bản quyền ở đâu?', 'Vào Tài khoản → Bản quyền của tôi để xem giấy phép và tải bộ cài. Chọn đúng hệ điều hành và làm theo hướng dẫn kích hoạt trong phần mềm.'],
  ['Có thể đổi máy sử dụng không?', 'Bạn có thể quản lý thiết bị trong Bản quyền của tôi. Gỡ máy cũ trước khi kích hoạt trên máy mới nếu đã đạt giới hạn thiết bị của gói.'],
  ['Quên mật khẩu thì làm gì?', 'Chọn Quên mật khẩu ở trang đăng nhập. Liên kết gửi về email đăng ký dùng một lần và hết hạn sau 30 phút. Tài khoản đăng nhập Google tiếp tục dùng Google.'],
  ['Gia hạn và yêu cầu hoàn tiền thế nào?', 'Mở Bản quyền của tôi để xem lựa chọn gia hạn. Nếu cần hoàn tiền hoặc có vấn đề với đơn hàng, gửi yêu cầu hỗ trợ và chọn đúng đơn hàng liên quan để được xem xét theo chính sách hoàn tiền.'],
]

export default function SupportPage() {
  const member = useMember()
  const [search, setSearch] = useState('')
  const filtered = faqs.filter(item => item.join(' ').toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi')))
  return <div className="customer-page"><div className="novix-eyebrow">NOVIX LUÔN SẴN SÀNG HỖ TRỢ</div><h1>{suggestion ? 'Đề xuất phần mềm' : 'Chúng tôi có thể giúp gì cho bạn?'}</h1><p>{suggestion ? 'Chia sẻ việc bạn muốn làm nhanh hơn và hệ điều hành bạn đang dùng.' : 'Tìm câu trả lời nhanh hoặc trao đổi trực tiếp với đội ngũ hỗ trợ.'}</p>
    {!suggestion && <section className="customer-panel"><h2>Câu hỏi thường gặp</h2><label className="customer-form">Tìm trong hướng dẫn<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Ví dụ: đổi máy, mật khẩu…" /></label>{filtered.map(([question, answer]) => <details className="customer-faq" key={question}><summary>{question}</summary><p>{answer}</p></details>)}{!filtered.length && <p role="status">Chưa tìm thấy câu trả lời phù hợp. Bạn có thể gửi yêu cầu bên dưới.</p>}</section>}
    {member.loading ? <p role="status">Đang kết nối tài khoản…</p> : member.session ? <SupportWorkspace request={member.request} /> : <div className="customer-panel"><h2>Trao đổi với NOVIX</h2><p>Đăng nhập để gửi yêu cầu và theo dõi câu trả lời trong tài khoản của bạn.</p>{member.error && <p role="alert">{member.error}</p>}<a className="btn-primary" href={suggestion ? '/tai-khoan?return_url=%2Fho-tro%3Fgop-y%3Dphan-mem' : '/tai-khoan?return_url=%2Fho-tro'}>Đăng nhập để gửi yêu cầu</a></div>}
  </div>
}
