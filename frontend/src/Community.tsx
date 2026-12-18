import { Skeleton } from './Feedback'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { loadScript } from './Account'
import { useMember } from './customerApi'
import { Icon } from './Novix'
import { useReveal } from './NovixMotion'

const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY

async function post(path: string, data: object) {
  const res = await fetch('/api/v1/community/' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.detail || 'Không thể gửi. Vui lòng thử lại.')
}

function GuestForm({ idea = false }: { idea?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [token, setToken] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!sitekey || done) return
    let active = true
    let widget: string | undefined
    setToken('')
    loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit').then(() => {
      if (!active || !box.current) return
      widget = window.turnstile!.render(box.current, {
        sitekey, size: box.current.clientWidth < 300 ? 'compact' : 'flexible', theme: 'auto',
        callback: (value: string) => { if (active) setToken(value) },
        'expired-callback': () => setToken(''),
        'error-callback': () => { setToken(''); setError('Không xác minh được. Hãy thử tải lại.') },
      })
    }).catch(() => { if (active) setError('Chưa tải được dịch vụ xác minh.') })
    return () => { active = false; if (widget) window.turnstile?.remove(widget) }
  }, [done, retry])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || (sitekey && !token)) return
    const form = new FormData(event.currentTarget)
    setBusy(true); setError('')
    try {
      const data = idea ? { title: form.get('title'), body: form.get('body') }
        : { email: form.get('email'), consent: form.has('consent') }
      await post(idea ? 'ideas' : 'subscribe', { ...data, challenge: token, website: form.get('website') })
      setDone(true)
    } catch (e) {
      setError((e as Error).message); setRetry(v => v + 1)
    } finally { setBusy(false) }
  }
  if (done) return <div role="status" className="nv-success"><b>{idea ? 'Đã nhận ý tưởng của bạn.' : 'Hãy kiểm tra hộp thư.'}</b>
    <p>{idea ? 'NOVIX sẽ xem xét nội dung trước khi đưa lên bảng bình chọn.' : 'Nếu địa chỉ chưa đăng ký, hãy mở email từ NOVIX và xác nhận trong 24 giờ. Kiểm tra cả thư rác nếu cần.'}</p>
    <button className="btn-secondary" onClick={() => setDone(false)}>{idea ? 'Gửi ý tưởng khác' : 'Dùng email khác'}</button>
  </div>
  return <form className="nv-form" onSubmit={submit}>
    {idea ? <>
      <label>Tên ý tưởng<input required name="title" minLength={5} maxLength={100} placeholder="Ví dụ: Tìm ảnh trùng trong thư mục" /></label>
      <label>Bạn muốn làm gì?<textarea required rows={5} name="body" minLength={15} maxLength={1500} placeholder="Mô tả công việc và hệ điều hành bạn dùng (ít nhất 15 ký tự)." /></label>
      <small>Đề xuất có thể được công khai sau khi duyệt. Đừng ghi email, số điện thoại hoặc dữ liệu riêng tư.</small>
    </> : <>
      <label>Email nhận thông báo<input type="email" name="email" required autoComplete="email" maxLength={255} placeholder="ban@example.com" /></label>
      <label className="nv-consent"><input name="consent" type="checkbox" required /><span>Tôi đồng ý nhận email khi có phần mềm mới. Tôi có thể hủy bất cứ lúc nào. <a href="/bao-mat">Quyền riêng tư</a></span></label>
    </>}
    <input name="website" hidden tabIndex={-1} autoComplete="off" aria-hidden="true" />
    {sitekey && <div className="nv-challenge" ref={box} />}
    {error && <div role="alert">{error} {sitekey && <button className="btn-secondary" type="button" onClick={() => { setError(''); setRetry(v => v + 1) }}>Tải lại xác minh</button>}</div>}
    <button className="btn-primary" disabled={busy || !!sitekey && !token}>{busy ? 'Đang gửi…' : idea ? 'Gửi đề xuất' : 'Đăng ký nhận tin'} <Icon name="arrow" /></button>
  </form>
}

export function Newsletter() {
  const reveal = useReveal<HTMLElement>()
  return <section className="nv-signup" id="nhan-tin" ref={reveal}>
    <svg className="nv-signal" viewBox="0 0 400 160" aria-hidden="true">
      {[0, 1, 2].map(i => <path key={i} pathLength="1" transform={`translate(${i * 36} 0)`}
        d="M0 165Q60 36 348 -8" />)}
    </svg>
    <div><div className="novix-eyebrow">BẢN TIN NOVIX</div><h2>Biết ngay khi có<br />phần mềm mới<span>.</span></h2>
      <p>Nhận giới thiệu ngắn và đường dẫn đến trang sản phẩm khi NOVIX phát hành ứng dụng mới.</p>
      <a className="nv-link" href="/y-tuong">Xem bảng bình chọn →</a>
    </div><GuestForm />
  </section>
}

