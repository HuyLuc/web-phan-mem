import { useEffect, useState } from 'react'
import { useMember } from './customerApi'
import './customer.css'
import { Icon } from './Novix'

type NotificationItem = { id: string; title: string; body: string; href: string; read_at: string | null; created_at: string }

export function NotificationLink({ token, compact = false }: { token: string; compact?: boolean }) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const load = () => fetch('/api/v1/notifications', { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal })
      .then(async response => { if (response.ok) setCount((await response.json()).unread_count) }).catch(() => {})
    void load(); window.addEventListener('focus', load); window.addEventListener('novix-notifications-updated', load)
    return () => { controller.abort(); window.removeEventListener('focus', load); window.removeEventListener('novix-notifications-updated', load) }
  }, [token])
  return <a className={compact ? 'header-tool header-notifications' : 'btn-secondary'} href="/thong-bao" aria-label={compact ? `Thông báo${count > 0 ? `, ${count} chưa đọc` : ''}` : undefined} title={compact ? 'Thông báo' : undefined} aria-current={location.pathname === '/thong-bao' ? 'page' : undefined}>{compact ? <Icon name="bell" /> : 'Thông báo'}{count > 0 && <span className="notification-count" aria-label={`${count} thông báo chưa đọc`}>{count > 99 ? '99+' : count}</span>}</a>
}

export default function NotificationsPage() {
  const member = useMember()
  const [data, setData] = useState<{ items: NotificationItem[]; total: number; unread_count: number } | null>(null)
  const [offset, setOffset] = useState(0)
  const [unread, setUnread] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!member.session) return
    let active = true; setError('')
    member.request(`notifications?offset=${offset}&unread_only=${unread}`).then(value => { if (active) setData(value) }).catch(error => { if (active) setError(error.message) })
    return () => { active = false }
  }, [member.request, offset, unread, attempt])
  async function mark(id?: string, href?: string) {
    setBusy(true); setError('')
    try {
      await member.request(id ? `notifications/${id}/read` : 'notifications/read-all', 'POST')
      window.dispatchEvent(new Event('novix-notifications-updated'))
      if (href && href.startsWith('/') && !href.startsWith('//')) location.assign(href)
      else { setOffset(0); setAttempt(value => value + 1) }
    } catch (error) { setError((error as Error).message) } finally { setBusy(false) }
  }
  return <div className="customer-page"><a className="back-link" href="/tai-khoan">← Tài khoản của tôi</a><div className="novix-eyebrow">CẬP NHẬT TỪ NOVIX</div><h1>Thông báo của bạn</h1>
    {member.loading ? <p role="status">Đang kết nối tài khoản…</p> : !member.session ? <div className="customer-panel"><p>Đăng nhập để xem thông báo riêng của bạn.</p><a className="btn-primary" href="/tai-khoan?return_url=%2Fthong-bao">Đăng nhập</a>{member.error && <p role="alert">{member.error}</p>}</div> : <section className="customer-panel">
      <div className="customer-row"><h2>{data ? `${data.unread_count} thông báo chưa đọc` : 'Hộp thông báo'}</h2><label><input type="checkbox" checked={unread} onChange={e => { setUnread(e.target.checked); setOffset(0) }} /> Chỉ chưa đọc</label><button className="btn-secondary" disabled={busy || !data?.unread_count} onClick={() => mark()}>Đánh dấu tất cả đã đọc</button><button className="btn-secondary" onClick={() => setAttempt(value => value + 1)}>Làm mới</button></div>
      {error && <p role="alert">{error}</p>}
      {!data ? <p role="status">Đang tải thông báo…</p> : !data.total ? <p role="status">{unread ? 'Bạn đã đọc hết thông báo.' : 'Chưa có thông báo. Các cập nhật mới về giao dịch và bản quyền sẽ xuất hiện tại đây.'}</p> : <>{data.items.map(item => <article key={item.id} className={item.read_at ? 'notification-item' : 'notification-item unread'}><div className="customer-row"><h2>{item.title}</h2>{!item.read_at && <span className="feature-pill blue">Chưa đọc</span>}</div><time>{new Date(item.created_at).toLocaleString('vi-VN')}</time><p>{item.body}</p><div className="customer-row"><button className="btn-secondary" disabled={busy} onClick={() => mark(item.id, item.href)}>Xem chi tiết →</button>{!item.read_at && <button className="btn-secondary" disabled={busy} onClick={() => mark(item.id)}>Đánh dấu đã đọc</button>}</div></article>)}<div className="customer-row"><button className="btn-secondary" disabled={!offset || busy} onClick={() => setOffset(value => value - 20)}>Trang trước</button><span>{offset + 1}–{Math.min(offset + 20,data.total)} / {data.total}</span><button className="btn-secondary" disabled={offset + 20 >= data.total || busy} onClick={() => setOffset(value => value + 20)}>Trang sau</button></div></>}
    </section>}
  </div>
}
