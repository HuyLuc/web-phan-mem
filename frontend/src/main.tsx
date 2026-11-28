import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Markdown from 'react-markdown'
import { money, useApi, type Product, type ProductDetail, type PublicConfig } from './catalog'
import Account, { Admin } from './Account'
import './style.css'

const path = window.location.pathname.replace(/\/+$/, '') || '/'
const detailLink = (slug: string) => '/san-pham/' + encodeURIComponent(slug)
const legal = {
  '/dieu-khoan': ['Điều khoản sử dụng', 'Quyền sử dụng phần mềm', 'Gói bản quyền quy định thời hạn sử dụng và số thiết bị được kích hoạt. Xem thông tin gói trong trang của từng sản phẩm.'],
  '/bao-mat': ['Chính sách bảo mật', 'Dữ liệu tài khoản và thiết bị', 'Thông tin tài khoản, giao dịch và thiết bị kích hoạt phục vụ việc quản lý bản quyền và hỗ trợ người dùng. Liên hệ bộ phận hỗ trợ nếu bạn có yêu cầu về dữ liệu của mình.'],
  '/hoan-tien': ['Chính sách hoàn tiền', 'Gửi yêu cầu đối soát', 'Liên hệ hỗ trợ và cung cấp mã đơn hàng hoặc mã giao dịch ngân hàng để được kiểm tra. Khi đơn hàng được hoàn tiền, bản quyền tương ứng sẽ bị thu hồi.'],
} as const

function Brand() {
  return (
    <a className="brand" href="/">
      <div className="brand-icon-box" aria-hidden="true">
        ✦
      </div>
      <span>Kho ứng dụng</span>
    </a>
  )
}

