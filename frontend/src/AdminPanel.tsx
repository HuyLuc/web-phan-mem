import { confirmAdmin, RefundDialog } from './AdminDialog'
import { Icon } from './Novix'
import { useEffect, useState, type FormEvent } from 'react'
import { Overview, Activity, Waitlist, Monitor } from './Console'
import OfferAdmin from './OfferAdmin'
import CommunityAdmin from './CommunityAdmin'
import ProductLaunch from './ProductLaunch'
import ReleaseUpload from './ReleaseUpload'
import AdminOperations from './AdminOperations'
import SystemSettingsForm from './SystemSettingsForm'
import { SupportWorkspace } from './Support'
import ProductDiscovery from './ProductDiscovery'
import { AdminReviews } from './ProductReviews'
import './admin-workspace.css'
import './admin-forms.css'
import './admin-tables.css'
import './admin-forms.css'
import './admin-tables.css'

type Product = { id: string; slug: string; name: string; short_description: string; content_md: string; status: 'draft' | 'published' | 'archived'; is_free: boolean }
type Settings = Record<string, unknown>
type WebhookItem = {
  id: string
  provider: string
  external_tx_ref: string
  raw_payload: Record<string, unknown>
  match_status: string
  error_message: string | null
  processed_at: string
}
type OrderItem = {
  id: string
  order_code: string
  user_email: string
  product_name: string
  plan_name: string
  order_type: string
  amount_vnd: number
  status: string
  license_key: string | null
  refund_method: string | null
  refund_reason: string | null
  refunded_at: string | null
  created_at: string
}
type RevenueReport = {
  completed_revenue_vnd: number
  refunded_amount_vnd: number
  net_revenue_vnd: number
  total_orders: number
  completed_count: number
  refunded_count: number
}

type ReleaseAsset = {
  id: string
  platform: string
  file_type: string
  file_size_bytes: number
  sha256_hash: string
  r2_object_key: string
  tauri_signature: string | null
  created_at: string
}

type ReleaseItem = {
  id: string
  version: string
  changelog_md: string
  is_published: boolean
  published_at: string | null
  created_at: string
  assets: ReleaseAsset[]
}

type CouponItem = {
  id: string
  code: string
  discount_type: string
  discount_value: number
  max_discount_vnd: number | null
  min_order_amount_vnd: number
  max_uses: number
  used_count: number
  expires_at: string | null
  is_active: boolean
  product_id: string | null
  created_at: string
}

type AdminCommissionItem = {
  id: string
  referrer_id: string
  referrer_email: string
  referrer_name: string
  referred_user_id: string
  referred_user_email: string
  order_id: string
  order_amount_vnd: number
  commission_rate_percent: number
  commission_amount_vnd: number
  status: string
  created_at: string
}

type AdminAffiliateStats = {
  total_commissions_paid_vnd: number
  total_referral_orders: number
  active_referrers_count: number
  current_commission_rate_percent: number
  is_enabled: boolean
}

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })

const sections = [
  ['Điều hành', [['overview', 'Tổng quan', 'grid'], ['orders', 'Đơn hàng & hoàn tiền', 'orders'], ['webhooks', 'Đối soát VietQR', 'wallet']]],
  ['Cửa hàng', [['catalog', 'Sản phẩm', 'folder'], ['releases', 'Phiên bản & tệp cài', 'download'], ['offers', 'Ưu đãi & dùng thử', 'zap'], ['coupons', 'Mã giảm giá', 'note'], ['affiliate', 'Tiếp thị liên kết', 'affiliate']]],
  ['Khách hàng', [['waitlist', 'Danh sách chờ', 'user'], ['community', 'Cộng đồng', 'library'], ['reviews', 'Đánh giá', 'star'], ['support', 'Yêu cầu hỗ trợ', 'support']]],
  ['Hệ thống', [['monitor', 'Giám sát hệ thống', 'sliders'], ['operations', 'Giấy phép & báo cáo', 'shield'], ['activity', 'Nhật ký', 'history'], ['settings', 'Cấu hình', 'sliders']]],
] as const
type Tab = typeof sections[number][1][number][0]