export function Subscription() {
  const params = new URLSearchParams(location.hash.slice(1))
  const action = params.has('unsubscribe') ? 'unsubscribe' : 'confirm'
  const token = params.get(action)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  if (!token) return <div className="public-page" id="danh-muc">
    <section className="public-panel subscription-layout">
      <div className="subscription-copy">
        <span className="member-icon"><Icon name="bell" /></span>
        <small>Bản tin NOVIX</small>
        <h1>Nhận tin khi có phần mềm mới</h1>
        <p>Đăng ký bằng email rồi mở thư xác nhận để hoàn tất. Bạn có thể hủy đăng ký ngay trong mỗi email.</p>
        <a href="/y-tuong">Xem bảng bình chọn →</a>
      </div>
      <GuestForm />
    </section>
  </div>
  const cancel = action === 'unsubscribe'
  async function send() {
    setBusy(true)
    try {
      await post(action, { token })
      setMessage(cancel ? 'Bạn đã hủy nhận tin.' : 'Bạn đã xác nhận nhận tin từ NOVIX.')
      setDone(true)
    } catch (e) { setMessage((e as Error).message) }
    finally { setBusy(false) }
  }
  return <div className="public-page" id="danh-muc"><section className="public-panel subscription-status">
    <span className="member-icon"><Icon name="bell" /></span><h1>{cancel ? 'Hủy nhận tin' : 'Xác nhận đăng ký'}</h1>
    <p role="status">{message || (cancel ? 'Bạn muốn ngừng nhận email giới thiệu phần mềm mới?' : 'Xác nhận để nhận thông báo khi NOVIX ra mắt ứng dụng.')}</p>
    {!done && <button className="btn-primary" disabled={busy} onClick={send}>{cancel ? 'Hủy nhận tin' : 'Xác nhận đăng ký'}</button>}
    <p><a className="nv-link" href="/">Về trang chủ</a></p></section></div>
}

export type Idea = { id: string; title: string; body: string; votes: number; voted: boolean; editorial: boolean }
export type Board = { items: Idea[]; more: boolean }

export function Ideas() {
  const { session, loading, request } = useMember()
  const [board, setBoard] = useState<Board>()
  const [offset, setOffset] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (loading) return
    let active = true
    const path = 'community/ideas?offset=' + offset
    setError('')
    const load = session ? request(path) : fetch('/api/v1/' + path).then(r => {
      if (!r.ok) throw Error('Chưa tải được ý tưởng.')
      return r.json()
    })
    load.then(data => { if (active) setBoard(data) }).catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [offset, loading, session, request, attempt])
  async function vote(item: Idea) {
    if (!session) {
      location.assign('/tai-khoan?return_url=%2Fy-tuong')
      return
    }
    setBusy(true)
    try {
      await request('community/ideas/' + item.id + '/vote', item.voted ? 'DELETE' : 'PUT')
      setAttempt(v => v + 1)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  return <div className="public-page ideas-page" id="danh-muc">
    <header className="member-heading">
      <span className="member-icon"><Icon name="zap" /></span>
      <div><small>Cộng đồng NOVIX</small><h1>Ý tưởng phần mềm</h1></div>
      <a href="#gui" className="btn-secondary nv-jump">Gửi ý tưởng</a>
    </header>
    <div className="ideas-layout">
      <section className="public-panel">
        <h2>Bảng bình chọn</h2>
        <p>Mỗi tài khoản có một phiếu cho mỗi ý tưởng. Bạn có thể rút phiếu bất cứ lúc nào.</p>
        {!session && !loading && <a href="/tai-khoan?return_url=%2Fy-tuong">Đăng nhập để bình chọn →</a>}
        {error && <p role="alert">{error} <button className="btn-secondary" onClick={() => setAttempt(x => x + 1)}>Thử lại</button></p>}
        {!board && !error && <Skeleton label="Đang tải…" />}
        {board?.items.length === 0 && <p>Chưa có ý tưởng công khai.</p>}
        {board?.items.map(item => <article className="nv-vote" key={item.id}>
          <div><small>{item.editorial ? 'Gợi ý từ NOVIX' : 'Từ cộng đồng'}</small><h3>{item.title}</h3><p>{item.body}</p></div>
          <button type="button" aria-pressed={item.voted} disabled={busy} aria-label={(item.voted ? 'Rút phiếu' : 'Bình chọn') + ' cho ' + item.title} onClick={() => vote(item)}>
            <span>{item.voted ? '✓' : '↑'} {item.votes}</span>{item.voted ? 'Rút phiếu' : 'Bình chọn'}
          </button>
        </article>)}
        {offset > 0 && <button className="btn-secondary" onClick={() => setOffset(offset - 20)}>Trang trước</button>}
        {board?.more && <button className="btn-secondary" onClick={() => setOffset(offset + 20)}>Trang sau</button>}
      </section>
      <section className="public-panel" id="gui"><h2>Đề xuất phần mềm</h2><p>Bạn có thể gửi ý tưởng mà không cần đăng nhập.</p><GuestForm idea /></section>
    </div>
  </div>
}