function HeroShowcase() {
  return (
    <div className="hero-mockup-wrap" aria-hidden="true">
      <div className="hero-glow-blob" />
      <div className="desktop-window">
        <div className="window-header">
          <div className="window-dots">
            <span className="dot dot-red" />
            <span className="dot dot-yellow" />
            <span className="dot dot-green" />
          </div>
          <div className="window-title">Tauri Desktop Hub · macOS & Windows</div>
          <div style={{ width: 44 }} />
        </div>
        <div className="window-body">
          <div className="license-preview-card">
            <div className="license-chip">
              <span>BẢN QUYỀN ĐÃ KÍCH HOẠT</span>
              <span className="status-pill-green">✓ HỢP LỆ</span>
            </div>
            <div className="license-key-display">
              <span>ED25-9F7A-28B0-4A1C-88E2</span>
              <span style={{ fontSize: 11, color: '#a5b4fc' }}>ED25519</span>
            </div>
            <div className="license-meta-row">
              <span>Thiết bị: SHA-256 (Máy trạm 01)</span>
              <span>Thời hạn: Vĩnh viễn (Lifetime)</span>
            </div>
          </div>
          <div className="features-mini-grid">
            <div className="mini-feat-item">
              <strong>Dynamic VietQR</strong>
              <span>Nạp tiền đối soát tự động 24/7</span>
            </div>
            <div className="mini-feat-item">
              <strong>Offline-First Engine</strong>
              <span>Hoạt động mượt mà không cần mạng</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function Hero() {
  return (
    <header className="hero-section">
      <div className="hero-container">
        <div>
          <div className="hero-pill-badge">
            <span>⚡ Nền tảng phân phối phần mềm Desktop 2.0</span>
          </div>
          <h1 className="hero-title">
            Phần mềm máy tính chất lượng cao cho <span className="gradient-text">công việc của bạn.</span>
          </h1>
          <p className="hero-desc">
            Kho ứng dụng desktop tối ưu hóa hiệu suất cho macOS, Windows và Linux. Thanh toán VietQR ngân hàng tức thời, tự sinh key Ed25519 an toàn tuyệt đối.
          </p>
          <div className="hero-actions">
            <a className="btn-primary" href="#danh-muc">
              Khám phá phần mềm <span>↓</span>
            </a>
            <a className="btn-outline" href="/tai-lieu">
              Tài liệu kỹ thuật
            </a>
          </div>
        </div>
        <HeroShowcase />
      </div>
    </header>
  )
}

function TrustBar() {
  return (
    <section className="trust-bar">
      <div className="trust-bar-container">
        <div className="trust-metric-card">
          <div className="trust-icon-box">⚡</div>
          <div>
            <h4>Dynamic VietQR</h4>
            <p>Đối soát tự động tức thì</p>
          </div>
        </div>
        <div className="trust-metric-card">
          <div className="trust-icon-box">🛡️</div>
          <div>
            <h4>Chữ ký số Ed25519</h4>
            <p>Bảo mật chống giả mạo</p>
          </div>
        </div>
        <div className="trust-metric-card">
          <div className="trust-icon-box">💻</div>
          <div>
            <h4>Đa nền tảng</h4>
            <p>Windows, macOS, Linux</p>
          </div>
        </div>
        <div className="trust-metric-card">
          <div className="trust-icon-box">↩️</div>
          <div>
            <h4>Hoàn tiền 100%</h4>
            <p>Cam kết minh bạch 7 ngày</p>
          </div>
        </div>
      </div>
    </section>
  )
}

function Failure({ retry }: { retry: () => void }) {
  return (
    <div className="notice-box" role="alert">
      <p>Chưa tải được dữ liệu. Vui lòng kiểm tra kết nối mạng.</p>
      <button className="btn-outline" style={{ marginTop: 8 }} onClick={retry}>
        Thử lại ↻
      </button>
    </div>
  )
}

function ProductCard({ product }: { product: Product }) {
  const price = Math.min(...product.plans.map(plan => plan.price_vnd))
  return (
    <a className="product-card" href={detailLink(product.slug)}>
      <div className="product-card-top">
        <div className="app-avatar" aria-hidden="true">
          {product.name.slice(0, 1)}
        </div>
        <span className={`badge-tag ${product.is_free ? 'badge-free' : 'badge-paid'}`}>
          {product.is_free ? '✓ Miễn phí' : '★ Bản quyền'}
        </span>
      </div>
      <h3>{product.name}</h3>
      <p className="card-desc">{product.short_description}</p>
      <div className="product-card-footer">
        <div className="price-tag">
          <span className="label">Giá sản phẩm</span>
          <span className="amount">
            {product.is_free ? 'Miễn phí tải về' : Number.isFinite(price) ? money.format(price) : 'Xem thông tin'}
          </span>
        </div>
        <span className="card-cta-btn">
          {product.is_free ? 'Tải ngay ↓' : 'Chi tiết →'}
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
      <TrustBar />
      <section id="danh-muc" className="catalog-section">
        <div className="catalog-header">
          <div>
            <h2>Danh mục sản phẩm</h2>
            <p>Chọn công cụ phù hợp với nhu cầu và quy trình làm việc của bạn.</p>
          </div>
          <div className="filter-tabs" role="group" aria-label="Lọc loại phần mềm">
            {[
              ['all', 'Tất cả ứng dụng'],
              ['free', 'Miễn phí'],
              ['paid', 'Trả phí'],
            ].map(([key, name]) => (
              <button
                key={key}
                className={`filter-tab ${filter === key ? 'active' : ''}`}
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
          <div role="status" className="notice-box">
            Đang tải danh mục sản phẩm…
          </div>
        ) : (
          <>
            {result.value.length ? (
              <div className="products-grid">
                {result.value.slice(0, size).map(product => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            ) : (
              <p className="notice-box">Chưa có phần mềm {filter === 'all' ? 'được xuất bản' : 'thuộc loại này'}.</p>
            )}
            {(page > 0 || result.value.length > size) && (
              <nav className="pager" aria-label="Phân trang">
                <button disabled={!page} onClick={() => setPage(page - 1)}>
                  ← Trang trước
                </button>
                <span style={{ fontSize: 14, color: 'var(--muted)', fontWeight: 600 }}>
                  Trang {page + 1}
                </span>
                <button disabled={result.value.length <= size} onClick={() => setPage(page + 1)}>
                  Trang sau →
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </>
  )
}

function Detail({ slug }: { slug: string }) {
  const { result, retry } = useApi<ProductDetail>('products/' + slug)
  useEffect(() => {
    if (result.state === 'ready') document.title = result.value.name + ' · Kho ứng dụng'
  }, [result])
  if (result.state === 'error') return result.code === 404 ? <Missing /> : <Failure retry={retry} />
  if (result.state === 'loading') return <p className="notice-box" role="status">Đang tải sản phẩm…</p>
  const product = result.value

  return (
    <article className="detail-article">
      <a className="back-link" href="/">← Quay lại danh mục</a>
      <div className="detail-header-card">
        <span className={`badge-tag ${product.is_free ? 'badge-free' : 'badge-paid'}`}>
          {product.is_free ? '✓ Miễn phí' : '★ Bản quyền'}
        </span>
        <h1>{product.name}</h1>
        <p className="lead">{product.short_description}</p>
      </div>

      <div className="prose-section">
        <h2>Giới thiệu tính năng</h2>
        <div style={{ lineHeight: 1.7 }}>
          <Markdown>{product.content_md}</Markdown>
        </div>
      </div>

      {product.is_free ? (
        <section className="download-free-box">
          <h2>Tải phần mềm miễn phí</h2>
          <p>Ứng dụng này hoàn toàn miễn phí, không yêu cầu License Key và không giới hạn số lượng thiết bị cài đặt.</p>
          <div>
            {product.releases.length ? (
              <a className="btn-primary" href={`/api/v1/products/${product.slug}/download`}>
                Tải bản cài đặt mới nhất ({product.releases[0].version}) ↓
              </a>
            ) : (
              <p>Bản phát hành chính thức sẽ sớm có mặt tại đây.</p>
            )}
          </div>
        </section>
      ) : (
        <section className="prose-section">
          <h2>Các gói bản quyền</h2>
          {product.plans.length ? (
            <div className="pricing-plans-grid">
              {product.plans.map(plan => (
                <div className="plan-item-card" key={plan.id}>
                  <div>
                    <strong>{plan.name}</strong>
                    <small>
                      {plan.duration_days === null ? 'Vĩnh viễn (Lifetime)' : `${plan.duration_days} ngày`} · Tối đa {plan.max_devices} thiết bị
                    </small>
                  </div>
                  <div>
                    <div className="price">{money.format(plan.price_vnd)}</div>
                    <a className="btn-primary" style={{ width: '100%' }} href={`/tai-khoan?product=${product.slug}&plan=${plan.id}`}>
                      Mua bản quyền
                    </a>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="notice-box">Chưa có gói giá được công bố.</p>
          )}
        </section>
      )}

      <section className="prose-section">
        <h2>Lịch sử cập nhật & Changelog</h2>
        {product.releases.length ? (
          product.releases.map(release => (
            <div className="release-card" key={release.version}>
              <h3>Phiên bản {release.version}</h3>
              {release.published_at && (
                <time>{new Date(release.published_at).toLocaleDateString('vi-VN')}</time>
              )}
              <div style={{ marginTop: 8, fontSize: 14 }}>
                <Markdown>{release.changelog_md}</Markdown>
              </div>
            </div>
          ))
        ) : (
          <p className="notice-box">Chưa có bản phát hành công khai.</p>
        )}
      </section>

      <a className="btn-outline" href="/tai-lieu">
        Xem tài liệu hướng dẫn kích hoạt →
      </a>
    </article>
  )
}

function Support() {
  const { result, retry } = useApi<PublicConfig>('public/config')
  if (result.state === 'error') return <Failure retry={retry} />
  if (result.state === 'loading') return <p role="status">Đang tải thông tin liên hệ…</p>
  const email = result.value.support_email
  const contact = result.value.support_contact_url
  return (
    <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
      {email && (
        <p>
          Email hỗ trợ: <strong><a href={'mailto:' + email}>{email}</a></strong>
        </p>
      )}
      {contact && /^https?:\/\//i.test(contact) && (
        <a className="btn-outline" style={{ width: 'fit-content' }} href={contact}>
          Mở kênh chat hỗ trợ ↗
        </a>
      )}
      {!email && !contact && <p>Thông tin liên hệ sẽ hiển thị khi quản trị viên công bố.</p>}
    </div>
  )
}

function Info() {
  let title: string
  let content
  if (path === '/tai-lieu') {
    title = 'Tài liệu hướng dẫn kỹ thuật'
    content = (
      <>
        <h2>1. Tải và cài đặt ứng dụng</h2>
        <p>Chọn đúng bộ cài tương ứng với hệ điều hành của bạn (.exe cho Windows, .dmg cho macOS, .deb/.AppImage cho Linux). Trên Windows, hãy đối chiếu mã băm SHA-256 để đảm bảo tính toàn vẹn.</p>
        <h2>2. Kích hoạt bản quyền qua Ed25519</h2>
        <p>Đối với ứng dụng có phí, sau khi mua bản quyền bạn sẽ nhận được một chuỗi License Key duy nhất. Hãy mở phần mềm, vào mục Cài đặt bản quyền và dán key để kích hoạt.</p>
        <h2>3. Cơ chế kích hoạt ngoại tuyến</h2>
        <p>Phần mềm của chúng tôi hỗ trợ xác thực ngoại tuyến (offline verification). Khi đã kích hoạt thành công, bạn có thể sử dụng thoải mái không cần kết nối mạng liên tục.</p>
        <h2>4. Chuyển đổi sang máy tính mới</h2>
        <p>Mỗi key cho phép một số lượng thiết bị nhất định. Khi muốn chuyển máy, hãy bấm Hủy kích hoạt trên máy cũ để giải phóng suất cài đặt.</p>
      </>
    )
  } else if (path === '/ho-tro') {
    title = 'Trung tâm hỗ trợ khách hàng'
    content = (
      <>
        <p>Nếu bạn gặp sự cố trong quá trình nạp tiền ví, nhận License Key hoặc kích hoạt phần mềm, đội ngũ của chúng tôi luôn sẵn sàng hỗ trợ bạn.</p>
        <Support />
      </>
    )
  } else if (Object.hasOwn(legal, path)) {
    const entry = legal[path as keyof typeof legal]
    title = entry[0]
    content = (
      <>
        <h2>{entry[1]}</h2>
        <p>{entry[2]}</p>
        <a className="btn-outline" style={{ marginTop: 16 }} href="/ho-tro">Liên hệ bộ phận đối soát →</a>
      </>
    )
  } else return <Missing />
  document.title = title + ' · Kho ứng dụng'
  return (
    <article className="detail-article">
      <a className="back-link" href="/">← Về cửa hàng</a>
      <div className="prose-section">
        <h1 style={{ fontSize: 28, fontWeight: 800, margin: '0 0 20px' }}>{title}</h1>
        {content}
      </div>
    </article>
  )
}

function Missing() {
  return (
    <section className="detail-article">
      <div className="prose-section" style={{ textAlign: 'center', padding: '64px 24px' }}>
        <h1 style={{ fontSize: 32, fontWeight: 800 }}>Không tìm thấy trang yêu cầu</h1>
        <p style={{ color: 'var(--muted)', margin: '16px 0 24px' }}>Trang bạn đang tìm kiếm có thể đã được chuyển đổi hoặc không tồn tại.</p>
        <a className="btn-primary" href="/">← Về danh mục sản phẩm</a>
      </div>
    </section>
  )
}

function App() {
  return (
    <div className="shell">
      <a className="skip" href="#main">Đến nội dung chính</a>
      
      {/* Top Banner */}
      <div className="top-banner">
        <span className="banner-badge">MỚI</span>
        <span>Hệ thống nạp tiền Ví tự động Dynamic VietQR 24/7 đã chính thức hoạt động.</span>
        <a href="/tai-khoan">Trải nghiệm ngay →</a>
      </div>

      {/* Navigation */}
      <div className="nav-wrapper">
        <header className="navigation">
          <Brand />
          <nav aria-label="Điều hướng chính">
            <a className="nav-link" href="/#danh-muc">Sản phẩm</a>
            <a className="nav-link" href="/tai-lieu">Tài liệu</a>
            <a className="nav-link" href="/ho-tro">Hỗ trợ</a>
          </nav>
          <div className="nav-actions">
            <a className="btn-outline" href="/tai-khoan">
              Ví & Tài khoản
            </a>
            <a className="btn-primary" href="/#danh-muc">
              Khám phá ngay
            </a>
          </div>
        </header>
      </div>

      <main id="main">
        {path === '/' ? <Catalog /> :
         path === '/tai-khoan' ? <Account /> :
         path === '/quan-tri' ? <Admin /> :
         /^\/san-pham\/[^/]+$/.test(path) ? <Detail slug={path.slice('/san-pham/'.length)} /> :
         <Info />}
      </main>

      {/* Footer */}
      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-grid">
            <div className="footer-brand">
              <h4>Kho ứng dụng Desktop</h4>
              <p>Hệ sinh thái phân phối phần mềm desktop an toàn, nhanh chóng và chính xác với chuẩn bảo mật Ed25519.</p>
            </div>
            <div className="footer-col">
              <h5>Sản phẩm</h5>
              <ul>
                <li><a href="/#danh-muc">Danh mục ứng dụng</a></li>
                <li><a href="/tai-khoan">Ví số dư VietQR</a></li>
                <li><a href="/tai-lieu">Hướng dẫn cài đặt</a></li>
              </ul>
            </div>
            <div className="footer-col">
              <h5>Chính sách</h5>
              <ul>
                <li><a href="/dieu-khoan">Điều khoản dịch vụ</a></li>
                <li><a href="/bao-mat">Bảo mật thông tin</a></li>
                <li><a href="/hoan-tien">Chính sách hoàn tiền</a></li>
              </ul>
            </div>
            <div className="footer-col">
              <h5>Liên hệ</h5>
              <ul>
                <li><a href="/ho-tro">Kênh hỗ trợ</a></li>
                <li><a href="/tai-khoan">Quản lý tài khoản</a></li>
              </ul>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Kho ứng dụng Desktop. Thiết kế bởi evondevKit UI/UX.</span>
            <span>Tự động đối soát VietQR · Chữ ký số Ed25519</span>
          </div>
        </div>
      </footer>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
