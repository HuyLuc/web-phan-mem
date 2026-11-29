import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Markdown from 'react-markdown'
import { money, useApi, type Product, type ProductDetail, type PublicConfig } from './catalog'
import Account, { Admin } from './Account'
import './style.css'

const path = window.location.pathname.replace(/\/+$/, '') || '/'
const refParam = new URLSearchParams(window.location.search).get('ref')
if (refParam) {
  try { localStorage.setItem('affiliate_ref', refParam.trim().toUpperCase()) } catch {}
}
const detailLink = (slug: string) => '/san-pham/' + encodeURIComponent(slug)
const legal = {
  '/dieu-khoan': ['Điều khoản dịch vụ', 'Quy định sử dụng & Bản quyền phần mềm', 'Gói bản quyền quy định rõ thời hạn sử dụng và số thiết bị tối đa được phép kích hoạt. Mọi giấy phép được cấp phát đều có chữ ký số điện tử Ed25519 chống làm giả và bảo đảm quyền lợi chính chủ.'],
  '/bao-mat': ['Chính sách bảo mật', 'Bảo vệ dữ liệu & Thiết bị khách hàng', 'Dữ liệu tài khoản, lịch sử giao dịch và mã nhận diện phần cứng được mã hóa chuẩn hóa. Chúng tôi cam kết không tiết lộ hay chuyển giao thông tin cá nhân cho bất kỳ bên thứ ba nào.'],
  '/hoan-tien': ['Chính sách hoàn tiền', 'Cam kết minh bạch trong 7 ngày', 'Nếu phần mềm không tương thích hoặc gặp lỗi kỹ thuật không thể khắc phục, người dùng được quyền gửi yêu cầu hoàn tiền 100% trong vòng 7 ngày kể từ khi tạo mã bản quyền.'],
} as const

function Brand() {
  return (
    <a className="brand" href="/">
      <div className="brand-icon" aria-hidden="true">
        ✦
      </div>
      <span>Kho phần mềm</span>
    </a>
  )
}

function Hero() {
  return (
    <header className="hero-section">
      <div className="hero-pill-badge">
        <span className="pill-spark">Mới</span>
        <span>Phân phối bản quyền tự động với chữ ký Ed25519</span>
      </div>

      <h1 className="hero-title">
        Nền tảng phân phối phần mềm &<br />
        <span>kích hoạt bản quyền tức thời.</span>
      </h1>

      <p className="hero-sub">
        Khám phá các ứng dụng máy tính chất lượng cho macOS, Windows và Linux. Tích hợp thanh toán VietQR khớp lệnh 24/7 và xác thực bảo mật chuẩn mã hoá.
      </p>

      <div className="hero-ctas">
        <a className="btn-primary" href="#danh-muc">
          Khám phá ứng dụng →
        </a>
        <a className="btn-secondary" href="/tai-lieu">
          Tài liệu kích hoạt
        </a>
      </div>

      <div className="hero-feature-pills">
        <div className="feature-pill mint">
          <span>⚡</span> Dynamic VietQR tự động
        </div>
        <div className="feature-pill tangerine">
          <span>🛡️</span> Chữ ký số Ed25519
        </div>
        <div className="feature-pill violet">
          <span>💻</span> macOS · Windows · Linux
        </div>
        <div className="feature-pill blue">
          <span>↩️</span> Hoàn tiền 100% trong 7 ngày
        </div>
      </div>

      {/* Dub App Shell Mockup */}
      <div className="mockup-container">
        <div className="mockup-header">
          <div className="mockup-dots">
            <span className="mockup-dot red"></span>
            <span className="mockup-dot yellow"></span>
            <span className="mockup-dot green"></span>
          </div>
          <div className="mockup-url">store.software.vn/hub/license-manager</div>
          <div style={{ width: 40 }}></div>
        </div>
        <div className="mockup-body">
          <div className="mockup-sidebar">
            <div className="mockup-sidebar-title">Bảng điều khiển</div>
            <div className="mockup-menu-item active">
              <span>Kho ứng dụng</span>
              <span style={{ fontSize: 11, color: '#737373' }}>12</span>
            </div>
            <div className="mockup-menu-item">
              <span>Ví & Số dư</span>
              <span className="balance-badge">50.000 đ</span>
            </div>
            <div className="mockup-menu-item">
              <span>License Keys</span>
              <span>4</span>
            </div>
            <div className="mockup-menu-item">
              <span>Cài đặt bảo mật</span>
            </div>
          </div>
          <div className="mockup-content">
            <div className="mockup-stat-row">
              <div className="mockup-stat-box">
                <div className="mockup-stat-label">Thời gian kích hoạt</div>
                <div className="mockup-stat-val">&lt; 1.2s</div>
              </div>
              <div className="mockup-stat-box">
                <div className="mockup-stat-label">VietQR tự động</div>
                <div className="mockup-stat-val">100%</div>
              </div>
              <div className="mockup-stat-box">
                <div className="mockup-stat-label">Hỗ trợ nền tảng</div>
                <div className="mockup-stat-val">macOS / Win</div>
              </div>
            </div>
            <div className="mockup-key-item">
              <div>
                <strong style={{ display: 'block', marginBottom: 2 }}>Visual Code Master · Pro 1 Năm</strong>
                <span style={{ color: '#737373', fontSize: 11 }}>Kích hoạt ngày 28/11/2026 · Hạn dùng 1 năm</span>
              </div>
              <span className="mockup-key-code">ED25519-7890-ABCD-9988</span>
            </div>
          </div>
        </div>
      </div>
    </header>
  )
}

