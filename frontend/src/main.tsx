import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { money, platformName, useApi, type Product, type ProductDetail, type PublicConfig } from './catalog'
import Account, { Admin } from './Account'
import { refresh } from './session'
import Checkout from './Checkout'
import { Favorites, Heart, Compare, Programs, useOffers, offerPrice, PaymentStatus, type Receipt } from './Shopping'
import { Brand, Hero, Icon } from './Novix'
import { ScrollEffects, useReveal } from './NovixMotion'
import PasswordRecovery from './PasswordRecovery'
import SupportPage from './Support'
import NotificationsPage from './Notifications'
import ProductReviews from './ProductReviews'
import { categories, operatingSystems } from './ProductDiscovery'
import SiteHeader from './SiteHeader'
import { Ideas, Newsletter, Subscription } from './Community'
import { Editorial, editorialPaths } from './Editorial'
import './community.css'
import ProductShare from './ProductShare'
import './style.css'
import './novix.css'
import './novix-motion.css'
import './page-motion.css'
import './account-refinement.css'
import './account-layout.css'
import './record-tables.css'
import './launch.css'
import './product-page.css'
import './public-pages.css'

const Markdown = lazy(() => import('react-markdown'))
const pathname = window.location.pathname.replace(/\/+$/, '') || '/'
const publicHtml = [...editorialPaths, '/y-tuong', '/nhan-tin', '/tai-lieu', '/dieu-khoan', '/bao-mat', '/hoan-tien']
const path = pathname === '/index.html' ? '/' : publicHtml.find(route => pathname === route + '.html') ?? pathname
const refParam = new URLSearchParams(window.location.search).get('ref')
if (refParam) {
  try { localStorage.setItem('affiliate_ref', refParam.trim().toUpperCase()) } catch {}
}
const detailLink = (slug: string) => '/san-pham/' + encodeURIComponent(slug)
const legal = {
  '/dieu-khoan': ['Điều khoản dịch vụ', 'Quy định sử dụng & Bản quyền phần mềm', 'Gói bản quyền quy định rõ thời hạn sử dụng và số thiết bị tối đa được phép kích hoạt. Mọi giấy phép được cấp phát đều có chữ ký số điện tử Ed25519 chống làm giả và bảo đảm quyền lợi chính chủ.'],
  '/bao-mat': ['Chính sách bảo mật', 'Bảo vệ dữ liệu & Thiết bị khách hàng', 'NOVIX sử dụng thông tin tài khoản, giao dịch và mã nhận diện thiết bị để xử lý đơn hàng, quản lý bản quyền và hỗ trợ bạn. Khi bạn nạp tiền hoặc nhận email, các dịch vụ như payOS và Brevo có thể xử lý thông tin cần thiết cho giao dịch hoặc thư gửi đến bạn. Email đăng ký bản tin chỉ được dùng để xác nhận và thông báo phần mềm mới. Bạn có thể hủy qua liên kết trong email. Đề xuất có thể được đăng công khai sau khi duyệt. Phiếu bình chọn gắn với tài khoản, chỉ tổng số phiếu được công bố. NOVIX thống kê lượt xem theo nhóm trang và ngày, không gắn với tài khoản. Bạn có thể tắt bộ đếm này bằng Do Not Track hoặc Global Privacy Control. Để thống kê khách hoạt động, NOVIX lưu thời điểm đăng nhập hoặc làm mới phiên gần nhất.'],
  '/hoan-tien': ['Chính sách hoàn tiền', 'Cam kết minh bạch trong 7 ngày', 'Nếu phần mềm không tương thích hoặc gặp lỗi kỹ thuật không thể khắc phục, người dùng được quyền gửi yêu cầu hoàn tiền 100% trong vòng 7 ngày kể từ khi tạo mã bản quyền.'],
} as const