export default function AdminPanel({ token, renew }: { token: string; renew: () => Promise<string> }) {
  const [tab, setTab] = useState<Tab>(() => {
    const initial = new URLSearchParams(window.location.search).get('tab')
    for (const [, items] of sections) {
      for (const [key] of items) if (key === initial) return key
    }
    return 'overview'
  })
  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [products, setProducts] = useState<Product[]>([])
  const [current, setCurrent] = useState('')
  const [catalogSelection, setCatalogSelection] = useState(0)
  const [settings, setSettings] = useState<Settings>({})
  const [webhookFilter, setWebhookFilter] = useState('')
  const [webhookOffset, setWebhookOffset] = useState(0)
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([])
  const [orderSearch, setOrderSearch] = useState('')
  const [orders, setOrders] = useState<OrderItem[]>([])
  const activeGroup = sections.find(([, items]) => items.some(([key]) => key === tab))!
  const activeItem = activeGroup[1].find(([key]) => key === tab)!
  const search = orderSearch.trim().toLocaleLowerCase('vi')
  const shownOrders = orders.filter(order => [order.order_code, order.user_email, order.product_name, order.plan_name]
    .some(value => value?.toLocaleLowerCase('vi').includes(search)))
  const [revenue, setRevenue] = useState<RevenueReport | null>(null)
  const [manualLogId, setManualLogId] = useState('')
  const [refund, setRefund] = useState<OrderItem | null>(null)
  const [refundError, setRefundError] = useState('')
  const [releases, setReleases] = useState<ReleaseItem[]>([])
  const [selectedRelId, setSelectedRelId] = useState<string>('')
  const [coupons, setCoupons] = useState<CouponItem[]>([])
  const [preview, setPreview] = useState({ code: '', amount: '' })
  const [couponLoading, setCouponLoading] = useState(false)
  const [couponDiscountType, setCouponDiscountType] = useState<'PERCENT' | 'FIXED_VND'>('PERCENT')
  const [affiliateCommissions, setAffiliateCommissions] = useState<AdminCommissionItem[]>([])
  const [affiliateStats, setAffiliateStats] = useState<AdminAffiliateStats | null>(null)
  const [affiliateLoading, setAffiliateLoading] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const setMessage = (text: string) => setNotice(text ? { text, error: false } : null)
  const showError = (text: string) => setNotice({ text, error: true })
  const [busy, setBusy] = useState(false)
  const product = products.find(item => item.id === current)

  async function api(path: string, method = 'GET', data?: object) {
    const send = (access: string) => fetch('/api/v1/admin/' + path, { method,
      headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' }, body: data && JSON.stringify(data) })
    let response = await send(token)
    if (response.status === 401) response = await send(await renew())
    const result = await response.json()
    if (!response.ok) throw Error((typeof result.detail === 'string' ? result.detail : result.detail?.message || 'Thao tác chưa thành công.') + (result.trace_id ? ' · Mã lỗi: ' + result.trace_id : ''))
    return result
  }

  async function loadWebhooks() {
    try {
      const items = await api('webhooks?' + webhookFilter + '&limit=50&offset=' + webhookOffset)
      setWebhooks(items)
    } catch (e) {
      showError((e as Error).message)
    }
  }

  async function loadOrders() {
    try {
      const [orderList, revData] = await Promise.all([
        api('orders'),
        api('reports/revenue'),
      ])
      setOrders(orderList)
      setRevenue(revData)
    } catch (e) {
      showError((e as Error).message)
    }
  }

  async function loadReleases(prodId: string) {
    if (!prodId) return
    try {
      const list = await api('products/' + prodId + '/releases')
      setReleases(list)
      setSelectedRelId(list[0]?.id || '')
    } catch (e) {
      showError((e as Error).message)
    }
  }

  useEffect(() => {
    Promise.all([api('products'), api('settings')]).then(([items, values]) => { setProducts(items); setSettings(values); setCatalogState('ready') })
      .catch(err => { showError(err.message); setCatalogState('error') })
  }, [])

  useEffect(() => {
    if (tab === 'webhooks') loadWebhooks()
    if (tab === 'orders') loadOrders()
    if (tab === 'releases' && current) loadReleases(current)
  }, [tab, current])

  async function save(event: FormEvent<HTMLFormElement>, action: (data: FormData) => Promise<void>) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setMessage('')
    try { await action(new FormData(event.currentTarget)); setMessage('Đã lưu thay đổi thành công.') }
    catch (err) { showError((err as Error).message) }
    finally { setBusy(false) }
  }

  async function handleRefund(e: FormEvent<HTMLFormElement>, orderId: string) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setMessage(''); setRefundError('')
    try {
      const form = new FormData(e.currentTarget)
      await api('orders/' + orderId + '/refund', 'POST', {
        refund_method: form.get('refund_method'),
        refund_reason: form.get('refund_reason'),
        admin_note: form.get('admin_note'),
      })
      setMessage('Đã hoàn tiền và thu hồi giấy phép.')
      setRefund(null)
      loadOrders()
    } catch (err) {
      setRefundError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function loadCoupons() {
    setCouponLoading(true)
    try {
      const res = await fetch('/api/v1/admin/coupons', {
        headers: { Authorization: 'Bearer ' + token },
      })
      const data = await res.json()
      if (Array.isArray(data)) setCoupons(data)
    } catch {
      showError('Không tải được danh sách mã giảm giá.')
    } finally {
      setCouponLoading(false)
    }
  }

  async function loadAffiliateData() {
    setAffiliateLoading(true)
    try {
      const [commsRes, statsRes] = await Promise.all([
        fetch('/api/v1/admin/affiliate/commissions', { headers: { Authorization: 'Bearer ' + token } }),
        fetch('/api/v1/admin/affiliate/stats', { headers: { Authorization: 'Bearer ' + token } }),
      ])
      if (commsRes.ok) {
        const comms = await commsRes.json()
        if (Array.isArray(comms)) setAffiliateCommissions(comms)
      }
      if (statsRes.ok) {
        const stats = await statsRes.json()
        setAffiliateStats(stats)
      }
    } catch {
      showError('Không tải được dữ liệu tiếp thị liên kết.')
    } finally {
      setAffiliateLoading(false)
    }
  }

  async function handleCreateCoupon(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    const fd = new FormData(e.currentTarget)
    const payload = {
      code: String(fd.get('code') || '').trim().toUpperCase(),
      discount_type: couponDiscountType,
      discount_value: Number(fd.get('discount_value')),
      max_discount_vnd: fd.get('max_discount_vnd') ? Number(fd.get('max_discount_vnd')) : null,
      min_order_amount_vnd: Number(fd.get('min_order_amount_vnd') || 0),
      max_uses: Number(fd.get('max_uses') || 0),
      expires_at: fd.get('expires_at') ? new Date(String(fd.get('expires_at'))).toISOString() : null,
      is_active: true,
      product_id: fd.get('product_id') ? String(fd.get('product_id')) : null,
    }
    try {
      const res = await fetch('/api/v1/admin/coupons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Không thể tạo mã giảm giá.')
      setMessage(`Đã tạo mã giảm giá ${payload.code} thành công!`)
      ;(e.target as HTMLFormElement).reset()
      loadCoupons()
    } catch (err) {
      showError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function toggleCoupon(id: string, currentStatus: boolean, code: string) {
    if (!await confirmAdmin(currentStatus ? 'Khóa mã' : 'Bật mã', 'Mã “' + code + '” sẽ được ' + (currentStatus ? 'khóa.' : 'bật lại.'), currentStatus)) return
    try {
      const res = await fetch(`/api/v1/admin/coupons/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ is_active: !currentStatus }),
      })
      if (!res.ok) throw new Error('Không thể cập nhật trạng thái mã.')
      setMessage(`Đã ${currentStatus ? 'khóa' : 'bật'} mã ${code}.`)
      loadCoupons()
    } catch (err) {
      showError((err as Error).message)
    }
  }

  async function deleteCoupon(id: string, code: string) {
    if (!await confirmAdmin("Xóa mã giảm giá", `Mã “${code}” sẽ bị xóa khỏi danh sách ưu đãi.`, true)) return
    try {
      const res = await fetch(`/api/v1/admin/coupons/${id}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + token },
      })
      if (!res.ok) throw new Error('Không thể xóa mã.')
      setMessage(`Đã xóa mã ${code}.`)
      loadCoupons()
    } catch (err) {
      showError((err as Error).message)
    }
  }

  useEffect(() => {
    if (tab === 'coupons') loadCoupons()
    if (tab === 'affiliate') loadAffiliateData()
  }, [tab])

  useEffect(() => {
    if (tab === 'releases' && !current && products.length) setCurrent(products[0].id)
  }, [tab, current, products])

  function selectTab(key: Tab) {
    if (key === tab) return
    setPreview({ code: '', amount: '' })
    setTab(key)
    setMessage('')
    const url = new URL(window.location.href)
    url.searchParams.set('tab', key)
    window.history.replaceState(window.history.state, '', url)
    if (window.scrollY) window.scrollTo({ top: 0, behavior: 'instant' })
  }

  return (
    <div className="admin-container">
      <nav className="console-menu" aria-label="Quản trị">
        {sections.map(([title, items]) => <div key={title}>
          <h2>{title}</h2>
          {items.map(([key, label, icon]) =>
            <button key={key} aria-current={key === tab ? 'page' : undefined} onClick={() => selectTab(key)}>
              <Icon name={icon} />{label}
            </button>)}
        </div>)}
        <select aria-label="Mục quản trị" value={tab} onChange={e => selectTab(e.target.value as Tab)}>
          {sections.map(([title, items]) => <optgroup key={title} label={title}>
            {items.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </optgroup>)}
        </select>
      </nav>
      <div className="console-content" id="console-content" tabIndex={-1}>
        <header className="console-page-heading">
          <Icon name={activeItem[2]} />
          <div><small>{activeGroup[0]}</small><h1>{activeItem[1]}</h1></div>
        </header>
        {notice && <div className="console-notice" role={notice.error ? 'alert' : 'status'}>
          <Icon name={notice.error ? 'help' : 'shield'} />
          <span>{notice.text}</span>
          <button type="button" aria-label="Đóng thông báo" onClick={() => setNotice(null)}>×</button>
        </div>}

      {tab === 'overview' ? <Overview api={api} open={selectTab} />
        : tab === 'offers' ? <OfferAdmin api={api} />
        : tab === 'monitor' ? <Monitor api={api} open={selectTab} />
        : tab === 'activity' ? <Activity api={api} />
        : tab === 'waitlist' ? <Waitlist api={api} />
        : tab === 'community' ? <CommunityAdmin api={api} products={products.filter(p => p.status === 'published')} /> : tab === 'reviews' ? <AdminReviews api={api} /> : tab === 'support' ? <SupportWorkspace request={api} admin /> : tab === 'operations' ? <AdminOperations api={api} token={token} renew={renew} products={products} /> : tab === 'catalog' ? (
        <div className="admin-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div className="account-card" style={{ padding: 24 }}>
            <h2 className="editor-title"><Icon name="folder" />{product ? 'Chỉnh sửa: ' + product.name : 'Thêm phần mềm mới'}</h2>
            <form key={catalogSelection + ':' + (product ? JSON.stringify(product) : 'new-product')} aria-label="Thông tin sản phẩm" onSubmit={e => save(e, async form => {
              const body = Object.fromEntries(form)
              const saved = await api(product ? 'products/' + product.id : 'products', product ? 'PUT' : 'POST', {
                ...body, is_free: form.get('is_free') === 'on'
              })
              setProducts(cur => product ? cur.map(p => p.id === saved.id ? saved : p) : [saved, ...cur])
              setCurrent(saved.id)
            })}>
              <fieldset className="editor-group">
                <legend>Thông tin cơ bản</legend>
                <label>Tên phần mềm<input name="name" placeholder="Nhập tên hiển thị" defaultValue={product?.name ?? ''} required /></label>
                <label>Đường dẫn sản phẩm
                  <span className="editor-slug"><span aria-hidden="true">/san-pham/</span><input name="slug" placeholder="ten-phan-mem" defaultValue={product?.slug ?? ''} required /></span>
                </label>
                <label>Mô tả ngắn<textarea name="short_description" rows={2} placeholder="Phần mềm giúp người dùng làm gì?" defaultValue={product?.short_description ?? ''} required /></label>
                <label>Nội dung chi tiết (Markdown)<textarea name="content_md" rows={5} placeholder="Tính năng, cấu hình tối thiểu và hướng dẫn kích hoạt…" defaultValue={product?.content_md ?? ''} /></label>
              </fieldset>
              <fieldset className="editor-group">
                <legend>Phát hành</legend>
                <label className="editor-check">
                  <input type="checkbox" name="is_free" defaultChecked={product?.is_free ?? false} />
                  <span>Phần mềm miễn phí</span>
                </label>
                <label>Trạng thái sản phẩm<select name="status" aria-label="Trạng thái sản phẩm" defaultValue={product?.status ?? 'draft'}>
                  <option value="published">Đã phát hành</option>
                  <option value="draft">Bản nháp</option>
                  <option value="archived">Lưu trữ</option>
                </select></label>
              </fieldset>
              <div className="editor-actions">
                <button className="btn-primary" disabled={busy}>Lưu thông tin</button>
                {product && <button type="button" className="btn-secondary" disabled={busy} onClick={() => setCurrent('')}>Hủy chọn</button>}
              </div>
            </form>
          </div>

          <div>
            {product ? <ProductLaunch key={'launch-' + product.id} product={product} api={api} openReleases={() => selectTab('releases')} />
              : <div className="editor-guide">
                <h2 className="editor-title"><Icon name="zap" />Chuẩn bị phát hành</h2>
                <ol>
                  <li><strong>Lưu bản nháp</strong>Điền thông tin và giữ trạng thái Bản nháp.</li>
                  <li><strong>Thiết lập sản phẩm</strong>Chọn hệ điều hành, thêm gói giá và tải bộ cài.</li>
                  <li><strong>Kiểm tra trước khi phát hành</strong>Thử cài đặt rồi chuyển sang Đã phát hành.</li>
                </ol>
              </div>}
            {current && <ProductDiscovery key={current} productId={current} api={api} />}
            <h3 className="editor-list-title">Sản phẩm hiện có <span>{products.length}</span></h3>
            {!products.length ? <p className="editor-empty">Sản phẩm sẽ xuất hiện ở đây sau khi lưu.</p> : <div className="tx-table-wrap">
              <table className="tx-table">
                <thead>
                  <tr>
                    <th scope="col">Tên ứng dụng</th>
                    <th scope="col">Loại</th>
                    <th scope="col">Trạng thái</th>
                    <th scope="col">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map(p => (
                    <tr key={p.id}>
                      <td data-label="Tên ứng dụng" style={{ fontWeight: 500 }}>{p.name}</td>
                      <td data-label="Loại">
                        <span className={`feature-pill ${p.is_free ? 'mint' : 'blue'}`} style={{ padding: '2px 8px', fontSize: 11 }}>
                          {p.is_free ? 'Miễn phí' : 'Bản quyền'}
                        </span>
                      </td>
                      <td data-label="Trạng thái" style={{ color: 'var(--color-fog)' }}>{p.status}</td>
                      <td data-label="Thao tác">
                        <button className="btn-secondary" disabled={busy} style={{ fontSize: 11, padding: '3px 8px' }} onClick={() => { setCurrent(p.id); setCatalogSelection(version => version + 1) }}>
                          Sửa
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>}
          </div>
        </div>
      ) : tab === 'orders' ? (
        <div>
          {/* Revenue Summary Widget */}
          {revenue && (
            <div className="admin-grid order-summary" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
              <div className="admin-stat-card">
                <div className="admin-stat-label">Doanh thu thuần</div>
                <div className="admin-stat-value" style={{ color: 'var(--color-mint-text)' }}>{money.format(revenue.net_revenue_vnd)}</div>
              </div>
              <div className="admin-stat-card">
                <div className="admin-stat-label">Tổng đã thu</div>
                <div className="admin-stat-value">{money.format(revenue.completed_revenue_vnd)}</div>
              </div>
              <div className="admin-stat-card">
                <div className="admin-stat-label">Đã hoàn tiền</div>
                <div className="admin-stat-value" style={{ color: 'var(--color-error-text)' }}>{money.format(revenue.refunded_amount_vnd)}</div>
              </div>
              <div className="admin-stat-card">
                <div className="admin-stat-label">Tổng đơn hàng</div>
                <div className="admin-stat-value">{revenue.total_orders} đơn</div>
              </div>
            </div>
          )}

          <div className="orders-heading">
            <h2>Danh sách đơn <span>{orders.length}</span></h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn-secondary" disabled={busy} onClick={async () => {
                setBusy(true); setMessage('')
                try {
                  const send = (access: string) => fetch('/api/v1/admin/reports/orders/export-csv', { headers: { Authorization: 'Bearer ' + access } })
                  let response = await send(token)
                  if (response.status === 401) response = await send(await renew())
                  if (!response.ok) throw Error('Không xuất được báo cáo CSV. Vui lòng thử lại.')
                  const url = URL.createObjectURL(await response.blob())
                  const link = document.createElement('a')
                  link.href = url; link.download = 'bao_cao_don_hang.csv'; link.click()
                  setTimeout(() => URL.revokeObjectURL(url), 1000)
                  setMessage('Đã tải báo cáo CSV.')
                } catch (e) { showError((e as Error).message) }
                finally { setBusy(false) }
              }}><Icon name="download" width="15" height="15" /> Xuất CSV</button>
              <button className="btn-secondary" onClick={loadOrders}>Làm mới</button>
            </div>
          </div>

          <label className="order-search"><Icon name="search" />
            <input type="search" aria-label="Tìm đơn hàng" placeholder="Mã đơn, email, sản phẩm…" value={orderSearch} onChange={e => setOrderSearch(e.target.value)} />
            <span role="status">{shownOrders.length} đơn</span>
          </label>
          <div className="tx-table-wrap">
            <table className="tx-table">
              <thead>
                <tr>
                  <th scope="col">Mã đơn</th>
                  <th scope="col">Khách hàng</th>
                  <th scope="col">Sản phẩm / Gói</th>
                  <th scope="col">Số tiền</th>
                  <th scope="col">Trạng thái</th>
                  <th scope="col">Ngày đặt</th>
                  <th scope="col">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {shownOrders.length > 0 ? (
                  shownOrders.map(o => (
                    <tr key={o.id}>
                      <td data-label="Mã đơn" style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{o.order_code}</td>
                      <td data-label="Khách hàng" style={{ fontSize: 12 }}>{o.user_email}</td>
                      <td data-label="Sản phẩm / Gói">
                        <strong>{o.product_name}</strong>
                        <div style={{ fontSize: 11, color: 'var(--color-fog)' }}>{o.plan_name}</div>
                      </td>
                      <td data-label="Số tiền" style={{ fontWeight: 600 }}>{money.format(o.amount_vnd)}</td>
                      <td data-label="Trạng thái">
                        <span className={`feature-pill ${o.status === 'COMPLETED' ? 'mint' : 'tangerine'}`} style={{ padding: '2px 8px', fontSize: 11 }}>
                          {o.status === 'COMPLETED' ? 'Hoàn tất' : 'Đã hoàn tiền'}
                        </span>
                      </td>
                      <td data-label="Ngày đặt" style={{ color: 'var(--color-fog)', fontSize: 12 }}>{new Date(o.created_at).toLocaleDateString('vi-VN')}</td>
                      <td data-label="Thao tác">
                        {o.status === 'COMPLETED' ? (
                          <button
                            className="btn-secondary refund-trigger"
                            onClick={() => { setRefundError(''); setRefund(o) }}
                          >
                            Hoàn tiền
                          </button>
                        ) : (
                          <span style={{ fontSize: 11, color: 'var(--color-fog)' }}>Đã hoàn</span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 24, color: 'var(--color-fog)' }}>
                      {search ? 'Không tìm thấy đơn hàng phù hợp.' : 'Chưa có đơn hàng nào được ghi nhận.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Refund Modal */}
          {refund && (
            <RefundDialog busy={busy} cancel={() => setRefund(null)}>
              <div className="refund-summary"><strong>{refund.order_code}</strong><b>{money.format(refund.amount_vnd)}</b>
                <span>{refund.user_email} · {refund.product_name} · {refund.plan_name}</span>
              </div>
              <form onSubmit={e => handleRefund(e, refund.id)}>
                  <label>
                    Hình thức hoàn tiền
                    <select name="refund_method" style={{ padding: '8px 12px', border: '1px solid var(--color-ash)', borderRadius: 6, width: '100%' }}>
                      <option value="WALLET">Hoàn vào Ví số dư tài khoản</option>
                      <option value="BANK_TRANSFER">Hoàn trực tiếp qua tài khoản Ngân hàng</option>
                    </select>
                  </label>
                  <label>
                    Lý do hoàn tiền (bắt buộc)
                    <textarea name="refund_reason" rows={2} required placeholder="Ví dụ: Không tương thích phần mềm, lỗi kỹ thuật..." />
                  </label>
                  <label>
                    Ghi chú quản trị
                    <input name="admin_note" placeholder="Mã giao dịch đối soát ngân hàng..." />
                  </label>
                <p className="refund-warning">Hoàn tiền sẽ thu hồi giấy phép và hủy kích hoạt ngay trên tất cả thiết bị liên quan.</p>
                {refundError && <p role="alert">{refundError}</p>}
                <div className="dialog-actions">
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => setRefund(null)}>Hủy</button>
                  <button className="btn-primary confirm-danger" disabled={busy}>{busy ? 'Đang xử lý…' : 'Hoàn tiền và thu hồi'}</button>
                </div>
              </form>
            </RefundDialog>
          )}
        </div>
      ) : tab === 'coupons' ? (
        <div className="admin-grid coupon-layout">
          <div className="account-card" style={{ padding: 20 }}>
            <h2 className="editor-title"><Icon name="note" />Tạo mã giảm giá</h2>
            <form className="coupon-editor" onSubmit={handleCreateCoupon} onReset={() => setPreview({ code: '', amount: '' })}>
              <div className="coupon-preview">
                <small>Xem trước</small>
                <strong>{preview.code.trim().toUpperCase() || 'MÃ ƯU ĐÃI'}</strong>
                <span>{preview.amount ? 'Giảm ' + (couponDiscountType === 'PERCENT' ? preview.amount + '%' : money.format(Number(preview.amount))) : 'Chưa nhập mức giảm'}</span>
              </div>
              <fieldset className="editor-group">
                <legend>Mức ưu đãi</legend>
                <label>
                  Mã giảm giá
                  <input
                    name="code"
                    placeholder="Ví dụ: SALE20"
                    onInput={e => setPreview({ ...preview, code: e.currentTarget.value })}
                    required
                    style={{ textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}
                  />
                </label>

                <label>
                  Loại chiết khấu
                  <select
                    value={couponDiscountType}
                    onChange={e => setCouponDiscountType(e.target.value as 'PERCENT' | 'FIXED_VND')}
                  >
                    <option value="PERCENT">Giảm theo % (Phần trăm)</option>
                    <option value="FIXED_VND">Giảm theo số tiền cố định (VNĐ)</option>
                  </select>
                </label>

                <label>
                  {couponDiscountType === 'PERCENT' ? 'Phần trăm giảm (%)' : 'Số tiền giảm (VNĐ)'}
                  <input
                    name="discount_value"
                    onInput={e => setPreview({ ...preview, amount: e.currentTarget.value })}
                    type="number"
                    min="1"
                    max={couponDiscountType === 'PERCENT' ? 100 : undefined}
                    placeholder={couponDiscountType === 'PERCENT' ? 'VD: 20' : 'VD: 50000'}
                    required
                  />
                </label>

                {couponDiscountType === 'PERCENT' && (
                  <label>
                    Mức giảm tối đa (₫)
                    <input name="max_discount_vnd" type="number" min="1000" step="1000" placeholder="Không giới hạn" />
                  </label>
                )}
              </fieldset>
              <fieldset className="editor-group">
                <legend>Điều kiện áp dụng</legend>
                <label>
                  Đơn hàng tối thiểu (₫)
                  <input name="min_order_amount_vnd" type="number" min="0" defaultValue="0" step="1000" />
                </label>

                <label>
                  Giới hạn lượt dùng (0 = không giới hạn)
                  <input name="max_uses" type="number" min="0" defaultValue="0" />
                </label>

                <label>
                  Áp dụng cho sản phẩm
                  <select name="product_id" defaultValue="">
                    <option value="">Tất cả sản phẩm</option>
                    {products.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>

                <label>
                  Ngày hết hạn (không bắt buộc)
                  <input name="expires_at" type="datetime-local" />
                </label>
              </fieldset>
              <button className="btn-primary" disabled={busy}>
                Tạo mã giảm giá →
              </button>
            </form>
          </div>

          <div>
            <div className="console-toolbar">
              <h2>
                Danh sách mã ưu đãi ({coupons.length})
              </h2>
              <button className="btn-secondary" onClick={loadCoupons} disabled={couponLoading}>
                {couponLoading ? 'Đang tải…' : 'Làm mới'}
              </button>
            </div>

            <p className="coupon-scroll-hint" id="coupon-scroll-hint">Vuốt ngang bảng để xem đủ thông tin và các nút thao tác.</p>
            <div className="tx-table-wrap coupon-table-scroll" role="region" aria-label="Danh sách mã giảm giá" aria-describedby="coupon-scroll-hint" tabIndex={0}>
              <table className="tx-table">
                <thead>
                  <tr>
                    <th scope="col">Mã ưu đãi</th>
                    <th scope="col">Ưu đãi</th>
                    <th scope="col">Áp dụng</th>
                    <th scope="col">Lượt dùng</th>
                    <th scope="col">Hạn dùng</th>
                    <th scope="col">Trạng thái</th>
                    <th scope="col">Hành động</th>
                  </tr>
                </thead>
                <tbody>
                  {coupons.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', color: 'var(--color-fog)', padding: 32 }}>
                        Chưa có mã giảm giá. Tạo mã đầu tiên để bắt đầu.
                      </td>
                    </tr>
                  ) : (
                    coupons.map(c => {
                      const isExpired = c.expires_at && new Date(c.expires_at) < new Date()
                      return (
                        <tr key={c.id}>
                          <td data-label="Mã ưu đãi">
                            <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-electric-blue)' }}>
                              {c.code}
                            </strong>
                          </td>
                          <td data-label="Ưu đãi">
                            <span style={{ fontWeight: 600 }}>
                              {c.discount_type === 'PERCENT' ? `${c.discount_value}%` : money.format(c.discount_value)}
                            </span>
                            {c.max_discount_vnd && (
                              <div style={{ fontSize: 11, color: 'var(--color-fog)' }}>
                                Tối đa {money.format(c.max_discount_vnd)}
                              </div>
                            )}
                          </td>
                          <td data-label="Áp dụng" style={{ fontSize: 12, color: 'var(--color-fog)' }}>
                            {c.min_order_amount_vnd > 0 ? `Đơn từ ${money.format(c.min_order_amount_vnd)}` : 'Mọi đơn'}
                          </td>
                          <td data-label="Lượt dùng">
                            <span style={{ fontWeight: 500 }}>
                              {c.used_count}/{c.max_uses === 0 ? '∞' : c.max_uses}
                            </span>
                          </td>
                          <td data-label="Hạn dùng" style={{ fontSize: 12, color: isExpired ? 'var(--color-error-text)' : 'var(--color-fog)' }}>
                            {c.expires_at ? new Date(c.expires_at).toLocaleDateString('vi-VN') : 'Vĩnh viễn'}
                            {isExpired && <span style={{ display: 'block', fontSize: 10, color: 'var(--color-error-text)' }}>Hết hạn</span>}
                          </td>
                          <td data-label="Trạng thái">
                            <span
                              className={`feature-pill ${c.is_active && !isExpired ? 'mint' : 'tangerine'}`}
                              style={{ fontSize: 11, padding: '2px 8px' }}
                            >
                              {c.is_active && !isExpired ? 'Đang bật' : 'Tạm khóa'}
                            </span>
                          </td>
                          <td data-label="Hành động">
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ fontSize: 11, padding: '2px 8px' }}
                                onClick={() => toggleCoupon(c.id, c.is_active, c.code)}
                              >
                                {c.is_active ? 'Khóa' : 'Bật'}
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ fontSize: 11, padding: '2px 6px', color: 'var(--color-error-text)' }}
                                aria-label={'Xóa mã ' + c.code} onClick={() => deleteCoupon(c.id, c.code)}
                              >
                                Xóa
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : tab === 'webhooks' ? (
        <div className="account-card console-payments">
          <div className="console-toolbar">
            <h2>Nhật ký thanh toán</h2>
            <button className="btn-secondary" onClick={() => loadWebhooks()}>Làm mới</button>
          </div>

          <form className="console-filter" onSubmit={async e => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            const params = new URLSearchParams()
            for (const key of ['provider','match_status']) if (form.get(key)) params.set(key, String(form.get(key)))
            setBusy(true)
            setNotice(null)
            try {
              const items = await api('webhooks?' + params + '&limit=50&offset=0')
              setWebhookFilter(params.toString()); setWebhookOffset(0)
              setWebhooks(items)
            } catch (error) { showError((error as Error).message) }
            finally { setBusy(false) }
          }}>
            <label>Nhà cung cấp<input name="provider" /></label>
            <label>Trạng thái<select name="match_status"><option value="">Tất cả</option>{['UNMATCHED','REUSED_QR','MATCHED','MANUAL_RESOLVED'].map(value => <option key={value}>{value}</option>)}</select></label>
            <button className="btn-primary" disabled={busy}>Lọc giao dịch</button>
          </form>
          {manualLogId && <form key={manualLogId} onSubmit={e => save(e, async form => {
            await api('webhooks/' + manualLogId + '/manual-credit','POST', {
              user_email: String(form.get('user_email')).trim(), amount_vnd: Number(form.get('amount_vnd')), admin_note: String(form.get('admin_note')).trim()
            })
            setManualLogId(''); await loadWebhooks()
          })}>
            <h3>Gán giao dịch {webhooks.find(item => item.id === manualLogId)?.external_tx_ref} cho khách</h3>
            <p>Chỉ dùng số tiền thực nhận từ ngân hàng. Server kiểm tra khớp tiền và chống cộng trùng.</p>
            <label>Email khách<input name="user_email" type="email" required /></label>
            <label>Tiền thực nhận (VNĐ)<input name="amount_vnd" type="number" min={1} step={1} required /></label>
            <label>Lý do bắt buộc<input name="admin_note" minLength={3} maxLength={1000} required /></label>
            <button disabled={busy}>Gán giao dịch và cộng đúng tiền vào ví</button>
            <button type="button" onClick={() => setManualLogId('')}>Hủy</button>
          </form>}
          {(webhookOffset > 0 || webhooks.length >= 50) && <nav aria-label="Phân trang webhook">
            <button disabled={busy || webhookOffset === 0} onClick={async () => { const next=Math.max(0,webhookOffset-50); setWebhookOffset(next); try { setWebhooks(await api('webhooks?'+webhookFilter+'&limit=50&offset='+next)) } catch(e) { showError((e as Error).message) } }}>Trang trước</button>
            <button disabled={busy || webhooks.length < 50} onClick={async () => { const next=webhookOffset+50; setWebhookOffset(next); try { setWebhooks(await api('webhooks?'+webhookFilter+'&limit=50&offset='+next)) } catch(e) { showError((e as Error).message) } }}>Trang sau</button>
          </nav>}
          <div className="tx-table-wrap">
            <table className="tx-table">
              <thead>
                <tr>
                  <th scope="col">Thời gian</th>
                  <th scope="col">Cổng TT</th>
                  <th scope="col">Mã GD Đối tác</th>
                  <th scope="col">Trạng thái đối soát</th>
                  <th scope="col">Ghi chú / Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {webhooks.length > 0 ? (
                  webhooks.map(wh => (
                    <tr key={wh.id}>
                      <td data-label="Thời gian" style={{ color: 'var(--color-fog)' }}>{new Date(wh.processed_at).toLocaleString('vi-VN')}</td>
                      <td data-label="Cổng TT"><span className="os-pill">{wh.provider}</span></td>
                      <td data-label="Mã GD Đối tác" style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{wh.external_tx_ref}</td>
                      <td data-label="Trạng thái đối soát">
                        <span className={`feature-pill ${wh.match_status === 'MATCHED' ? 'mint' : wh.match_status === 'PENDING' ? 'tangerine' : 'blue'}`} style={{ padding: '2px 8px', fontSize: 11 }}>
                          {wh.match_status}
                        </span>
                      </td>
                      <td data-label="Ghi chú / Thao tác">
                        {wh.match_status === 'UNMATCHED' ? (
                          <button
                            className="btn-primary"
                            style={{ fontSize: 11, padding: '4px 8px' }}
                            onClick={() => setManualLogId(wh.id)}
                          >
                            Cộng ví thủ công
                          </button>
                        ) : (
                          <span style={{ color: 'var(--color-mint-text)', fontSize: 12 }}>✓ Đã xử lý</span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: 24, color: 'var(--color-fog)' }}>
                      Chưa có giao dịch phù hợp.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'releases' && !products.length ? (
        <section className="customer-panel console-empty">
          {catalogState === 'error' ? <p role="alert">Không tải được danh sách sản phẩm. <button className="btn-secondary" onClick={() => window.location.reload()}>Tải lại</button></p> : catalogState === 'ready' ? <>
            <h2>Thêm sản phẩm đầu tiên</h2>
            <p>Lưu sản phẩm dưới dạng bản nháp để tạo phiên bản và tải bộ cài lên.</p>
            <button className="btn-primary" onClick={() => selectTab('catalog')}>Thêm sản phẩm <Icon name="arrow" /></button>
          </> : <p role="status">Đang tải sản phẩm…</p>}
        </section>
      ) : tab === 'releases' ? (
        <div>
          <div className="release-toolbar">
            <div className="release-product-picker">
              <h2>Chọn sản phẩm</h2>
              <select aria-label="Sản phẩm cần quản lý"
                value={current}
                onChange={e => {
                  setCurrent(e.target.value)
                }}
                style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid var(--color-ash)', fontSize: 13 }}
              >
                {products.map(p => (
                  <option key={p.id} value={p.id}>{p.name} ({p.slug})</option>
                ))}
              </select>
            </div>
            <button className="btn-secondary" onClick={() => loadReleases(current)}>Làm mới</button>
          </div>

          <div className="admin-grid release-columns" style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 24 }}>
            <div>
              <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-midnight-ink)', margin: '0 0 12px' }}>
                Các phiên bản
              </h3>
              {releases.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {releases.map(rel => (
                    <div
                      key={rel.id}
                      style={{
                        border: selectedRelId === rel.id ? '2px solid var(--color-electric-blue)' : '1px solid var(--color-ash)',
                        borderRadius: 8,
                        padding: 16,
                        background: 'var(--color-subtle-bg)',
                      }}
                    >
                      <button type="button" className="release-select" aria-label={'Chọn phiên bản ' + rel.version} aria-pressed={selectedRelId === rel.id} aria-controls="release-upload-panel" onClick={() => setSelectedRelId(rel.id)}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong style={{ fontSize: 15, color: 'var(--color-electric-blue)' }}>v{rel.version}</strong>
                          <span className={`feature-pill ${rel.is_published ? 'mint' : 'tangerine'}`} style={{ fontSize: 10, padding: '1px 6px' }}>
                            {rel.is_published ? 'Đã phát hành' : 'Bản nháp'}
                          </span>
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--color-fog)' }}>
                          {rel.published_at ? new Date(rel.published_at).toLocaleDateString('vi-VN') : '—'}
                        </span>
                      </button>
                      <button type="button" className="btn-secondary" disabled={busy || (!rel.is_published && (!rel.assets.some(asset => asset.file_type === 'installer') || rel.assets.some(asset => asset.file_type === 'updater_bundle' && !asset.tauri_signature)))} onClick={async () => {
                        if (!await confirmAdmin(rel.is_published ? 'Ẩn phiên bản' : 'Phát hành', (product?.name || '') + ' · v' + rel.version + (rel.is_published ? ' sẽ bị ẩn khỏi kênh tải và cập nhật.' : ' sẽ được công khai. Hãy kiểm tra bộ cài, mã băm và chữ ký trước khi tiếp tục.'), rel.is_published)) return
                        setBusy(true); setMessage('')
                        try { await api('releases/'+rel.id,'PATCH',{is_published:!rel.is_published}); await loadReleases(current); setMessage(rel.is_published ? 'Đã ẩn phiên bản.' : 'Đã phát hành phiên bản.') }
                        catch(err) { showError((err as Error).message) }
                        finally { setBusy(false) }
                      }}>{rel.is_published ? 'Ẩn phát hành' : 'Phát hành sau kiểm tra'}</button>
                      <p style={{ fontSize: 12, color: 'var(--color-charcoal)', margin: '0 0 10px', whiteSpace: 'pre-line' }}>
                        {rel.changelog_md || 'Không có mô tả thay đổi.'}
                      </p>

                      <div style={{ borderTop: '1px solid var(--color-ash)', paddingTop: 8 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-midnight-ink)', marginBottom: 6 }}>
                          Bộ cài và gói cập nhật ({rel.assets.length}):
                        </div>
                        {rel.assets.length === 0 ? (
                          <div style={{ fontSize: 11, color: 'var(--color-fog)', fontStyle: 'italic' }}>
                            Chưa có bộ cài. Chọn phiên bản này để tải tệp lên.
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {rel.assets.map(a => (
                              <div
                                key={a.id}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  background: 'var(--color-canvas-white)',
                                  padding: '6px 10px',
                                  borderRadius: 4,
                                  border: '1px solid var(--color-ash)',
                                  fontSize: 11,
                                }}
                              >
                                <div>
                                  <strong>{a.platform}</strong> · <span style={{ color: 'var(--color-fog)' }}>{a.file_type}</span> · {(a.file_size_bytes / 1024 / 1024).toFixed(1)} MB
                                  <div style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-fog)', fontSize: 10 }}>
                                    {a.r2_object_key}
                                  </div>
                                </div>
                                <span style={{ color: a.tauri_signature ? 'var(--color-success-text)' : 'var(--color-fog)' }}>
                                  {a.tauri_signature ? '✓ Kèm chữ ký Tauri' : 'Chưa có chữ ký'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ padding: 32, textAlign: 'center', color: 'var(--color-fog)', border: '1px dashed var(--color-ash)', borderRadius: 8 }}>
                  Sản phẩm này chưa có phiên bản nào.
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div className="account-card" style={{ padding: 20 }}>
                <h3 className="editor-title"><Icon name="download" />Tạo phiên bản mới</h3>
                <form onSubmit={e => save(e, async form => {
                  if (!current) throw new Error('Vui lòng chọn sản phẩm trước.')
                  const version = form.get('version') as string
                  const changelog_md = form.get('changelog_md') as string
                  const is_published = form.get('is_published') === 'on'
                  await api('products/' + current + '/releases', 'POST', { version, changelog_md, is_published })
                  await loadReleases(current)
                })}>
                  <label>
                    Số phiên bản
                    <input name="version" required placeholder="1.0.0" pattern="^[0-9]+\.[0-9]+\.[0-9]+.*$" />
                  </label>
                  <label>
                    Nhật ký thay đổi (Markdown)
                    <textarea name="changelog_md" rows={3} placeholder="- Sửa lỗi hiệu năng&#10;- Bổ sung tính năng mới" />
                  </label>
                  <p>Phiên bản được lưu dưới dạng bản nháp. Hãy tải lên và kiểm tra bộ cài trước khi phát hành.</p>
                  <button className="btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>
                    Tạo bản nháp
                  </button>
                </form>
              </div>

              {selectedRelId && (
                <div id="release-upload-panel" className="account-card" style={{ padding: 20 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 600, margin: '0 0 12px' }}>
                    Thêm tệp vào phiên bản đã chọn
                  </h3>

                  <ReleaseUpload key={selectedRelId} api={api} releaseId={selectedRelId} onSaved={() => loadReleases(current)} />

                </div>
              )}
            </div>
          </div>
        </div>
      ) : tab === 'affiliate' ? (
        <div style={{ display: 'grid', gap: 20 }}>
          {/* Stats row */}
          <div className="admin-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
            <div className="account-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--color-fog)' }}>Tổng hoa hồng đã chi trả</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-mint-text)', marginTop: 4 }}>
                {affiliateStats ? money.format(affiliateStats.total_commissions_paid_vnd) : '0 ₫'}
              </div>
            </div>
            <div className="account-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--color-fog)' }}>Số đơn hàng qua giới thiệu</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-midnight-ink)', marginTop: 4 }}>
                {affiliateStats ? affiliateStats.total_referral_orders : 0} <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--color-fog)' }}>đơn</span>
              </div>
            </div>
            <div className="account-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--color-fog)' }}>Cộng tác viên đang hoạt động</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-electric-blue)', marginTop: 4 }}>
                {affiliateStats ? affiliateStats.active_referrers_count : 0} <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--color-fog)' }}>CTV</span>
              </div>
            </div>
            <div className="account-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--color-fog)' }}>Tỷ lệ hoa hồng trích thưởng</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-midnight-ink)', marginTop: 4 }}>
                {affiliateStats ? affiliateStats.current_commission_rate_percent : 10}%
              </div>
            </div>
          </div>

          {/* Commissions table */}
          <div className="account-card" style={{ padding: 20 }}>
            <div className="console-toolbar">
              <h2>
                Lịch sử hoa hồng
              </h2>
              <button className="btn-secondary" onClick={loadAffiliateData} style={{ fontSize: 12, padding: '4px 10px' }}>
                Làm mới
              </button>
            </div>

            {affiliateLoading ? (
              <div style={{ padding: 32, textAlign: 'center', color: 'var(--color-fog)' }}>Đang tải dữ liệu…</div>
            ) : affiliateCommissions.length > 0 ? (
              <div className="tx-table-wrap">
                <table className="tx-table">
                  <thead>
                    <tr>
                      <th scope="col">Thời gian</th>
                      <th scope="col">Người giới thiệu (CTV)</th>
                      <th scope="col">Khách hàng mua</th>
                      <th scope="col">Giá trị đơn hàng</th>
                      <th scope="col">Tỷ lệ</th>
                      <th scope="col">Hoa hồng trích</th>
                      <th scope="col">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {affiliateCommissions.map(comm => (
                      <tr key={comm.id}>
                        <td data-label="Thời gian" style={{ color: 'var(--color-fog)' }}>{new Date(comm.created_at).toLocaleString('vi-VN')}</td>
                        <td data-label="Người giới thiệu (CTV)">
                          <strong>{comm.referrer_name}</strong>
                          <div style={{ fontSize: 11, color: 'var(--color-fog)', fontFamily: 'var(--font-mono)' }}>{comm.referrer_email}</div>
                        </td>
                        <td data-label="Khách hàng mua" style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{comm.referred_user_email}</td>
                        <td data-label="Giá trị đơn hàng">{money.format(comm.order_amount_vnd)}</td>
                        <td data-label="Tỷ lệ">{comm.commission_rate_percent}%</td>
                        <td data-label="Hoa hồng trích" style={{ fontWeight: 600, color: 'var(--color-mint-text)' }}>+{money.format(comm.commission_amount_vnd)}</td>
                        <td data-label="Trạng thái">
                          <span className="feature-pill mint" style={{ padding: '2px 6px', fontSize: 11 }}>
                            Đã cộng ví CTV
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ padding: 32, textAlign: 'center', color: 'var(--color-fog)', border: '1px dashed var(--color-ash)', borderRadius: 8 }}>
                Chưa có giao dịch hoa hồng tiếp thị liên kết nào được ghi nhận.
              </div>
            )}
          </div>
        </div>
      ) : (
        <SystemSettingsForm settings={settings} api={api} onSaved={(key, value) => setSettings(previous => ({ ...previous, [key]: value }))} />
      )}
      </div>
    </div>
  )
}
