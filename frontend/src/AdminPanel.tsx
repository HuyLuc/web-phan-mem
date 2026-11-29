import { useEffect, useState, type FormEvent } from 'react'

type Product = { id: string; slug: string; name: string; short_description: string; content_md: string; status: string; is_free: boolean }
type Plan = { id: string; code: string; name: string; price_vnd: number; duration_days: number | null; max_devices: number; is_active: boolean }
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

export default function AdminPanel({ token, renew }: { token: string; renew: () => Promise<string> }) {
  const [tab, setTab] = useState<'catalog' | 'orders' | 'coupons' | 'webhooks' | 'releases' | 'affiliate' | 'settings'>('catalog')
  const [products, setProducts] = useState<Product[]>([])
  const [current, setCurrent] = useState('')
  const [plans, setPlans] = useState<Plan[]>([])
  const [planId, setPlanId] = useState('')
  const [settings, setSettings] = useState<Settings>({})
  const [key, setKey] = useState('maintenance_mode')
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([])
  const [orders, setOrders] = useState<OrderItem[]>([])
  const [revenue, setRevenue] = useState<RevenueReport | null>(null)
  const [manualLogId, setManualLogId] = useState('')
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null)
  const [releases, setReleases] = useState<ReleaseItem[]>([])
  const [selectedRelId, setSelectedRelId] = useState<string>('')
  const [uploadUrlInfo, setUploadUrlInfo] = useState<{ object_key: string; upload_url: string } | null>(null)
  const [coupons, setCoupons] = useState<CouponItem[]>([])
  const [couponLoading, setCouponLoading] = useState(false)
  const [couponDiscountType, setCouponDiscountType] = useState<'PERCENT' | 'FIXED_VND'>('PERCENT')
  const [affiliateCommissions, setAffiliateCommissions] = useState<AdminCommissionItem[]>([])
  const [affiliateStats, setAffiliateStats] = useState<AdminAffiliateStats | null>(null)
  const [affiliateLoading, setAffiliateLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const product = products.find(item => item.id === current)
  const plan = plans.find(item => item.id === planId)

  // Preview tab cho kiểm thử / chụp ảnh
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('tab') === 'webhooks') setTab('webhooks')
    if (params.get('tab') === 'orders') setTab('orders')
  }, [])

  async function api(path: string, method = 'GET', data?: object) {
    const send = (access: string) => fetch('/api/v1/admin/' + path, { method,
      headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' }, body: data && JSON.stringify(data) })
    let response = await send(token)
    if (response.status === 401) response = await send(await renew())
    const result = await response.json()
    if (!response.ok) throw Error(result.detail || 'Thao tác chưa thành công.')
    return result
  }

  async function loadWebhooks() {
    try {
      const items = await api('webhooks')
      setWebhooks(items)
    } catch (e) {
      setMessage((e as Error).message)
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
      setMessage((e as Error).message)
    }
  }

  async function loadReleases(prodId: string) {
    if (!prodId) return
    try {
      const list = await api('products/' + prodId + '/releases')
      setReleases(list)
      if (list.length > 0) setSelectedRelId(list[0].id)
    } catch (e) {
      setMessage((e as Error).message)
    }
  }

  useEffect(() => {
    Promise.all([api('products'), api('settings')]).then(([items, values]) => { setProducts(items); setSettings(values) })
      .catch(err => setMessage(err.message))
  }, [])

  useEffect(() => {
    if (tab === 'webhooks') loadWebhooks()
    if (tab === 'orders') loadOrders()
    if (tab === 'releases' && current) loadReleases(current)
  }, [tab, current])

  useEffect(() => {
    let active = true
    setPlans([]); setPlanId('')
    if (current) api('products/' + current + '/plans').then(items => { if (active) setPlans(items) })
      .catch(err => { if (active) setMessage(err.message) })
    return () => { active = false }
  }, [current])

  async function save(event: FormEvent<HTMLFormElement>, action: (data: FormData) => Promise<void>) {
    event.preventDefault()
    if (busy) return
    setBusy(true); setMessage('')
    try { await action(new FormData(event.currentTarget)); setMessage('Đã lưu thay đổi thành công.') }
    catch (err) { setMessage((err as Error).message) }
    finally { setBusy(false) }
  }

  async function handleRefund(e: FormEvent<HTMLFormElement>, orderId: string) {
    e.preventDefault()
    if (busy) return
    setBusy(true); setMessage('')
    try {
      const form = new FormData(e.currentTarget)
      await api('orders/' + orderId + '/refund', 'POST', {
        refund_method: form.get('refund_method'),
        refund_reason: form.get('refund_reason'),
        admin_note: form.get('admin_note'),
      })
      setMessage('Hoàn tiền đơn hàng thành công và đã tự động thu hồi License Key.')
      setRefundOrderId(null)
      loadOrders()
    } catch (err) {
      setMessage((err as Error).message)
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
      setMessage('Không tải được danh sách mã giảm giá.')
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
      setMessage('Không tải được dữ liệu tiếp thị liên kết.')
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
      alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function toggleCoupon(id: string, currentStatus: boolean) {
    try {
      const res = await fetch(`/api/v1/admin/coupons/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ is_active: !currentStatus }),
      })
      if (!res.ok) throw new Error('Không thể cập nhật trạng thái mã.')
      loadCoupons()
    } catch (err) {
      alert((err as Error).message)
    }
  }

  async function deleteCoupon(id: string, code: string) {
    if (!confirm(`Xóa mã giảm giá ${code}?`)) return
    try {
      const res = await fetch(`/api/v1/admin/coupons/${id}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + token },
      })
      if (!res.ok) throw new Error('Không thể xóa mã.')
      setMessage(`Đã xóa mã ${code}.`)
      loadCoupons()
    } catch (err) {
      alert((err as Error).message)
    }
  }

  return (
    <div className="admin-container">
      <div className="admin-header">
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: 'var(--color-midnight-ink)', margin: 0 }}>
            Quản trị hệ thống · Dub Console
          </h1>
          <p style={{ fontSize: 13, color: 'var(--color-fog)', margin: '4px 0 0' }}>
            Quản lý sản phẩm, đối soát webhook, hoàn tiền đơn hàng và báo cáo doanh thu.
          </p>
        </div>
        <a className="btn-secondary" href="/">
          ← Trở về Storefront
        </a>
      </div>

      <div className="admin-tabs">
        <button className={`admin-tab ${tab === 'catalog' ? 'active' : ''}`} onClick={() => setTab('catalog')}>
          Danh mục sản phẩm
        </button>
        <button className={`admin-tab ${tab === 'orders' ? 'active' : ''}`} onClick={() => setTab('orders')}>
          Đơn hàng & Hoàn tiền
        </button>
        <button
          className={`admin-tab ${tab === 'coupons' ? 'active' : ''}`}
          onClick={() => {
            setTab('coupons')
            loadCoupons()
          }}
        >
          Mã giảm giá (Coupons)
        </button>
        <button className={`admin-tab ${tab === 'webhooks' ? 'active' : ''}`} onClick={() => setTab('webhooks')}>
          Đối soát Webhook VietQR
        </button>
        <button
          className={`admin-tab ${tab === 'releases' ? 'active' : ''}`}
          onClick={() => {
            setTab('releases')
            if (current) loadReleases(current)
            else if (products.length > 0) {
              setCurrent(products[0].id)
              loadReleases(products[0].id)
            }
          }}
        >
          Phiên bản & File cài (R2)
        </button>
        <button
          className={`admin-tab ${tab === 'affiliate' ? 'active' : ''}`}
          onClick={() => {
            setTab('affiliate')
            loadAffiliateData()
          }}
        >
          Tiếp thị liên kết (Affiliate)
        </button>
        <button className={`admin-tab ${tab === 'settings' ? 'active' : ''}`} onClick={() => setTab('settings')}>
          Cấu hình hệ thống
        </button>
      </div>

      {message && <div style={{ color: '#166534', background: '#dcfce7', border: '1px solid #bbf7d0', padding: 10, borderRadius: 6, marginBottom: 16, fontSize: 13 }}>{message}</div>}

      {tab === 'catalog' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div className="account-card" style={{ padding: 24 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 16px' }}>
              {product ? 'Chỉnh sửa: ' + product.name : 'Thêm phần mềm mới'}
            </h2>
            <form onSubmit={e => save(e, async form => {
              const body = Object.fromEntries(form)
              const saved = await api(product ? 'products/' + product.id : 'products', product ? 'PUT' : 'POST', {
                ...body, is_free: form.get('is_free') === 'on'
              })
              setProducts(cur => product ? cur.map(p => p.id === saved.id ? saved : p) : [saved, ...cur])
              setCurrent(saved.id)
            })}>
              <label>Tên phần mềm <input name="name" defaultValue={product?.name ?? ''} required /></label>
              <label>Đường dẫn tĩnh (Slug) <input name="slug" defaultValue={product?.slug ?? ''} required /></label>
              <label>Mô tả ngắn gọn <textarea name="short_description" rows={2} defaultValue={product?.short_description ?? ''} required /></label>
              <label>Nội dung chi tiết (Markdown) <textarea name="content_md" rows={4} defaultValue={product?.content_md ?? ''} /></label>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer' }}>
                  <input type="checkbox" name="is_free" defaultChecked={product?.is_free ?? false} />
                  <span>Phần mềm miễn phí</span>
                </label>
                <select name="status" defaultValue={product?.status ?? 'active'}>
                  <option value="active">Đang kích hoạt</option>
                  <option value="draft">Bản nháp</option>
                  <option value="archived">Lưu trữ</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button className="btn-primary" disabled={busy}>Lưu thông tin</button>
                {product && <button type="button" className="btn-secondary" onClick={() => setCurrent('')}>Hủy chọn</button>}
              </div>
            </form>
          </div>

          <div>
            <h3 style={{ fontSize: 14, fontWeight: 600, margin: '0 0 12px' }}>Danh sách sản phẩm hiện có</h3>
            <div className="tx-table-wrap">
              <table className="tx-table">
                <thead>
                  <tr>
                    <th>Tên ứng dụng</th>
                    <th>Loại</th>
                    <th>Trạng thái</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map(p => (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 500 }}>{p.name}</td>
                      <td>
                        <span className={`feature-pill ${p.is_free ? 'mint' : 'blue'}`} style={{ padding: '2px 8px', fontSize: 11 }}>
                          {p.is_free ? 'Miễn phí' : 'Bản quyền'}
                        </span>
                      </td>
                      <td style={{ color: 'var(--color-fog)' }}>{p.status}</td>
                      <td>
                        <button className="btn-secondary" style={{ fontSize: 11, padding: '3px 8px' }} onClick={() => setCurrent(p.id)}>
                          Sửa
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : tab === 'orders' ? (
        <div>
          {/* Revenue Summary Widget */}
          {revenue && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
              <div className="mockup-stat-box">
                <div className="mockup-stat-label">Doanh thu thuần</div>
                <div className="mockup-stat-val" style={{ color: 'var(--color-mint-text)' }}>{money.format(revenue.net_revenue_vnd)}</div>
              </div>
              <div className="mockup-stat-box">
                <div className="mockup-stat-label">Tổng đã thu</div>
                <div className="mockup-stat-val">{money.format(revenue.completed_revenue_vnd)}</div>
              </div>
              <div className="mockup-stat-box">
                <div className="mockup-stat-label">Đã hoàn tiền</div>
                <div className="mockup-stat-val" style={{ color: '#dc2626' }}>{money.format(revenue.refunded_amount_vnd)}</div>
              </div>
              <div className="mockup-stat-box">
                <div className="mockup-stat-label">Tổng đơn hàng</div>
                <div className="mockup-stat-val">{revenue.total_orders} đơn</div>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Danh sách đơn hàng toàn hệ thống</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <a
                className="btn-secondary"
                href="/api/v1/admin/reports/orders/export-csv"
                target="_blank"
                rel="noreferrer"
                download
              >
                📥 Xuất báo cáo CSV
              </a>
              <button className="btn-secondary" onClick={loadOrders}>Làm mới ↻</button>
            </div>
          </div>

          <div className="tx-table-wrap">
            <table className="tx-table">
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách hàng</th>
                  <th>Sản phẩm / Gói</th>
                  <th>Số tiền</th>
                  <th>Trạng thái</th>
                  <th>Ngày đặt</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {orders.length > 0 ? (
                  orders.map(o => (
                    <tr key={o.id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{o.order_code}</td>
                      <td style={{ fontSize: 12 }}>{o.user_email}</td>
                      <td>
                        <strong>{o.product_name}</strong>
                        <div style={{ fontSize: 11, color: 'var(--color-fog)' }}>{o.plan_name}</div>
                      </td>
                      <td style={{ fontWeight: 600 }}>{money.format(o.amount_vnd)}</td>
                      <td>
                        <span className={`feature-pill ${o.status === 'COMPLETED' ? 'mint' : 'tangerine'}`} style={{ padding: '2px 8px', fontSize: 11 }}>
                          {o.status === 'COMPLETED' ? 'Hoàn tất' : 'Đã hoàn tiền'}
                        </span>
                      </td>
                      <td style={{ color: 'var(--color-fog)', fontSize: 12 }}>{new Date(o.created_at).toLocaleDateString('vi-VN')}</td>
                      <td>
                        {o.status === 'COMPLETED' ? (
                          <button
                            className="btn-secondary"
                            style={{ fontSize: 11, padding: '3px 8px', color: '#dc2626' }}
                            onClick={() => setRefundOrderId(o.id)}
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
                      Chưa có đơn hàng nào được ghi nhận.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Refund Modal */}
          {refundOrderId && (
            <div className="qr-modal-backdrop">
              <div className="qr-modal-container">
                <div className="qr-modal-head">
                  <h3 className="qr-modal-title">Xác nhận hoàn tiền đơn hàng</h3>
                  <button className="btn-ghost" onClick={() => setRefundOrderId(null)}>✕</button>
                </div>
                <form onSubmit={e => handleRefund(e, refundOrderId)} style={{ display: 'grid', gap: 14 }}>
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
                  <div style={{ fontSize: 12, color: '#dc2626', background: '#fef2f2', padding: 10, borderRadius: 6 }}>
                    ⚠️ Khi xác nhận, License Key tương ứng sẽ bị THU HỒI (REVOKED) ngay lập tức và các thiết bị đang active sẽ bị hủy.
                  </div>
                  <button className="btn-primary" style={{ background: '#dc2626', justifyContent: 'center' }} disabled={busy}>
                    Xác nhận hoàn tiền & Thu hồi Key
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      ) : tab === 'coupons' ? (
        <div style={{ display: 'grid', gridTemplateColumns: '360px 1fr', gap: 24 }}>
          <div className="account-card" style={{ padding: 20 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 16px' }}>Tạo mã giảm giá mới</h2>
            <form onSubmit={handleCreateCoupon}>
              <label>
                Mã giảm giá (Code)
                <input
                  name="code"
                  placeholder="VD: BANMOI, SALE20, TRIAN..."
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
                  type="number"
                  min="1"
                  max={couponDiscountType === 'PERCENT' ? 100 : undefined}
                  placeholder={couponDiscountType === 'PERCENT' ? 'VD: 20' : 'VD: 50000'}
                  required
                />
              </label>

              {couponDiscountType === 'PERCENT' && (
                <label>
                  Mức giảm tối đa (VNĐ, để trống nếu không giới hạn)
                  <input name="max_discount_vnd" type="number" min="1000" step="1000" placeholder="VD: 100000" />
                </label>
              )}

              <label>
                Giá trị đơn hàng tối thiểu (VNĐ)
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
                Ngày hết hạn (để trống nếu vĩnh viễn)
                <input name="expires_at" type="datetime-local" />
              </label>

              <button className="btn-primary" style={{ width: '100%', justifyContent: 'center', marginTop: 12 }} disabled={busy}>
                Tạo mã giảm giá →
              </button>
            </form>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>
                Danh sách mã ưu đãi ({coupons.length})
              </h2>
              <button className="btn-secondary" onClick={loadCoupons} disabled={couponLoading}>
                {couponLoading ? 'Đang tải…' : 'Làm mới ↻'}
              </button>
            </div>

            <div className="tx-table-wrap">
              <table className="tx-table">
                <thead>
                  <tr>
                    <th>Mã code</th>
                    <th>Ưu đãi</th>
                    <th>Áp dụng</th>
                    <th>Lượt dùng</th>
                    <th>Hạn dùng</th>
                    <th>Trạng thái</th>
                    <th>Hành động</th>
                  </tr>
                </thead>
                <tbody>
                  {coupons.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', color: 'var(--color-fog)', padding: 32 }}>
                        Chưa có mã giảm giá nào. Hãy tạo mã đầu tiên ở cột bên trái!
                      </td>
                    </tr>
                  ) : (
                    coupons.map(c => {
                      const isExpired = c.expires_at && new Date(c.expires_at) < new Date()
                      return (
                        <tr key={c.id}>
                          <td>
                            <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-electric-blue)' }}>
                              {c.code}
                            </strong>
                          </td>
                          <td>
                            <span style={{ fontWeight: 600 }}>
                              {c.discount_type === 'PERCENT' ? `${c.discount_value}%` : money.format(c.discount_value)}
                            </span>
                            {c.max_discount_vnd && (
                              <div style={{ fontSize: 11, color: 'var(--color-fog)' }}>
                                Tối đa {money.format(c.max_discount_vnd)}
                              </div>
                            )}
                          </td>
                          <td style={{ fontSize: 12, color: 'var(--color-fog)' }}>
                            {c.min_order_amount_vnd > 0 ? `Đơn từ ${money.format(c.min_order_amount_vnd)}` : 'Mọi đơn'}
                          </td>
                          <td>
                            <span style={{ fontWeight: 500 }}>
                              {c.used_count}/{c.max_uses === 0 ? '∞' : c.max_uses}
                            </span>
                          </td>
                          <td style={{ fontSize: 12, color: isExpired ? '#dc2626' : 'var(--color-fog)' }}>
                            {c.expires_at ? new Date(c.expires_at).toLocaleDateString('vi-VN') : 'Vĩnh viễn'}
                            {isExpired && <span style={{ display: 'block', fontSize: 10, color: '#dc2626' }}>Hết hạn</span>}
                          </td>
                          <td>
                            <span
                              className={`feature-pill ${c.is_active && !isExpired ? 'mint' : 'tangerine'}`}
                              style={{ fontSize: 11, padding: '2px 8px' }}
                            >
                              {c.is_active && !isExpired ? 'Đang bật' : 'Tạm khóa'}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ fontSize: 11, padding: '2px 8px' }}
                                onClick={() => toggleCoupon(c.id, c.is_active)}
                              >
                                {c.is_active ? 'Khóa' : 'Bật'}
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ fontSize: 11, padding: '2px 6px', color: '#dc2626' }}
                                onClick={() => deleteCoupon(c.id, c.code)}
                              >
                                ✕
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
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Nhật ký Webhook thanh toán VietQR</h2>
            <button className="btn-secondary" onClick={loadWebhooks}>Làm mới ↻</button>
          </div>

          <div className="tx-table-wrap">
            <table className="tx-table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Cổng TT</th>
                  <th>Mã GD Đối tác</th>
                  <th>Trạng thái đối soát</th>
                  <th>Ghi chú / Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {webhooks.length > 0 ? (
                  webhooks.map(wh => (
                    <tr key={wh.id}>
                      <td style={{ color: 'var(--color-fog)' }}>{new Date(wh.processed_at).toLocaleString('vi-VN')}</td>
                      <td><span className="os-pill">{wh.provider}</span></td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{wh.external_tx_ref}</td>
                      <td>
                        <span className={`feature-pill ${wh.match_status === 'MATCHED' ? 'mint' : wh.match_status === 'PENDING' ? 'tangerine' : 'blue'}`} style={{ padding: '2px 8px', fontSize: 11 }}>
                          {wh.match_status}
                        </span>
                      </td>
                      <td>
                        {wh.match_status !== 'MATCHED' && wh.match_status !== 'MANUAL_RESOLVED' ? (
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
                      Chưa có nhật ký giao dịch webhook nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'releases' ? (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Quản lý Phiên bản & Bộ cài đặt (Cloudflare R2)</h2>
              <select
                value={current}
                onChange={e => {
                  setCurrent(e.target.value)
                  loadReleases(e.target.value)
                }}
                style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid var(--color-ash)', fontSize: 13 }}
              >
                {products.map(p => (
                  <option key={p.id} value={p.id}>{p.name} ({p.slug})</option>
                ))}
              </select>
            </div>
            <button className="btn-secondary" onClick={() => loadReleases(current)}>Làm mới ↻</button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 24 }}>
            <div>
              <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-midnight-ink)', margin: '0 0 12px' }}>
                Danh sách Releases đã phát hành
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
                        background: '#fafafa',
                        cursor: 'pointer',
                      }}
                      onClick={() => setSelectedRelId(rel.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong style={{ fontSize: 15, color: 'var(--color-electric-blue)' }}>v{rel.version}</strong>
                          <span className={`feature-pill ${rel.is_published ? 'mint' : 'tangerine'}`} style={{ fontSize: 10, padding: '1px 6px' }}>
                            {rel.is_published ? 'Đã phát hành' : 'Bản nháp'}
                          </span>
                        </div>
                        <span style={{ fontSize: 11, color: 'var(--color-fog)' }}>
                          {rel.published_at ? new Date(rel.published_at).toLocaleDateString('vi-VN') : '—'}
                        </span>
                      </div>
                      <p style={{ fontSize: 12, color: 'var(--color-charcoal)', margin: '0 0 10px', whiteSpace: 'pre-line' }}>
                        {rel.changelog_md || 'Không có mô tả thay đổi.'}
                      </p>

                      <div style={{ borderTop: '1px solid var(--color-ash)', paddingTop: 8 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-midnight-ink)', marginBottom: 6 }}>
                          Tập tin bộ cài đặt & Updater ({rel.assets.length}):
                        </div>
                        {rel.assets.length === 0 ? (
                          <div style={{ fontSize: 11, color: 'var(--color-fog)', fontStyle: 'italic' }}>
                            Chưa có file cài đặt nào được gắn. Vui lòng thêm asset ở cột bên phải.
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
                                  background: '#ffffff',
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
                                <span style={{ color: a.tauri_signature ? '#16a34a' : 'var(--color-fog)' }}>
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
                  Sản phẩm này chưa có bản Release nào.
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div className="account-card" style={{ padding: 20 }}>
                <h3 style={{ fontSize: 14, fontWeight: 600, margin: '0 0 12px' }}>Tạo phiên bản Release mới</h3>
                <form onSubmit={e => save(e, async form => {
                  if (!current) throw new Error('Vui lòng chọn sản phẩm trước.')
                  const version = form.get('version') as string
                  const changelog_md = form.get('changelog_md') as string
                  const is_published = form.get('is_published') === 'on'
                  await api('products/' + current + '/releases', 'POST', { version, changelog_md, is_published })
                  await loadReleases(current)
                })}>
                  <label>
                    Phiên bản (SemVer, vd: 1.0.0)
                    <input name="version" required placeholder="1.0.0" pattern="^[0-9]+\.[0-9]+\.[0-9]+.*$" />
                  </label>
                  <label>
                    Nhật ký thay đổi (Changelog Markdown)
                    <textarea name="changelog_md" rows={3} placeholder="- Sửa lỗi hiệu năng&#10;- Bổ sung tính năng mới" />
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '8px 0', cursor: 'pointer' }}>
                    <input type="checkbox" name="is_published" defaultChecked />
                    <span>Phát hành công khai ngay</span>
                  </label>
                  <button className="btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>
                    Tạo Release
                  </button>
                </form>
              </div>

              {selectedRelId && (
                <div className="account-card" style={{ padding: 20 }}>
                  <h3 style={{ fontSize: 14, fontWeight: 600, margin: '0 0 12px' }}>
                    Thêm File Cài đặt vào Release đã chọn
                  </h3>

                  <div style={{ marginBottom: 12 }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: 12, padding: '4px 10px', marginBottom: 8 }}
                      onClick={async () => {
                        try {
                          const filename = prompt('Nhập tên file (vd: app-windows-x64.exe):', 'setup.exe')
                          if (!filename) return
                          const platform = prompt('Nhập nền tảng (vd: windows-x86_64, darwin-aarch64):', 'windows-x86_64')
                          if (!platform) return
                          const res = await api(`releases/${selectedRelId}/assets/upload-url?filename=${encodeURIComponent(filename)}&platform=${encodeURIComponent(platform)}`, 'POST')
                          setUploadUrlInfo(res)
                          alert('Đã sinh Presigned Upload URL cho R2! Xem thông tin bên dưới.')
                        } catch (err) {
                          alert((err as Error).message)
                        }
                      }}
                    >
                      ☁️ 1. Lấy link Upload Cloudflare R2
                    </button>

                    {uploadUrlInfo && (
                      <div style={{ fontSize: 11, background: '#f5f5f5', padding: 8, borderRadius: 4, border: '1px solid var(--color-ash)', wordBreak: 'break-all' }}>
                        <div><strong>Object Key:</strong> {uploadUrlInfo.object_key}</div>
                        <div style={{ marginTop: 4 }}><strong>Presigned PUT URL:</strong> {uploadUrlInfo.upload_url}</div>
                      </div>
                    )}
                  </div>

                  <form onSubmit={e => save(e, async form => {
                    const platform = form.get('platform') as string
                    const file_type = form.get('file_type') as string
                    const file_size_bytes = Number(form.get('file_size_bytes') || 0)
                    const sha256_hash = form.get('sha256_hash') as string
                    const r2_object_key = form.get('r2_object_key') as string
                    const tauri_signature = form.get('tauri_signature') as string || null

                    await api('releases/' + selectedRelId + '/assets', 'POST', {
                      platform,
                      file_type,
                      file_size_bytes,
                      sha256_hash,
                      r2_object_key,
                      tauri_signature,
                    })
                    await loadReleases(current)
                  })}>
                    <label>
                      Nền tảng (Platform)
                      <select name="platform" defaultValue="windows-x86_64">
                        <option value="windows-x86_64">windows-x86_64 (Windows 64-bit)</option>
                        <option value="darwin-aarch64">darwin-aarch64 (macOS Apple Silicon M1/M2/M3)</option>
                        <option value="darwin-x86_64">darwin-x86_64 (macOS Intel)</option>
                        <option value="linux-x86_64">linux-x86_64 (Linux 64-bit)</option>
                      </select>
                    </label>
                    <label>
                      Loại file
                      <select name="file_type" defaultValue="installer">
                        <option value="installer">Bộ cài đặt độc lập (Installer .exe / .dmg)</option>
                        <option value="updater_bundle">Gói cập nhật tự động (Updater bundle .tar.gz / .zip)</option>
                      </select>
                    </label>
                    <label>
                      Dung lượng (Bytes)
                      <input name="file_size_bytes" type="number" defaultValue="45000000" required />
                    </label>
                    <label>
                      SHA256 Hash (64 ký tự hex)
                      <input name="sha256_hash" required defaultValue="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" />
                    </label>
                    <label>
                      R2 Object Key
                      <input name="r2_object_key" required defaultValue={uploadUrlInfo ? uploadUrlInfo.object_key : 'releases/app/1.0.0/windows-x86_64/setup.exe'} />
                    </label>
                    <label>
                      Chữ ký số Tauri Updater (Base64 signature, nếu có)
                      <textarea name="tauri_signature" rows={2} placeholder="dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXk..." />
                    </label>
                    <button className="btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>
                      2. Ghi nhận Asset vào Release
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : tab === 'affiliate' ? (
        <div style={{ display: 'grid', gap: 20 }}>
          {/* Stats row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>
                Nhật ký trích thưởng hoa hồng Tiếp thị liên kết
              </h2>
              <button className="btn-secondary" onClick={loadAffiliateData} style={{ fontSize: 12, padding: '4px 10px' }}>
                ↻ Tải lại
              </button>
            </div>

            {affiliateLoading ? (
              <div style={{ padding: 32, textAlign: 'center', color: 'var(--color-fog)' }}>Đang tải dữ liệu…</div>
            ) : affiliateCommissions.length > 0 ? (
              <div className="tx-table-wrap">
                <table className="tx-table">
                  <thead>
                    <tr>
                      <th>Thời gian</th>
                      <th>Người giới thiệu (CTV)</th>
                      <th>Khách hàng mua</th>
                      <th>Giá trị đơn hàng</th>
                      <th>Tỷ lệ</th>
                      <th>Hoa hồng trích</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    {affiliateCommissions.map(comm => (
                      <tr key={comm.id}>
                        <td style={{ color: 'var(--color-fog)' }}>{new Date(comm.created_at).toLocaleString('vi-VN')}</td>
                        <td>
                          <strong>{comm.referrer_name}</strong>
                          <div style={{ fontSize: 11, color: 'var(--color-fog)', fontFamily: 'var(--font-mono)' }}>{comm.referrer_email}</div>
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{comm.referred_user_email}</td>
                        <td>{money.format(comm.order_amount_vnd)}</td>
                        <td>{comm.commission_rate_percent}%</td>
                        <td style={{ fontWeight: 600, color: 'var(--color-mint-text)' }}>+{money.format(comm.commission_amount_vnd)}</td>
                        <td>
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
        <div className="account-card" style={{ maxWidth: 540 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 16px' }}>Cấu hình tham số hệ thống</h2>
          <form onSubmit={e => save(e, async () => {
            const val = (document.getElementById('sys-val') as HTMLInputElement).value
            await api('settings/' + key, 'PUT', { value: val })
            setSettings(cur => ({ ...cur, [key]: val }))
          })}>
            <label>
              Tham số
              <select value={key} onChange={e => setKey(e.target.value)}>
                <option value="maintenance_mode">Chế độ bảo trì hệ thống</option>
                <option value="min_deposit_vnd">Hạn mức nạp tối thiểu (VNĐ)</option>
                <option value="deposit_promo_enabled">Khuyến mãi nạp ví: Kích hoạt (true/false)</option>
                <option value="deposit_promo_percent">Khuyến mãi nạp ví: Tỷ lệ thưởng % (vd: 10)</option>
                <option value="deposit_promo_min_vnd">Khuyến mãi nạp ví: Mức nạp tối thiểu (VNĐ)</option>
                <option value="deposit_promo_title">Khuyến mãi nạp ví: Tiêu đề hiển thị</option>
                <option value="affiliate_enabled">Tiếp thị liên kết: Kích hoạt (true/false)</option>
                <option value="affiliate_commission_percent">Tiếp thị liên kết: Tỷ lệ hoa hồng % (vd: 10)</option>
              </select>
            </label>
            <label>
              Giá trị
              <input id="sys-val" defaultValue={String(settings[key] ?? '')} required />
            </label>
            <button className="btn-primary" style={{ marginTop: 12 }}>Lưu cấu hình</button>
          </form>
        </div>
      )}
    </div>
  )
}