function measurePage() {
  if (navigator.doNotTrack === '1' || ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl)) return
  const page = path === '/' ? 'home' : path.startsWith('/san-pham/') ? 'product'
    : path === '/y-tuong' ? 'ideas' : path === '/gioi-thieu' ? 'about'
    : editorialPaths.includes(path) ? 'blog' : path in legal ? 'legal'
    : ['/tai-lieu', '/ho-tro'].includes(path) ? 'help' : null
  if (!page) return
  function count() {
    if (document.visibilityState !== 'visible') return
    document.removeEventListener('visibilitychange', count)
    void fetch('/api/v1/traffic', { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ page }), keepalive: true }).catch(() => {})
  }
  document.addEventListener('visibilitychange', count)
  count()
}
measurePage()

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
            <span className="feature-check">✓</span> {product.is_free ? 'Tải không cần tài khoản' : 'Quản lý bản quyền trong tài khoản'}
          </div>
          <div className="product-feature-item">
            <span className="feature-check">✓</span> Kiểm tra bộ cài bằng SHA-256
          </div>
        </div>
      </div>

      <Heart product={product} />
      <div className="product-card-bottom">
        <div className="product-price-block">
          <span className="product-price-label">Giá từ</span>
          <span className={`product-price-val ${product.is_free ? 'free' : ''}`}>
            {product.is_free ? 'Miễn phí tải' : Number.isFinite(price) ? money.format(price) : 'Xem thông tin'}
          </span>
        </div>
        <span className="btn-secondary" style={{ padding: '5px 12px', fontSize: 12 }}>
          Xem chi tiết →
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

  const upcoming = result.state === 'ready' && !result.value.length && page === 0 &&
    !query.trim() && !search && !category && !operatingSystem && filter === 'all'

  return (
    <>
      <Hero upcoming={upcoming} />
      <section id="danh-muc" className="catalog-section">
        {upcoming ? (
          <Newsletter />
        ) : <>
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

            {(page > 0 || result.value.length > size) && <nav className="catalog-pagination" aria-label="Phân trang">
              <button className="pagination-arrow pagination-arrow-prev" type="button" aria-label="Trang trước" title="Trang trước" disabled={page === 0} onClick={() => setPage(p => Math.max(0, p - 1))}>
                <Icon name="arrow" />
              </button>
              <button className="pagination-arrow" type="button" aria-label="Trang sau" title="Trang sau" disabled={result.value.length <= size} onClick={() => setPage(p => p + 1)}>
                <Icon name="arrow" />
              </button>
            </nav>}
          </>
        )}
        </>}
      </section>
    </>
  )
}

