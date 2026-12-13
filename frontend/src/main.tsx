import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Markdown from 'react-markdown'
import { money, useApi, type Product, type ProductDetail, type PublicConfig } from './catalog'
import Account, { Admin } from './Account'
import { refresh } from './session'
import Checkout from './Checkout'
import { Brand, Hero, Icon, ThemeToggle } from './Novix'
import { ScrollEffects, useReveal } from './NovixMotion'
import PasswordRecovery from './PasswordRecovery'
import SupportPage from './Support'
import NotificationsPage from './Notifications'
import ProductReviews from './ProductReviews'
import { categories, operatingSystems } from './ProductDiscovery'
import './style.css'
import './novix.css'
import './novix-motion.css'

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

function Failure({ retry }: { retry: () => void }) {
  return (
    <div style={{ textAlign: 'center', padding: 40, border: '1px solid var(--color-ash)', borderRadius: 8, background: 'var(--color-subtle-bg)' }} role="alert">
      <p style={{ color: 'var(--color-steel)', margin: '0 0 16px' }}>Chưa tải được dữ liệu. Vui lòng kiểm tra lại kết nối mạng.</p>
      <button className="btn-secondary" onClick={retry}>
        Thử lại ↻
      </button>
    </div>
  )
}

function ProductCard({ product }: { product: Product }) {
  const reveal = useReveal<HTMLAnchorElement>()
  const price = Math.min(...product.plans.map(plan => plan.price_vnd))
  return (
    <a className="product-card" ref={reveal} href={detailLink(product.slug)}>
      <div>
        <div className="product-card-top">
          <div className="product-icon" aria-hidden="true">
            <Icon name={product.slug.includes('anh') ? 'image' : product.slug.includes('so') ? 'note' : 'folder'} />
          </div>
          <div className="product-info">
            <div className="product-name-row">
              <h3 className="product-name">{product.name}</h3>
              <span className="os-pill">{product.operating_systems?.length ? product.operating_systems.map(system => operatingSystems[system as keyof typeof operatingSystems] || system).join(' / ') : 'Xem hệ điều hành'}</span>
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
            <span className="feature-check">✓</span> Xác thực chữ ký Ed25519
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
  const reveal = useReveal<HTMLDivElement>()
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [operatingSystem, setOperatingSystem] = useState('')
  useEffect(() => { const timeout = setTimeout(() => setQuery(search), 250); return () => clearTimeout(timeout) }, [search])
  const size = 12
  const params = new URLSearchParams({ offset: String(page * size), limit: String(size + 1) })
  if (filter !== 'all') params.set('is_free', String(filter === 'free'))
  if (query.trim()) params.set('q', query.trim())
  if (category) params.set('category', category)
  if (operatingSystem) params.set('operating_system', operatingSystem)
  const { result, retry } = useApi<Product[]>('products?' + params)

  return (
    <>
      <Hero />
      <section id="danh-muc" className="catalog-section">
        <div className="catalog-header" ref={reveal}>
          <div className="catalog-header-top">
            <div>
              <div className="novix-eyebrow">KHÁM PHÁ CÙNG NOVIX</div>
              <h2 className="catalog-title">Phần mềm dành cho bạn<span>.</span></h2>
              <p className="catalog-sub">Công cụ phù hợp. Hiệu quả khác biệt. Chọn ứng dụng cho ngày làm việc của bạn.</p>
            </div>
            <div className="search-input-wrapper">
              <span className="search-icon"><Icon name="search" width="17" height="17" /></span>
              <input type="search" maxLength={200} className="search-input" placeholder="Tìm trong tất cả phần mềm…" aria-label="Tìm phần mềm" value={search} onChange={e => { setSearch(e.target.value); setPage(0) }} />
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
                aria-pressed={filter === key}
                onClick={() => {
                  setFilter(key)
                  setPage(0)
                }}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="catalog-filters"><label>Hệ điều hành<select aria-label="Hệ điều hành" value={operatingSystem} onChange={e => { setOperatingSystem(e.target.value); setPage(0) }}><option value="">Tất cả hệ điều hành</option>{Object.entries(operatingSystems).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label><label>Nhu cầu sử dụng<select aria-label="Nhu cầu sử dụng" value={category} onChange={e => { setCategory(e.target.value); setPage(0) }}><option value="">Mọi nhu cầu</option>{Object.entries(categories).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>{(category || operatingSystem || search || filter !== 'all') && <button className="btn-secondary" onClick={() => { setCategory(''); setOperatingSystem(''); setSearch(''); setQuery(''); setFilter('all'); setPage(0) }}>Xóa bộ lọc</button>}</div>
        </div>

        {result.state === 'error' ? (
          <Failure retry={retry} />
        ) : result.state === 'loading' ? (
          <div style={{ textAlign: 'center', padding: 48, color: 'var(--color-fog)' }}>
            Đang tải dữ liệu sản phẩm…
          </div>
        ) : (
          <>
            {!result.value.length && <p role="status">Không tìm thấy phần mềm phù hợp. Hãy thử từ khóa hoặc bộ lọc khác.</p>}
            <div className="product-grid">
              {result.value.slice(0, size).map(item => (
                <ProductCard key={item.id} product={item} />
              ))}
            </div>

            <nav className="catalog-pagination" aria-label="Phân trang">
              <button className="pagination-arrow pagination-arrow-prev" type="button" aria-label="Trang trước" title="Trang trước" disabled={page === 0} onClick={() => setPage(p => Math.max(0, p - 1))}>
                <Icon name="arrow" />
              </button>
              <button className="pagination-arrow" type="button" aria-label="Trang sau" title="Trang sau" disabled={result.value.length <= size} onClick={() => setPage(p => p + 1)}>
                <Icon name="arrow" />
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
  const [selectedPlanId, setSelectedPlanId] = useState<string>(() => new URLSearchParams(location.search).get('plan') || '')
  const [errorMsg, setErrorMsg] = useState('')
  const [downloadingPlatform, setDownloadingPlatform] = useState<string | null>(null)
  const [downloadInfo, setDownloadInfo] = useState<{ url: string; sha: string; version: string } | null>(null)
  const [couponCode, setCouponCode] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null)
  const [couponDiscount, setCouponDiscount] = useState(0)
  const [couponMsg, setCouponMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const [checkingCoupon, setCheckingCoupon] = useState(false)

  async function handleDownload(platform: 'windows' | 'macos' | 'linux') {
    setDownloadingPlatform(platform)
    setDownloadInfo(null)
    setErrorMsg('')
    try {
      let access = ''
      try { access = (await refresh()).access_token } catch {}
      const res = await fetch(`/api/v1/products/${encodeURIComponent(slug)}/downloads/${platform}`, { headers: access ? { Authorization: 'Bearer ' + access } : {} })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Chưa có bản cài đặt cho hệ điều hành này.')
      if (data.download_url) {
        setDownloadInfo({ url: data.download_url, sha: data.sha256_hash, version: data.version })
      }
    } catch (e) {
      setErrorMsg((e as Error).message)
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
            <div className="detail-platforms">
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
              {!p.is_free && <li>Mở ứng dụng, vào mục <strong>Trợ giúp &gt; Kích hoạt bản quyền</strong>.</li>}
              {!p.is_free && <li>Nhập chuỗi License Key được cấp phát từ tài khoản của bạn để mở khóa toàn bộ tính năng.</li>}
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
          <ProductReviews slug={p.slug} />
        </div>

        <div className="detail-sidebar">
          <div className="checkout-card">
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 16px 0', color: 'var(--color-midnight-ink)' }}>
              {p.is_free ? 'Tải phần mềm miễn phí' : 'Chọn gói bản quyền'}
            </h2>

            {p.plans && p.plans.length > 0 && (
              <div className="plan-picker" role="group" aria-label="Chọn gói bản quyền">
                {p.plans.map(plan => {
                  const isCur = (activePlan?.id || p.plans[0]?.id) === plan.id
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      className={`plan-item ${isCur ? 'selected' : ''}`}
                      aria-pressed={isCur}
                      onClick={() => { setSelectedPlanId(plan.id); handleRemoveCoupon() }}
                    >
                      <span>
                        <span className="plan-name">{plan.name}</span>
                        <span style={{ display: 'block', fontSize: 11, color: 'var(--color-fog)' }}>Kích hoạt {plan.max_devices} thiết bị</span>
                      </span>
                      <span className="plan-price">
                        {plan.price_vnd === 0 ? 'Miễn phí' : money.format(plan.price_vnd)}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}

            {!p.is_free && (
              <div style={{ marginTop: 16, marginBottom: 16, borderTop: '1px solid var(--color-ash)', paddingTop: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--color-midnight-ink)', marginBottom: 6 }}>
                  Mã ưu đãi / Giảm giá (Coupon):
                </div>
                <div className="coupon-entry">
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
                      style={{ fontSize: 12, padding: '6px 10px', color: 'var(--color-error-text)' }}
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
                      background: couponMsg.error ? 'var(--color-error-bg)' : 'var(--color-success-bg)',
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
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--color-success-text)', marginBottom: 6 }}>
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
              <div style={{ color: 'var(--color-error-text)', fontSize: 12, marginBottom: 12, background: 'var(--color-error-bg)', padding: 8, borderRadius: 6 }}>
                {errorMsg}
              </div>
            )}

            {!p.is_free && activePlan && <Checkout plan={activePlan} productName={p.name} couponCode={appliedCoupon || undefined} discount={couponDiscount} returnUrl={detailLink(p.slug) + '?plan=' + activePlan.id} />}
            {!p.is_free && !activePlan && <p role="status">Chưa có gói giá đang bán.</p>}


            {downloadInfo && <div role="status" style={{ overflowWrap: 'anywhere' }}><a className="btn-primary" href={downloadInfo.url} rel="noreferrer">Tải phiên bản {downloadInfo.version}</a><p>SHA-256: <code>{downloadInfo.sha}</code></p></div>}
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
      <nav className="navigation" aria-label="Điều hướng chính">
        <Brand />
        <div className="nav-links">
          <a className="nav-link" href="/">
            Phần mềm
          </a>
          <a className="nav-link" href="/tai-khoan">
            Ví & Nạp tiền
          </a>
          <a className="nav-link" href="/tai-lieu">
            Hướng dẫn
          </a>
          <a className="nav-link" href="/ho-tro">Hỗ trợ</a>
        </div>
        <div className="nav-actions">
          <ThemeToggle />
          <a className="btn-primary" href="/tai-khoan">
            Đăng nhập
          </a>
        </div>
      </nav>
    </div>
  )
}

function Footer() {
  const reveal = useReveal<HTMLDivElement>()
  return (
    <footer className="footer">
      <div className="footer-inner" ref={reveal}>
        <div>
          <Brand />
          <p className="novix-footer-tagline">SOFTWARE. <span>SIMPLIFIED.</span></p>
          <p>Phần mềm phù hợp. Trải nghiệm trọn vẹn.</p>
        </div>
        <div className="footer-links">
          <a className="footer-link" href="/dieu-khoan">Điều khoản</a>
          <a className="footer-link" href="/bao-mat">Bảo mật</a>
          <a className="footer-link" href="/hoan-tien">Hoàn tiền</a>
          <a className="footer-link" href="/ho-tro">Hỗ trợ & FAQ</a>
          <a className="footer-link" href="/quan-tri">Quản trị</a>
        </div>
      </div>
    </footer>
  )
}

function App() {
  let content = <Catalog />

  if (path === '/thong-bao') {
    content = <NotificationsPage />
  } else if (path === '/ho-tro') {
    content = <SupportPage />
  } else if (path === '/quen-mat-khau' || path === '/dat-lai-mat-khau') {
    content = <PasswordRecovery reset={path === '/dat-lai-mat-khau'} />
  } else if (path === '/tai-khoan') {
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
      <ScrollEffects />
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
