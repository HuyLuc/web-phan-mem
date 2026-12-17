import { confirmAdmin } from './AdminDialog'
import { useEffect, useRef, useState } from 'react'
import type { MemberRequest } from './customerApi'
import './console.css'
import { Icon } from './Novix'

type Props = { api: MemberRequest }
type Link = 'orders' | 'community' | 'waitlist' | 'webhooks'
type Status = {
  checked_at: string; disk_free_gib: number; ram_free_mib: number; issues: string[]
  backup_at: string | null; sync_at: string | null; reconcile_at: string | null
}
type Stats = {
  as_of: string; first_view_at: string | null; daily: Record<string, number>; pages: Record<string, number>
  views: number; customers: number; new: number; active: number; sales: number; revenue_vnd: number
  pending: number; confirmed: number; host: Status | null; stale: boolean; payment: string; mismatches: number
  mail_provider: string; mail_configured: boolean; last_mail: { at: string; accepted: boolean } | null
}
const pages: Record<string, string> = { home: 'Trang chủ', product: 'Sản phẩm', ideas: 'Ý tưởng', blog: 'Blog',
  about: 'Giới thiệu', help: 'Hỗ trợ và tài liệu', legal: 'Chính sách' }
const format = (value: number) => value.toLocaleString('vi-VN')
const date = (value?: string | null) => value ? new Date(value).toLocaleString('vi-VN',
  { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }) : 'Chưa có dữ liệu'