function ProductDetailView({ slug }: { slug: string }) {
  const { result, retry } = useApi<ProductDetail>('products/' + encodeURIComponent(slug))
  const programs = useOffers(result.state === 'ready' && !result.value.is_free ? result.value.id : undefined)
  const [offerId, setOfferId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [payment, setPayment] = useState<Receipt>()
  const purchaseId = payment?.id || new URLSearchParams(location.search).get('purchase')
  const paying = purchaseId && /^[a-f0-9-]{36}$/i.test(purchaseId)
  function showPayment(info: Receipt) {
    const url = new URL(location.href)
    url.searchParams.set('purchase', info.id)
    history.replaceState(null, '', url)
    setPayment(info)
    document.getElementById('buy')?.scrollIntoView({ block: 'start' })
  }
  const [selectedPlanId, setSelectedPlanId] = useState<string>(() => new URLSearchParams(location.search).get('plan') || '')
  const [errorMsg, setErrorMsg] = useState('')
  const [downloadingPlatform, setDownloadingPlatform] = useState<string | null>(null)
  const [downloadInfo, setDownloadInfo] = useState<{ url: string; sha: string; version: string } | null>(null)
  const [couponCode, setCouponCode] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null)
  const [couponDiscount, setCouponDiscount] = useState(0)
  const [couponMsg, setCouponMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const [checkingCoupon, setCheckingCoupon] = useState(false)

  async function handleDownload(platform: string) {
    setDownloadingPlatform(platform)
    setDownloadInfo(null)
    setErrorMsg('')
    try {
      let access = ''
      try { access = (await refresh()).access_token } catch {}
      const res = await fetch(`/api/v1/products/${encodeURIComponent(slug)}/downloads/${encodeURIComponent(platform)}`, { headers: access ? { Authorization: 'Bearer ' + access } : {} })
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
    if (result.code === 404) return <NotFound />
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
  const installers = p.installers ?? []
  const canBuy = !p.is_free && installers.length > 0 && p.plans.length > 0
  const activePlan = p.plans.find(x => x.id === selectedPlanId) || p.plans[0]

  const selected = programs.offers.find(o => o.id === offerId)
  const offerGone = Boolean(offerId && !selected)
  function pick(id: string) {
    setSelectedPlanId(id); setOfferId(''); handleRemoveCoupon()
  }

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
    <div className="detail-view product-page" id="danh-muc">
      <a className="catalog-return" href="/#danh-muc"><Icon name="arrow" />Danh mục phần mềm</a>
      <div className="detail-layout">
        <div className="detail-main">
          <div className="detail-header-card">
            <div className="detail-title-row">
              <div className="detail-icon"><Icon name="grid" /></div>
              <div>
                <div className="product-kind">{p.is_free ? 'Phần mềm miễn phí' : 'Phần mềm bản quyền'}</div>
                <h1 className="detail-title">{p.name}</h1>
              </div>
            </div>
            <p className="detail-desc">{p.short_description}</p>
            <div className="detail-platforms">
              {installers.map(item => <span key={item.platform} className="os-pill">{platformName(item.platform)}</span>)}
              {!installers.length && <span className="os-pill">Chưa có bộ cài</span>}
              <Heart product={p} />
            </div>
            <ProductShare slug={p.slug} />
          </div>

          {p.content_md.trim() && <div className="detail-section-card">
            <h2 className="detail-section-title"><Icon name="note" />Giới thiệu và tính năng</h2>
            <div className="product-copy">
              <Suspense fallback={<p role="status">Đang tải mô tả…</p>}>
                <Markdown>{p.content_md}</Markdown>
              </Suspense>
            </div>
          </div>}

          <div className="detail-section-card">
            <h2 className="detail-section-title"><Icon name="download" />Cài đặt và kích hoạt</h2>
            <ol className="setup-steps">
              <li>Chọn bộ cài đúng hệ điều hành và kiến trúc máy. Kiểm tra mã SHA-256 trước khi chạy tệp.</li>
              {!p.is_free && <li>Sau khi mua, lấy mã tại <a href="/tai-khoan?tab=licenses">Bản quyền của tôi</a>.</li>}
              {!p.is_free && <li>Nhập mã bản quyền trong phần mềm để mở khóa các tính năng của gói.</li>}
            </ol>
          </div>

          {p.releases && p.releases.length > 0 && (
            <div className="detail-section-card">
              <h2 className="detail-section-title"><Icon name="history" />Lịch sử cập nhật</h2>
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
          {canBuy && !paying && !submitting && !checkingCoupon && <Compare plans={p.plans} current={selected ? '' : activePlan.id} pick={pick} />}
          <ProductReviews slug={p.slug} />
        </div>

        <div className="detail-sidebar">
          <div className="checkout-card" id="buy" tabIndex={-1}>
            {paying ? <>
              <PaymentStatus id={purchaseId} initial={payment} />
              <p>Kiểm tra ví và đơn hàng trước khi <a href={detailLink(p.slug)}>chọn lại gói</a>.</p>
            </> : <fieldset className="nv-selection" aria-labelledby="purchase-title" disabled={submitting}>
            <h2 className="detail-section-title" id="purchase-title">
              <Icon name={p.is_free ? 'download' : 'shield'} />
              {!installers.length ? 'Đang chuẩn bị phát hành' : p.is_free ? 'Tải phần mềm miễn phí' : 'Chọn gói bản quyền'}
            </h2>

            {canBuy && (
              <div className="plan-picker" role="group" aria-label="Chọn gói bản quyền">
                {p.plans.map(plan => {
                  const isCur = !selected && (activePlan?.id || p.plans[0]?.id) === plan.id
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      className={`plan-item ${isCur ? 'selected' : ''}`}
                      aria-pressed={isCur}
                      disabled={checkingCoupon} onClick={() => pick(plan.id)}
                    >
                      <span>
                        <span className="plan-name">{plan.name}</span>
                        <span className="plan-meta">{plan.duration_days === null ? 'Vĩnh viễn' : plan.duration_days + ' ngày'} · {plan.max_devices} thiết bị</span>
                      </span>
                      <span className="plan-price">
                        {plan.price_vnd === 0 ? 'Miễn phí' : money.format(plan.price_vnd)}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}

            {canBuy && !checkingCoupon && <Programs offers={programs.offers} selected={offerId} choose={key => {
              handleRemoveCoupon(); setOfferId(key)
            }} />}
            {canBuy && programs.error && <p role="alert">{programs.error}</p>}
            {offerGone && <p role="alert">Ưu đãi không còn hiệu lực. Vui lòng chọn lại gói.</p>}
            {canBuy && !selected && !offerGone && (
              <div className="coupon-box">
                <label htmlFor="coupon-code">Mã giảm giá</label>
                <div className="coupon-entry">
                  <input
                    type="text"
                    id="coupon-code"
                    placeholder="Nhập mã ưu đãi"
                    aria-invalid={couponMsg?.error}
                    aria-describedby={couponMsg ? 'coupon-note' : undefined}
                    onKeyDown={e => { if (e.key === 'Enter') void handleApplyCoupon() }}
                    value={couponCode}
                    onChange={e => { setCouponCode(e.target.value.toUpperCase()); setCouponMsg(null) }}
                    disabled={!!appliedCoupon || checkingCoupon}
                  />
                  {appliedCoupon ? (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={handleRemoveCoupon}
                    >
                      Bỏ mã
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={checkingCoupon || !couponCode.trim()}
                      onClick={handleApplyCoupon}
                    >
                      {checkingCoupon ? '...' : 'Áp dụng'}
                    </button>
                  )}
                </div>
                {couponMsg && <div id="coupon-note" role={couponMsg.error ? 'alert' : 'status'}>{couponMsg.text}</div>}
              </div>
            )}

            {canBuy && activePlan && !offerGone && <div className="order-summary" aria-live="polite">
              {selected && <><strong>{selected.title}</strong>
                <p>{selected.kind === 'combo' ? 'Hai bản quyền riêng · ' : ''}Không cộng dồn mã giảm giá.</p></>}
              {!selected && couponDiscount > 0 && <>
                <div className="checkout-row">Giá niêm yết <span>{money.format(activePlan.price_vnd)}</span></div>
                <div className="checkout-row savings">Giảm giá <span>−{money.format(couponDiscount)}</span></div>
              </>}
              <div className="checkout-total-row">
                <span>Tổng thanh toán</span>
                <strong>{money.format(selected ? offerPrice(selected) : Math.max(0, activePlan.price_vnd - couponDiscount))}</strong>
              </div>
            </div>}

            {errorMsg && <div role="alert">{errorMsg}</div>}
            {canBuy && activePlan && !offerGone && !checkingCoupon && <Checkout
              key={[activePlan.id, appliedCoupon, offerId].join(':')} plan={activePlan} productName={p.name}
              onPayment={showPayment} lock={setSubmitting} offer={selected} qr={programs.qr} couponCode={selected ? undefined : appliedCoupon || undefined}
              discount={couponDiscount} returnUrl={detailLink(p.slug) + '?plan=' + activePlan.id} />}
            {!p.is_free && installers.length > 0 && !activePlan && <p role="status">Chưa có gói giá đang bán.</p>}


            </fieldset> }
            {downloadInfo && <div role="status" style={{ marginTop: 18, overflowWrap: 'anywhere' }}><a className="btn-primary" href={downloadInfo.url} rel="noreferrer">Tải phiên bản {downloadInfo.version}</a><p>SHA-256: <code>{downloadInfo.sha}</code></p></div>}
            {installers.length ? <div className="installer-list">
              {!p.is_free && <strong>Bộ cài chính thức</strong>}
              {!p.is_free && <small>Đăng nhập bằng tài khoản có bản quyền để tải.</small>}
              {installers.map(item => (
                <button key={item.platform} className="btn-secondary" type="button"
                  disabled={!!downloadingPlatform} onClick={() => handleDownload(item.platform)}>
                  <Icon name="download" /><span>{downloadingPlatform === item.platform ? 'Đang lấy liên kết…' : 'Tải cho ' + platformName(item.platform)}</span>
                  <small>v{item.version} · {(item.file_size_bytes / 1048576).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} MB</small>
                </button>
              ))}
            </div> : <p role="status">Bộ cài chưa sẵn sàng. Vui lòng quay lại sau.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}

function LegalPage({ item }: { item: readonly [string, string, string] }) {
  const [title, lead, body] = item
  return <article className="public-page reading-layout" id="danh-muc">
    <nav className="public-panel reading-nav" aria-label="Chính sách NOVIX">
      {Object.entries(legal).map(([href, entry]) => <a key={href} href={href} aria-current={path === href ? 'page' : undefined}>{entry[0]}</a>)}
      <a href="/ho-tro">Trung tâm hỗ trợ →</a>
    </nav>
    <div className="public-panel reading-body">
      <small>Chính sách NOVIX</small><h1>{title}</h1><h2>{lead}</h2>
      {body.split(/(?<=\.) (?=Email đăng ký|Đề xuất|NOVIX thống kê)/).map(part => <p key={part}>{part}</p>)}
      <aside className="reading-more"><a href="/ho-tro">Gửi câu hỏi về chính sách →</a></aside>
    </div>
  </article>
}

function DocumentationPage() {
  const steps = [
    ['Chọn phần mềm', 'Kiểm tra hệ điều hành, kiến trúc máy và yêu cầu cấu hình trên trang sản phẩm. Nếu chưa có bộ cài phù hợp, bạn hãy chờ bản phát hành tiếp theo.'],
    ['Chọn gói bản quyền', 'Với phần mềm miễn phí, bạn có thể tải trực tiếp. Với phần mềm trả phí, hãy đăng nhập, chọn thời hạn và số thiết bị, rồi kiểm tra tổng tiền sau khi áp mã ưu đãi.'],
    ['Nạp phần còn thiếu', 'Nếu ví chưa đủ, hãy tạo lệnh nạp và quét mã QR của chính lệnh đó. Kiểm tra số tiền và người nhận trước khi chuyển. Nếu đã chuyển mà ví chưa tăng, hãy gửi mã lệnh cho bộ phận hỗ trợ, tránh chuyển lại.'],
    ['Xác nhận mua', 'Nạp tiền chỉ làm tăng số dư ví. Quay lại trang sản phẩm, kiểm tra lại gói, mã ưu đãi và tổng tiền trước khi xác nhận mua.'],
    ['Tải và kích hoạt', 'Vào Tài khoản → Bản quyền của tôi để lấy mã và mở trang tải. Chọn bộ cài phù hợp, kiểm tra SHA-256 rồi cài đặt theo hướng dẫn của sản phẩm. Giữ kín mã bản quyền.'],
    ['Đổi máy hoặc gia hạn', 'Trong Bản quyền của tôi, gỡ thiết bị cũ khi đã đạt giới hạn. Với gói có thời hạn, chọn Gia hạn và kiểm tra gói mới trước khi xác nhận.'],
  ]
  return <article className="public-page reading-layout" id="danh-muc">
    <nav className="public-panel reading-nav" aria-label="Các bước sử dụng">
      <small>Mục lục</small>
      {steps.map(([title], i) => <a key={title} href={'#buoc-' + (i + 1)}>{i + 1}. {title}</a>)}
    </nav>
    <div className="public-panel reading-body">
      <small>Tài liệu NOVIX</small><h1>Hướng dẫn sử dụng NOVIX</h1>
      <ol className="nv-steps">
        {steps.map(([title, body], i) => <li key={title} id={'buoc-' + (i + 1)}>
          <h2>{title}</h2><p>{body}</p>
        </li>)}
      </ol>
      <a className="btn-secondary" href="/ho-tro">Xem câu hỏi thường gặp</a>
    </div>
  </article>
}

const footerGroups = [
  ['Khám phá', [['Giới thiệu', '/gioi-thieu'], ['Blog', '/blog'], ['Ý tưởng', '/y-tuong'], ['Nhận tin', '/nhan-tin']]],
  ['Trợ giúp', [['Hướng dẫn sử dụng', '/tai-lieu'], ['Hỗ trợ & FAQ', '/ho-tro'], ['Tài khoản', '/tai-khoan']]],
  ['Chính sách', [['Điều khoản', '/dieu-khoan'], ['Bảo mật', '/bao-mat'], ['Hoàn tiền', '/hoan-tien']]],
] as const

function Footer() {
  const reveal = useReveal<HTMLDivElement>()
  return <footer className="footer public-footer">
    <div className="footer-inner" ref={reveal}>
      <div className="footer-brand">
        <Brand />
        <p className="novix-footer-tagline">SOFTWARE. <span>SIMPLIFIED.</span></p>
        <p>Phần mềm phù hợp. Trải nghiệm trọn vẹn.</p>
      </div>
      {footerGroups.map(([title, links]) => <nav key={title} aria-label={title}>
        <strong>{title}</strong>
        {links.map(([label, href]) => <a key={href} href={href} aria-current={href === path ? 'page' : undefined}>{label}</a>)}
      </nav>)}
      <div className="footer-base">
        <span>© {new Date().getFullYear()} NOVIX</span>
        <a href="/quan-tri">Quản trị</a>
        <a href="#dau-trang">Đầu trang <Icon name="arrow" /></a>
      </div>
    </div>
  </footer>
}

function NotFound() {
  useEffect(() => {
    document.title = '404 · Không tìm thấy trang | NOVIX'
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex'
    document.head.append(meta)
    return () => meta.remove()
  }, [])
  return <div className="public-page" id="danh-muc">
    <section className="public-panel missing-page">
      <strong>404</strong>
      <h1>Không tìm thấy trang</h1>
      <p>Đường dẫn có thể đã thay đổi hoặc trang này không còn tồn tại.</p>
      <div className="public-actions"><a href="/" className="btn-primary">Về trang chủ</a><a href="/ho-tro" className="btn-secondary">Trung tâm hỗ trợ</a></div>
    </section>
  </div>
}

function productRoute(segment: string) {
  try {
    const slug = decodeURIComponent(segment)
    if (slug && !slug.includes('/')) return <ProductDetailView slug={slug} />
  } catch { /* Invalid URL encoding. */ }
  return <NotFound />
}

function App() {
  let content = path === '/' ? <Catalog /> : <NotFound />

  if (path === '/y-tuong' || (path === '/ho-tro' && new URLSearchParams(location.search).get('gop-y') === 'phan-mem')) {
    content = <Ideas />
  } else if (path === '/nhan-tin') {
    content = <Subscription />
  } else if (editorialPaths.includes(path)) {
    content = <Editorial path={path} />
  } else if (path === '/thong-bao') {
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
    content = productRoute(path.slice('/san-pham/'.length))
  } else if (path in legal) {
    content = <LegalPage item={legal[path as keyof typeof legal]} />
  }

  return (
    <div className="shell" id="dau-trang">
      <ScrollEffects />
      <a className="skip" href={path === '/quan-tri' ? '#console-content' : '#danh-muc'}>
        Chuyển đến nội dung chính
      </a>
      <SiteHeader />
      <main>{path === '/' || path.startsWith('/san-pham/') ? <Favorites>{content}</Favorites> : content}</main>
      <Footer />
    </div>
  )
}

const rootEl = document.getElementById('root')
if (rootEl) {
  const root = createRoot(rootEl)
  // Include the shell in the incoming navigation snapshot.
  flushSync(() => root.render(<App />))
}