function Failure({ retry }: { retry: () => void }) {
  return (
    <div style={{ textAlign: 'center', padding: 40, border: '1px solid var(--color-ash)', borderRadius: 8, background: '#fafafa' }} role="alert">
      <p style={{ color: 'var(--color-steel)', margin: '0 0 16px' }}>Chưa tải được dữ liệu. Vui lòng kiểm tra lại kết nối mạng.</p>
      <button className="btn-secondary" onClick={retry}>
        Thử lại ↻
      </button>
    </div>
  )
}

function ProductCard({ product }: { product: Product }) {
  const price = Math.min(...product.plans.map(plan => plan.price_vnd))
  return (
    <a className="product-card" href={detailLink(product.slug)}>
      <div>
        <div className="product-card-top">
          <div className="product-icon" aria-hidden="true">
            {product.is_free ? '🎁' : '💎'}
          </div>
          <div className="product-info">
            <div className="product-name-row">
              <h3 className="product-name">{product.name}</h3>
              <span className="os-pill">macOS / Windows</span>
            </div>
            <span className={`feature-pill ${product.is_free ? 'mint' : 'blue'}`} style={{ padding: '2px 8px', fontSize: 11 }}>
              {product.is_free ? 'Miễn phí' : 'Bản quyền'}
            </span>
          </div>
        </div>
        <p className="product-desc">{product.short_description}</p>
        <div className="product-features">
          <div className="product-feature-item">
            <span className="feature-check">✓</span> Kích hoạt tức thì qua tài khoản
          </div>
          <div className="product-feature-item">
            <span className="feature-check">✓</span> Chữ ký Ed25519 chống thu hồi
          </div>
        </div>
      </div>

      <div className="product-card-bottom">
        <div className="product-price-block">
          <span className="product-price-label">Giá từ</span>
          <span className={`product-price-val ${product.is_free ? 'free' : ''}`}>
            {product.is_free ? 'Miễn phí tải' : Number.isFinite(price) ? money.format(price) : 'Xem thông tin'}
          </span>
        </div>
        <span className="btn-secondary" style={{ padding: '5px 12px', fontSize: 12 }}>
          {product.is_free ? 'Tải ngay' : 'Xem gói →'}
        </span>
      </div>
    </a>
  )
}