function useReport<T>(api: MemberRequest, path: string, body?: object) {
  const request = useRef(api)
  useEffect(() => { request.current = api }, [api])
  const [version, setVersion] = useState(0)
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const key = JSON.stringify(body)
  const refresh = () => setVersion(v => v + 1)
  useEffect(() => {
    let live = true
    setData(undefined)
    setError('')
    request.current(path, key ? 'POST' : 'GET', key ? JSON.parse(key) : undefined)
      .then(result => { if (live) setData(result) })
      .catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [path, key, version])
  const message = error ? <p role="alert">{error} <button className="btn-secondary" onClick={refresh}>Thử lại</button></p>
    : !data && <p role="status">Đang tải dữ liệu…</p>
  return { data, message, refresh }
}

function Operations({ data, open }: { data: Stats; open: (key: Link) => void }) {
  const { host, last_mail: mail, stale } = data
  const reconcile = host?.reconcile_at
  const overdue = !reconcile || Date.parse(data.as_of) - Date.parse(reconcile) > 1800000
  return <section className="nv-report-card">
    <h3>Vận hành</h3>
    <dl className="nv-health">
      <dt>Máy chủ <span className={host && !stale && !host.issues.length ? 'console-healthy' : ''}>{!host || stale ? 'Thiếu dữ liệu mới' : host.issues.length ? 'Cần kiểm tra' : 'Ổn định'}</span></dt>
      <dd>{host ? <>Kiểm tra lúc {date(host.checked_at)}<br />Còn {host.ram_free_mib} MiB RAM · {host.disk_free_gib} GiB đĩa
        {host.issues.map(item => <div key={item} className="nv-warning">{item}</div>)}</> : 'Đang chờ báo cáo máy chủ.'}</dd>
      <dt>Thanh toán <span>{data.payment === 'payos' ? 'payOS' : 'Chuyển khoản'}</span></dt>
      <dd>{data.payment === 'payos' && <div>Đối soát gần nhất · {date(reconcile)}
        {overdue && <div className="nv-warning">Chưa có đối soát trong 30 phút qua.</div>}</div>}
        <button className="nv-link" onClick={() => open('webhooks')}>{data.mismatches} khoản nạp lệch số tiền →</button></dd>
      <dt>Email <span>{data.mail_configured ? data.mail_provider : 'Chưa cấu hình'}</span></dt>
      <dd>{mail ? (mail.accepted ? 'Nhà cung cấp đã tiếp nhận' : 'Gửi thất bại') + ' · ' + date(mail.at) : 'Chưa ghi nhận lần gửi nào.'}</dd>
      <dt>Sao lưu</dt>
      <dd>Máy chủ · {date(host?.backup_at)}<br />Windows · {date(host?.sync_at)}</dd>
    </dl>
  </section>
}

function Traffic({ data }: { data: Stats }) {
  const rows = Object.entries(data.daily)
  const max = Math.max(1, ...Object.values(data.daily))
  const [selected, select] = useState(rows.length - 1)
  if (!rows.length) return <section className="nv-report-card"><h3>Lượt xem theo ngày</h3><p>Chưa có dữ liệu trong kỳ này.</p></section>
  const [day, count] = rows[selected]
  const label = (s: string) => s.slice(5).split('-').reverse().join('/')
  return <section className="nv-report-card">
    <div className="nv-report-row"><h3>Lượt xem theo ngày</h3><strong aria-live="polite">{label(day)} · {format(count)} lượt</strong></div>
    <div className="nv-chart">{rows.map(([key, value], i) =>
      <button key={key} aria-label={label(key) + ', ' + value + ' lượt xem'} aria-pressed={selected === i}
        onFocus={() => select(i)} onMouseEnter={() => select(i)} onClick={() => select(i)}>
        <span style={{ height: value * 100 / max + '%' }} />
      </button>)}</div>
    {rows.length === 7 ? <div className="console-days">{rows.map(([key]) => <small key={key}>{label(key)}</small>)}</div>
      : <div className="nv-report-row"><small>{label(rows[0][0])}</small><small>Hôm nay</small></div>}
    <h3>Nhóm trang</h3>
    {Object.entries(data.pages).sort((a, b) => b[1] - a[1]).map(([page, views]) =>
      <div className="nv-page-count" key={page}><span>{pages[page]}</span>
        <meter min={0} max={data.views} value={views} aria-label={pages[page]} /><strong>{format(views)}</strong></div>)}
    {!data.views && <p>Chưa có lượt xem trong kỳ này.</p>}
    <small>{data.first_view_at ? 'Ghi nhận lượt đầu tiên lúc ' + date(data.first_view_at) : 'Bộ đếm đang chờ lượt xem đầu tiên.'}</small>
  </section>
}

export function Overview({ api, open }: Props & { open: (key: Link) => void }) {
  const [days, setDays] = useState(7)
  const { data, message, refresh } = useReport<Stats>(api, 'overview?days=' + days)
  return <section className="nv-report">
    <div className="nv-report-row console-heading"><h2>Hoạt động trong kỳ</h2>
      <div className="customer-row"><select aria-label="Kỳ báo cáo" value={days} onChange={e => setDays(+e.target.value)}>
        <option value={7}>7 ngày qua</option><option value={30}>30 ngày qua</option></select>
        <button className="btn-secondary" onClick={refresh}>Làm mới</button></div></div>
    {message}
    {data && <>
      <div className="nv-stats">
        <div><Icon name="grid" />Lượt xem<strong>{format(data.views)}</strong><small>Trang công khai</small></div>
        <div><Icon name="user" />Khách mới<strong>{format(data.new)}</strong><small>Tổng {format(data.customers)} khách</small></div>
        <div><Icon name="zap" />Khách hoạt động<strong>{format(data.active)}</strong><small>Trong kỳ</small></div>
        <button onClick={() => open('orders')}><Icon name="wallet" />Doanh thu<strong>{format(data.revenue_vnd)} ₫</strong><small>{data.sales} đơn hoàn tất →</small></button>
        <button onClick={() => open('waitlist')}><Icon name="bell" />Chờ sản phẩm<strong>{format(data.confirmed)}</strong><small>Đã xác nhận →</small></button>
        <button onClick={() => open('community')}><Icon name="note" />Đề xuất<strong>{format(data.pending)}</strong><small>Chờ duyệt →</small></button>
      </div>
      <div className="nv-report-grid"><Traffic data={data} /><Operations data={data} open={open} /></div>
      <details><summary>Cách tính · Cập nhật lúc {date(data.as_of)} (giờ Việt Nam)</summary>
        <p>Kỳ báo cáo gồm hôm nay. Mỗi lần mở trang công khai được tính một lượt khi trang hiển thị. Bộ đếm bỏ qua tín hiệu từ chối theo dõi và một số bot. Lượt xem không phải số người duy nhất.</p>
        <p>Khách hoạt động là tài khoản khách còn hiệu lực đã đăng nhập hoặc làm mới phiên trong kỳ. Lượt xem và hoạt động chỉ được ghi nhận từ khi bật thống kê. Doanh thu tính theo ngày tạo đơn hoàn tất, loại trừ đơn đã hoàn tiền.</p>
        <p>Danh sách chờ và đề xuất là số hiện tại. Trạng thái email phản ánh lần gửi gần nhất, chưa xác minh thư đến hộp nhận.</p>
      </details>
    </>}
  </section>
}

function Pager({ offset, more, change }: { offset: number; more: boolean; change: (n: number) => void }) {
  if (!more && !offset) return null
  return <div className="customer-row"><button className="btn-secondary" disabled={!offset} onClick={() => change(offset - 20)}>Trang trước</button>
    Trang {1 + offset / 20}<button className="btn-secondary" disabled={!more} onClick={() => change(offset + 20)}>Trang sau</button></div>
}

type Subscriber = { id: string; email: string; confirmed: string | null; requested: string; expired: boolean }

export function Waitlist({ api }: Props) {
  const [query, setQuery] = useState({ email: '', status: 'all', offset: 0 })
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const { data, message, refresh } = useReport<{ total: number; items: Subscriber[] }>(api, 'subscribers/search', query)
  async function remove(row: Subscriber) {
    if (!await confirmAdmin('Xóa đăng ký', row.email + ' sẽ phải đăng ký lại để nhận tin.', true)) return
    setBusy(true)
    try {
      await api('subscribers/' + row.id, 'DELETE')
      setNotice('Đã xóa đăng ký nhận tin.')
      if (data?.items.length === 1 && query.offset) setQuery({ ...query, offset: query.offset - 20 })
      else refresh()
    } catch (e) { setNotice((e as Error).message) }
    finally { setBusy(false) }
  }
  return <section className="nv-report nv-report-card"><h2>Đăng ký nhận tin</h2>
    <form className="customer-row" onSubmit={e => {
      e.preventDefault()
      setNotice('')
      setQuery({ ...query, email: String(new FormData(e.currentTarget).get('email')).trim(), offset: 0 })
      refresh()
    }}>
      <input name="email" aria-label="Tìm theo email" placeholder="Tìm theo email" maxLength={255} />
      <select aria-label="Trạng thái đăng ký" disabled={busy} value={query.status}
        onChange={e => { setNotice(''); setQuery({ ...query, status: e.target.value, offset: 0 }) }}>
        <option value="all">Tất cả</option><option value="confirmed">Đã xác nhận</option>
        <option value="waiting">Chờ xác nhận</option><option value="expired">Hết hạn</option></select>
      <button className="btn-secondary" disabled={busy}>Tìm kiếm</button>
    </form>
    {notice && <p role="status">{notice}</p>}{message}
    {data && <><p>{data.total ? format(data.total) + ' địa chỉ' : 'Không có địa chỉ phù hợp.'}</p>
      {data.items.map(item => <article key={item.id} className="nv-record">
        <div><strong>{item.email}</strong><small>Đăng ký · {date(item.requested)}</small></div>
        <span>{item.confirmed ? 'Đã xác nhận · ' + date(item.confirmed) : item.expired ? 'Hết hạn' : 'Chờ xác nhận'}</span>
        <button className="btn-secondary" disabled={busy} onClick={() => remove(item)}>Hủy nhận tin</button>
      </article>)}
      <Pager offset={query.offset} more={query.offset + 20 < data.total} change={offset => setQuery({ ...query, offset })} /></>}
  </section>
}

const actions: Record<string, string> = {
  'offer.create': 'Tạo ưu đãi', 'offer.enable': 'Bật ưu đãi', 'offer.disable': 'Tắt ưu đãi',
  'product.create': 'Tạo sản phẩm', 'product.update': 'Sửa sản phẩm', 'product.discovery': 'Phân loại sản phẩm',
  'plan.create': 'Tạo gói giá', 'plan.update': 'Sửa gói giá', 'order.refund': 'Hoàn tiền', 'setting.update': 'Sửa cài đặt',
  'wallet.adjust': 'Điều chỉnh ví', 'license.manual': 'Cấp bản quyền', 'license.extend': 'Gia hạn bản quyền',
  'license.revoke': 'Thu hồi bản quyền', 'activation.revoke': 'Gỡ thiết bị', 'webhook.manual_credit': 'Ghi có thủ công',
  'support.reply': 'Phản hồi hỗ trợ', 'support.status': 'Đổi trạng thái hỗ trợ', 'review.moderate': 'Duyệt đánh giá',
  'release.publish': 'Đổi trạng thái phát hành', 'release.create': 'Tạo phiên bản', 'release.asset': 'Thêm tệp phát hành',
  'idea.public': 'Công khai đề xuất', 'idea.hidden': 'Ẩn đề xuất', 'idea.pending': 'Chờ duyệt đề xuất',
  'subscriber.remove': 'Hủy nhận tin', 'notice.start': 'Bắt đầu gửi bản tin', 'telemetry.status': 'Cập nhật báo cáo lỗi',
  'coupon.create': 'Tạo mã giảm giá', 'coupon.update': 'Sửa mã giảm giá', 'coupon.delete': 'Xóa mã giảm giá',
}
type Entry = { id: string; actor: string; at: string; action: string; target: string }

export function Activity({ api }: Props) {
  const [action, setAction] = useState('')
  const [offset, setOffset] = useState(0)
  const { data, message, refresh } = useReport<{ actions: string[]; more: boolean; items: Entry[] }>(
    api, 'audit?offset=' + offset + '&action=' + encodeURIComponent(action))
  return <section className="nv-report nv-report-card">
    <div className="nv-report-row"><h2>Hoạt động quản trị</h2>
      <div className="customer-row"><select aria-label="Loại thao tác" value={action} onChange={e => { setAction(e.target.value); setOffset(0) }}>
        <option value="">Tất cả thao tác</option>
        {(data?.actions || (action ? [action] : [])).map(key => <option key={key} value={key}>{actions[key] || key}</option>)}
      </select><button className="btn-secondary" onClick={refresh}>Làm mới</button></div></div>
    {message}
    {data && <>{!data.items.length && <p>Chưa có thao tác được ghi nhận.</p>}
      {data.items.map(item => <article key={item.id} className="nv-record">
        <div><strong>{actions[item.action] || item.action}</strong><small>{item.actor}</small></div>
        {item.action !== 'setting.update' && <small>Mã liên quan · {item.target}</small>}
        <time dateTime={item.at}>{date(item.at)}</time>
      </article>)}
      <Pager offset={offset} more={data.more} change={setOffset} /></>}
  </section>
}
