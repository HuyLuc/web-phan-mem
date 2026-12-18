import { notify, Skeleton } from './Feedback'
import { useCallback, useEffect, useState } from 'react'
import { useMember, type MemberRequest } from './customerApi'
import { useMenuDismiss } from './AccountMenu'
import { Icon } from './Novix'
import './customer.css'
import './notifications.css'

type NotificationItem = { id: string; title: string; body: string; href: string; read_at: string | null; created_at: string }
type Inbox = { items: NotificationItem[]; total: number; unread_count: number }
const updated = 'novix-notifications-updated'
const refreshInboxes = () => window.dispatchEvent(new Event(updated))
const timestamp = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

function useInbox(request?: MemberRequest, offset = 0, unread = false) {
  const [data, setData] = useState<Inbox | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const reload = useCallback(() => setAttempt(value => value + 1), [])
  useEffect(() => {
    if (!request) return
    window.addEventListener('focus', reload)
    window.addEventListener(updated, reload)
    return () => {
      window.removeEventListener('focus', reload)
      window.removeEventListener(updated, reload)
    }
  }, [request, reload])
  useEffect(() => { setData(null) }, [offset, unread, request])
  useEffect(() => {
    if (!request) return
    let active = true
    setError('')
    setLoading(true)
    request(`notifications?offset=${offset}&unread_only=${unread}`)
      .then(value => { if (active) setData(value) })
      .catch(error => { if (active) setError(error.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [request, offset, unread, attempt])

  async function mark(item?: NotificationItem, open = false) {
    if (!request || busy) return
    setBusy(true)
    setError('')
    try {
      if (!item?.read_at) {
        await request(item ? `notifications/${item.id}/read` : 'notifications/read-all', 'POST')
        refreshInboxes()
        if (!open) notify(item ? 'Đã đánh dấu đã đọc.' : 'Đã đánh dấu tất cả thông báo là đã đọc.')
      }
      if (open && item?.href.startsWith('/') && new URL(item.href, location.origin).origin === location.origin) {
        location.assign(item.href)
      }
    } catch (error) { setError((error as Error).message) }
    finally { setBusy(false) }
  }
  return { data, error, busy, loading, reload, mark }
}

type Feed = ReturnType<typeof useInbox>

function NoticeList({ feed, preview = false, unread = false }: { feed: Feed; preview?: boolean; unread?: boolean }) {
  const { data, error, loading, mark, busy } = feed
  return <>
    {error && <div role="alert" className="notice-error">{error}
      <button className="notice-action" onClick={feed.reload}>Thử lại</button>
    </div>}
    {!data && loading && <Skeleton label="Đang tải thông báo…" count={preview ? 2 : 4} />}
    {data && !data.total && <div className="notice-empty" role="status">
      <Icon name="bell" />
      <strong>{unread ? 'Bạn đã đọc hết thông báo' : 'Chưa có thông báo'}</strong>
      {!unread && <span>Các cập nhật về giao dịch và bản quyền sẽ xuất hiện tại đây.</span>}
    </div>}
    {data?.items.slice(0, preview ? 5 : undefined).map(item => {
      const icon = item.href.startsWith('/ho-tro') ? 'support' : item.href.includes('tab=licenses') ? 'library'
        : item.href.includes('tab=orders') ? 'orders' : item.href.startsWith('/san-pham/') ? 'download'
        : item.href.startsWith('/tai-khoan') ? 'wallet' : 'bell'
      return <article key={item.id} className="notice-row" data-unread={!item.read_at || undefined}>
        <span className="notice-icon"><Icon name={icon} /></span>
        <div className="notice-copy">
          <button className="notice-open" disabled={busy} onClick={() => mark(item, true)}>
            <strong>{item.title}</strong>
            {!item.read_at && <span className="notice-dot" aria-label="Chưa đọc" role="img" />}
          </button>
          <p>{item.body}</p>
          <time dateTime={item.created_at}>{timestamp.format(new Date(item.created_at))}</time>
        </div>
        <div className="notice-actions">
          {!preview && <button className="notice-action" disabled={busy} onClick={() => mark(item, true)}>Xem chi tiết <Icon name="arrow" /></button>}
          {!item.read_at && <button className="notice-read" title="Đánh dấu đã đọc"
            aria-label={'Đánh dấu đã đọc: ' + item.title} disabled={busy} onClick={() => mark(item)}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6" /></svg>
            {!preview && 'Đánh dấu đã đọc'}
          </button>}
        </div>
      </article>
    })}
  </>
}

function MarkAll({ feed }: { feed: Feed }) {
  return <button className="notice-action" disabled={feed.busy || !feed.data?.unread_count}
    onClick={() => feed.mark()}>Đánh dấu tất cả đã đọc</button>
}

export function NotificationLink({ token }: { token: string }) {
  const details = useMenuDismiss()
  const request = useCallback<MemberRequest>(async (path, method = 'GET') => {
    const response = await fetch('/api/v1/' + path, { method, headers: { Authorization: 'Bearer ' + token } })
    if (!response.ok) throw Error('Không thể cập nhật thông báo.')
    return response.json()
  }, [token])
  const feed = useInbox(request)
  const count = feed.data?.unread_count ?? 0
  return <details className="notice-menu" name="header-menu" ref={details}
    onToggle={e => { if (e.currentTarget.open) refreshInboxes() }}
    onBlur={e => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false }}>
    <summary className="header-tool header-notifications" aria-label={`Thông báo${count ? ', ' + count + ' chưa đọc' : ''}`}
      title="Thông báo" aria-current={location.pathname === '/thong-bao' ? 'page' : undefined}>
      <Icon name="bell" />
      {count > 0 && <span className="notification-count">{count > 99 ? '99+' : count}</span>}
    </summary>
    <section className="notice-preview" aria-label="Thông báo gần đây">
      <div className="notice-head"><strong>Thông báo</strong><MarkAll feed={feed} /></div>
      <div className="notice-scroll"><NoticeList feed={feed} preview /></div>
      <a href="/thong-bao">Xem tất cả thông báo <Icon name="arrow" /></a>
    </section>
  </details>
}

export default function NotificationsPage() {
  const member = useMember()
  const [offset, setOffset] = useState(0)
  const [unread, setUnread] = useState(false)
  const feed = useInbox(member.session ? member.request : undefined, offset, unread)
  const { data, busy, loading } = feed
  useEffect(() => {
    if (data && offset && offset >= data.total) setOffset(Math.max(0, Math.ceil(data.total / 20) - 1) * 20)
  }, [data, offset])
  return <div className="customer-page notice-page" id="danh-muc">
    <header className="member-heading">
      <span className="member-icon"><Icon name="bell" /></span>
      <div><small>NOVIX</small><h1>Trung tâm thông báo</h1></div>
      {member.session && <button className="btn-secondary" disabled={busy || loading} onClick={refreshInboxes}>
        <Icon name="history" />{loading ? 'Đang tải…' : 'Làm mới'}
      </button>}
    </header>
    <section className="customer-panel">
      {member.loading ? <p role="status">Đang kết nối tài khoản…</p> : !member.session ? <div className="notice-empty">
        <p>Đăng nhập để xem thông báo riêng của bạn.</p>
        <a className="btn-primary" href="/tai-khoan?return_url=%2Fthong-bao">Đăng nhập</a>
        {member.error && <p role="alert">{member.error}</p>}
      </div> : <>
        <div className="notice-head">
          <div className="notice-filter" role="group" aria-label="Lọc thông báo">
            {[false, true].map(value => <button key={String(value)} aria-pressed={unread === value}
              onClick={() => { setUnread(value); setOffset(0) }}>
              {value ? 'Chưa đọc' : 'Tất cả'}{value && data && <span>{data.unread_count}</span>}
            </button>)}
          </div>
          <MarkAll feed={feed} />
        </div>
        <NoticeList feed={feed} unread={unread} />
        {data && data.total > 20 && <div className="customer-row">
          <button className="btn-secondary" disabled={!offset || busy} onClick={() => setOffset(offset - 20)}>Trang trước</button>
          <span>{offset + 1}–{Math.min(offset + 20,data.total)} / {data.total}</span>
          <button className="btn-secondary" disabled={offset + 20 >= data.total || busy} onClick={() => setOffset(offset + 20)}>Trang sau</button>
        </div>}
      </>}
    </section>
  </div>
}