function Catalog() {
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(0)
  const size = 12
  const params = new URLSearchParams({ offset: String(page * size), limit: String(size + 1) })
  if (filter !== 'all') params.set('is_free', String(filter === 'free'))
  const { result, retry } = useApi<Product[]>('products?' + params)

  return (
    <>
      <Hero />
      <section id="danh-muc" className="catalog-section">
        <div className="catalog-header">
          <div className="catalog-header-top">
            <div>
              <h2 className="catalog-title">Danh mục phần mềm</h2>
              <p className="catalog-sub">Các ứng dụng được đóng gói và xác thực bản quyền an toàn</p>
            </div>
            <div className="search-input-wrapper">
              <span className="search-icon">🔍</span>
              <input type="text" className="search-input" placeholder="Tìm tên phần mềm, công cụ..." aria-label="Tìm kiếm phần mềm" />
            </div>
          </div>

          <div className="category-pills" role="group" aria-label="Lọc loại phần mềm">
            {[
              ['all', 'Tất cả ứng dụng'],
              ['free', 'Miễn phí'],
              ['paid', 'Bản quyền thương mại'],
            ].map(([key, name]) => (
              <button
                key={key}
                className={`category-pill ${filter === key ? 'active' : ''}`}
                onClick={() => {
                  setFilter(key)
                  setPage(0)
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>

        {result.state === 'error' ? (
          <Failure retry={retry} />
        ) : result.state === 'loading' ? (
          <div style={{ textAlign: 'center', padding: 48, color: 'var(--color-fog)' }}>
            Đang tải dữ liệu sản phẩm…
          </div>
        ) : (
          <>
            <div className="product-grid">
              {result.value.slice(0, size).map(item => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>

            <nav className="catalog-pagination" style={{ display: 'flex', justifyContent: 'center', gap: 12, marginTop: 40 }} aria-label="Phân trang">
              <button className="btn-secondary" disabled={page === 0} onClick={() => setPage(p => Math.max(0, p - 1))}>
                ← Trang trước
              </button>
              <button className="btn-secondary" disabled={result.value.length <= size} onClick={() => setPage(p => p + 1)}>
                Trang sau →
              </button>
            </nav>
          </>
        )}
      </section>
    </>
  )
}

function ProductDetailView({ slug }: { slug: string }) {
  const { result, retry } = useApi<ProductDetail>('products/' + encodeURIComponent(slug))
  const [selectedPlanId, setSelectedPlanId] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [successKey, setSuccessKey] = useState('')
  const [downloadingPlatform, setDownloadingPlatform] = useState<string | null>(null)
  const [couponCode, setCouponCode] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null)
  const [couponDiscount, setCouponDiscount] = useState(0)
  const [couponMsg, setCouponMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const [checkingCoupon, setCheckingCoupon] = useState(false)

  async function handleDownload(platform: 'windows' | 'macos' | 'linux') {
    setDownloadingPlatform(platform)
    try {
      const res = await fetch(`/api/v1/products/${encodeURIComponent(slug)}/downloads/${platform}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Chưa có bản cài đặt cho hệ điều hành này.')
      if (data.download_url) {
        window.open(data.download_url, '_blank')
      }
    } catch (e) {
      alert((e as Error).message)
    } finally {
      setDownloadingPlatform(null)
    }
  }

  if (result.state === 'error') {
    return (
      <div className="detail-view">
        <Failure retry={retry} />
      </div>
    )
  }

  if (result.state === 'loading') {
    return (
      <div className="detail-view" style={{ textAlign: 'center', padding: 60, color: 'var(--color-fog)' }}>
        Đang tải thông tin ứng dụng…
      </div>
    )
  }

  const p = result.value
  const activePlan = p.plans.find(x => x.id === selectedPlanId) || p.plans[0]

  async function handleApplyCoupon() {
    if (!couponCode.trim()) return
    setCheckingCoupon(true)
    setCouponMsg(null)
    try {
      const targetPlanId = activePlan ? activePlan.id : p.plans[0]?.id
      const res = await fetch('/api/v1/orders/validate-coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponCode.trim(), plan_id: targetPlanId }),
      })
      const data = await res.json()
      if (!res.ok || !data.is_valid) {
        setAppliedCoupon(null)
        setCouponDiscount(0)
        setCouponMsg({ text: data.message || 'Mã giảm giá không hợp lệ.', error: true })
      } else {
        setAppliedCoupon(data.coupon_code)
        setCouponDiscount(data.discount_amount_vnd)
        setCouponMsg({ text: data.message, error: false })
      }
    } catch {
      setCouponMsg({ text: 'Lỗi kiểm tra mã giảm giá.', error: true })
    } finally {
      setCheckingCoupon(false)
    }
  }

  function handleRemoveCoupon() {
    setCouponCode('')
    setAppliedCoupon(null)
    setCouponDiscount(0)
    setCouponMsg(null)
  }

  async function handleOrder() {
    setBusy(true)
    setErrorMsg('')
    setSuccessKey('')
    try {
      const targetPlanId = activePlan ? activePlan.id : p.plans[0]?.id
      const res = await fetch('/api/v1/orders/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          plan_id: targetPlanId,
          order_type: 'NEW',
          coupon_code: appliedCoupon || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (res.status === 401) {
          throw new Error('Vui lòng đăng nhập để thanh toán bản quyền phần mềm.')
        }
        if (res.status === 402 && typeof data.detail === 'object') {
          const needed = data.detail.needed_amount_vnd
          throw new Error(`Số dư ví không đủ (cần nạp thêm ${money.format(needed)}). Hãy vào mục Ví & Nạp tiền để nạp qua VietQR.`)
        }
        throw new Error(typeof data.detail === 'string' ? data.detail : 'Không thể khởi tạo đơn hàng.')
      }
      if (data.license_key) {
        setSuccessKey(data.license_key)
      } else {
        alert('Tạo đơn hàng thành công! Mã đơn: ' + data.order_code)
      }
    } catch (e) {
      setErrorMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="detail-view">
      <a className="back-link" href="/">
        ← Quay lại danh mục ứng dụng
      </a>

      <div className="detail-layout">
        <div className="detail-main">
          <div className="detail-header-card">
            <div className="detail-title-row">
              <div className="detail-icon">{p.is_free ? '🎁' : '💎'}</div>
              <div>
                <h1 className="detail-title">{p.name}</h1>
                <p className="detail-desc">{p.short_description}</p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <span className="os-pill">macOS 12.0+</span>
              <span className="os-pill">Windows 10/11</span>
              <span className="os-pill">Linux x64</span>
            </div>
          </div>

          <div className="detail-section-card">
            <h2 className="detail-section-title">Chi tiết tính năng & Giới thiệu</h2>
            <div style={{ color: 'var(--color-charcoal)', lineHeight: 1.7 }}>
              <Markdown>{p.content_md}</Markdown>
            </div>
          </div>

          <div className="detail-section-card">
            <h2 className="detail-section-title">Hướng dẫn cài đặt & Kích hoạt</h2>
            <ol style={{ paddingLeft: 20, color: 'var(--color-steel)', lineHeight: 1.8 }}>
              <li>Tải tệp cài đặt phù hợp với hệ điều hành của bạn (.dmg, .exe hoặc .AppImage).</li>
              <li>Mở ứng dụng, vào mục <strong>Trợ giúp &gt; Kích hoạt bản quyền</strong>.</li>
              <li>Nhập chuỗi License Key được cấp phát từ tài khoản của bạn để mở khóa toàn bộ tính năng.</li>
            </ol>
          </div>

          {p.releases && p.releases.length > 0 && (
            <div className="detail-section-card">
              <h2 className="detail-section-title">Nhật ký thay đổi (Changelog)</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {p.releases.map(rel => (
                  <div key={rel.version} style={{ borderBottom: '1px solid var(--color-ash)', paddingBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <strong style={{ fontSize: 14, color: 'var(--color-electric-blue)' }}>v{rel.version}</strong>
                      <span style={{ fontSize: 11, color: 'var(--color-fog)' }}>
                        {rel.published_at ? new Date(rel.published_at).toLocaleDateString('vi-VN') : 'Mới phát hành'}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--color-charcoal)', whiteSpace: 'pre-line' }}>
                      {rel.changelog_md}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="detail-sidebar">
          <div className="checkout-card">
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 16px 0', color: 'var(--color-midnight-ink)' }}>
              {p.is_free ? 'Tải phần mềm miễn phí' : 'Chọn gói bản quyền'}
            </h2>

            {p.plans && p.plans.length > 0 && (
              <div className="plan-picker">
                {p.plans.map(plan => {
                  const isCur = (activePlan?.id || p.plans[0]?.id) === plan.id
                  return (
                    <div
                      key={plan.id}
                      className={`plan-item ${isCur ? 'selected' : ''}`}
                      onClick={() => setSelectedPlanId(plan.id)}
                    >
                      <div>
                        <div className="plan-name">{plan.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--color-fog)' }}>Kích hoạt {plan.max_devices} thiết bị</div>
                      </div>
                      <div className="plan-price">
                        {plan.price_vnd === 0 ? 'Miễn phí' : money.format(plan.price_vnd)}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {!p.is_free && (
              <div style={{ marginTop: 16, marginBottom: 16, borderTop: '1px solid var(--color-ash)', paddingTop: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-midnight-ink)', marginBottom: 6 }}>
                  Mã ưu đãi / Giảm giá (Coupon):
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="text"
                    placeholder="VD: GIAM20, TRIAN..."
                    value={couponCode}
                    onChange={e => setCouponCode(e.target.value.toUpperCase())}
                    disabled={!!appliedCoupon || checkingCoupon}
                    style={{
                      flex: 1,
                      padding: '6px 10px',
                      fontSize: 13,
                      border: '1px solid var(--color-ash)',
                      borderRadius: 6,
                      textTransform: 'uppercase',
                      fontFamily: 'var(--font-mono)',
                    }}
                  />
                  {appliedCoupon ? (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: 12, padding: '6px 10px', color: '#b91c1c' }}
                      onClick={handleRemoveCoupon}
                    >
                      Bỏ mã
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ fontSize: 12, padding: '6px 12px' }}
                      disabled={checkingCoupon || !couponCode.trim()}
                      onClick={handleApplyCoupon}
                    >
                      {checkingCoupon ? '...' : 'Áp dụng'}
                    </button>
                  )}
                </div>
                {couponMsg && (
                  <div
                    style={{
                      fontSize: 12,
                      marginTop: 6,
                      color: couponMsg.error ? '#b91c1c' : '#15803d',
                      background: couponMsg.error ? '#fef2f2' : '#f0fdf4',
                      padding: '4px 8px',
                      borderRadius: 4,
                    }}
                  >
                    {couponMsg.text}
                  </div>
                )}
              </div>
            )}

            <div style={{ borderTop: '1px solid var(--color-ash)', paddingTop: 12, marginBottom: 16 }}>
              {couponDiscount > 0 && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--color-fog)', marginBottom: 4 }}>
                    <span>Giá niêm yết:</span>
                    <span>{activePlan ? money.format(activePlan.price_vnd) : '0 đ'}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#15803d', marginBottom: 6 }}>
                    <span>Ưu đãi mã giảm giá:</span>
                    <span>-{money.format(couponDiscount)}</span>
                  </div>
                </>
              )}
              <div className="checkout-total-row" style={{ marginTop: 0 }}>
                <span>Tổng thanh toán</span>
                <span style={{ color: couponDiscount > 0 ? '#2563eb' : 'inherit' }}>
                  {activePlan
                    ? (activePlan.price_vnd === 0 ? '0 đ' : money.format(Math.max(0, activePlan.price_vnd - couponDiscount)))
                    : '0 đ'}
                </span>
              </div>
            </div>

            {errorMsg && (
              <div style={{ color: '#b91c1c', fontSize: 12, marginBottom: 12, background: '#fef2f2', padding: 8, borderRadius: 6 }}>
                {errorMsg}
              </div>
            )}

            <button
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: '10px 0', fontSize: 14 }}
              disabled={busy}
              onClick={handleOrder}
            >
              {busy ? 'Đang xử lý…' : p.is_free ? 'Tải phần mềm ngay' : 'Thanh toán & Nhận mã key →'}
            </button>

            {successKey && (
              <div className="license-key-box">
                <span style={{ fontSize: 12, color: 'var(--color-fog)' }}>Mã kích hoạt của bạn:</span>
                <div className="license-key-code">{successKey}</div>
                <button
                  className="btn-secondary"
                  style={{ fontSize: 11, padding: '4px 10px' }}
                  onClick={() => {
                    navigator.clipboard.writeText(successKey)
                    alert('Đã sao chép License Key vào Clipboard!')
                  }}
                >
                  Sao chép mã
                </button>
              </div>
            )}

            <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--color-ash)' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-midnight-ink)', marginBottom: 8 }}>
                Tải bản cài đặt chính thức:
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ justifyContent: 'center', fontSize: 12, padding: '7px 0', display: 'flex', alignItems: 'center', gap: 6 }}
                  disabled={downloadingPlatform === 'windows'}
                  onClick={() => handleDownload('windows')}
                >
                  <span>🪟 Tải cho Windows (.exe)</span>
                  {downloadingPlatform === 'windows' && <span style={{ fontSize: 11, color: 'var(--color-fog)' }}>…</span>}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ justifyContent: 'center', fontSize: 12, padding: '7px 0', display: 'flex', alignItems: 'center', gap: 6 }}
                  disabled={downloadingPlatform === 'macos'}
                  onClick={() => handleDownload('macos')}
                >
                  <span>🍎 Tải cho macOS (.dmg)</span>
                  {downloadingPlatform === 'macos' && <span style={{ fontSize: 11, color: 'var(--color-fog)' }}>…</span>}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function LegalPage({ item }: { item: readonly [string, string, string] }) {
  const [title, lead, body] = item
  return (
    <article className="detail-view" style={{ maxWidth: 760 }}>
      <a className="back-link" href="/">
        ← Về trang chủ
      </a>
      <div className="detail-section-card" style={{ padding: 36 }}>
        <h1 style={{ fontSize: 26, fontWeight: 600, color: 'var(--color-midnight-ink)', margin: '0 0 12px 0' }}>{title}</h1>
        <p style={{ fontSize: 15, fontWeight: 500, color: 'var(--color-charcoal)', lineHeight: 1.6, marginBottom: 20 }}>{lead}</p>
        <p style={{ color: 'var(--color-steel)', lineHeight: 1.8 }}>{body}</p>
      </div>
    </article>
  )
}

function DocumentationPage() {
  return (
    <div className="detail-view" style={{ maxWidth: 840 }}>
      <a className="back-link" href="/">
        ← Về trang chủ
      </a>
      <div className="detail-section-card" style={{ padding: 36 }}>
        <span className="feature-pill blue" style={{ marginBottom: 16 }}>Tài liệu kỹ thuật</span>
        <h1 style={{ fontSize: 26, fontWeight: 600, color: 'var(--color-midnight-ink)', margin: '8px 0 16px 0' }}>
          Hướng dẫn tích hợp & Kích hoạt bản quyền
        </h1>
        <p style={{ color: 'var(--color-steel)', lineHeight: 1.7, marginBottom: 24 }}>
          Tài liệu này cung cấp các bước từ việc tạo đơn hàng, nạp tiền tự động qua VietQR đến việc kích hoạt ứng dụng desktop sử dụng chữ ký số Ed25519.
        </p>

        <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-midnight-ink)', marginTop: 24 }}>1. Cơ chế thanh toán VietQR khớp lệnh tự động</h3>
        <p style={{ color: 'var(--color-steel)', lineHeight: 1.7 }}>
          Hệ thống tạo mã nạp tiền theo định dạng <code>NAP + số điện thoại/ID</code>. Khi khách hàng quét mã và chuyển khoản chính xác nội dung, webhook ngân hàng sẽ gửi tín hiệu callback trong vòng dưới 2 giây và cộng tiền trực tiếp vào tài khoản.
        </p>

        <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-midnight-ink)', marginTop: 24 }}>2. Xác thực bản quyền Offline với Ed25519</h3>
        <p style={{ color: 'var(--color-steel)', lineHeight: 1.7 }}>
          Các ứng dụng desktop (macOS/Windows) không cần giữ kết nối internet liên tục. Giấy phép bản quyền (License Key) được ký bằng private key của hệ thống và phần mềm client giải mã bằng public key để xác minh tính toàn vẹn.
        </p>
      </div>
    </div>
  )
}

function Header() {
  return (
    <div className="nav-wrapper">
      <nav className="navigation">
        <Brand />
        <div className="nav-links">
          <a className="nav-link" href="/">
            Kho ứng dụng
          </a>
          <a className="nav-link" href="/tai-khoan">
            Ví & Nạp tiền
          </a>
          <a className="nav-link" href="/tai-lieu">
            Tài liệu
          </a>
        </div>
        <div className="nav-actions">
          <a className="btn-ghost" href="/tai-khoan">
            Đăng nhập
          </a>
          <a className="btn-primary" href="/tai-khoan?register=1">
            Đăng ký
          </a>
        </div>
      </nav>
    </div>
  )
}

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <strong>Kho phần mềm bản quyền</strong> · Dub Modern Storefront
        </div>
        <div className="footer-links">
          <a className="footer-link" href="/dieu-khoan">Điều khoản</a>
          <a className="footer-link" href="/bao-mat">Bảo mật</a>
          <a className="footer-link" href="/hoan-tien">Hoàn tiền</a>
          <a className="footer-link" href="/quan-tri">Quản trị</a>
        </div>
      </div>
    </footer>
  )
}

function App() {
  let content = <Catalog />

  if (path === '/tai-khoan') {
    content = <Account />
  } else if (path === '/quan-tri') {
    content = <Admin />
  } else if (path === '/tai-lieu') {
    content = <DocumentationPage />
  } else if (path.startsWith('/san-pham/')) {
    const slug = decodeURIComponent(path.slice('/san-pham/'.length))
    content = <ProductDetailView slug={slug} />
  } else if (path in legal) {
    content = <LegalPage item={legal[path as keyof typeof legal]} />
  }

  return (
    <div className="shell">
      <a className="skip" href="#danh-muc">
        Chuyển đến nội dung chính
      </a>
      <Header />
      <main>{content}</main>
      <Footer />
    </div>
  )
}

const rootEl = document.getElementById('root')
if (rootEl) {
  createRoot(rootEl).render(<App />)
}
