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

function Hero() {
  return (
    <header className="hero-section">
      <div className="hero-pill">
        <span>⚡ <b>Phiên bản 2.0</b> · Phân phối phần mềm Desktop</span>
      </div>
      <h1 className="hero-title">
        Kho ứng dụng máy tính bản quyền.
      </h1>
      <p className="hero-desc">
        Tải và quản lý bản quyền phần mềm cho macOS, Windows và Linux. Thanh toán VietQR tự động, xác thực ngoại tuyến an toàn bằng Ed25519.
      </p>
      <div className="hero-actions">
        <a className="btn-primary" href="#danh-muc">
          Xem danh mục ứng dụng
        </a>
        <a className="btn-secondary" href="/tai-lieu">
          Tài liệu kích hoạt
        </a>
      </div>
    </header>
  )
}

function FeatureBar() {
  return (
    <div className="feature-badges-bar">
      <div className="feature-badges-grid">
        <div className="feature-badge-item">
          <div className="feature-badge-icon">⚡</div>
          <div>
            <strong>Dynamic VietQR</strong>
            <span>Khớp lệnh nạp tự động 24/7</span>
          </div>
        </div>
        <div className="feature-badge-item">
          <div className="feature-badge-icon">🛡️</div>
          <div>
            <strong>Chữ ký Ed25519</strong>
            <span>Bảo mật chống can thiệp</span>
          </div>
        </div>
        <div className="feature-badge-item">
          <div className="feature-badge-icon">💻</div>
          <div>
            <strong>Đa hệ điều hành</strong>
            <span>macOS, Windows, Linux</span>
          </div>
        </div>
        <div className="feature-badge-item">
          <div className="feature-badge-icon">↩️</div>
          <div>
            <strong>Hoàn tiền 100%</strong>
            <span>Cam kết minh bạch trong 7 ngày</span>
          </div>
        </div>
      </div>
    </div>
  )
}

function Failure({ retry }: { retry: () => void }) {
  return (
    <div className="notice-box" role="alert">
      <p>Chưa tải được dữ liệu. Vui lòng kiểm tra lại kết nối mạng.</p>
      <button className="btn-secondary" style={{ marginTop: 8 }} onClick={retry}>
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
        <div className="app-icon-box" aria-hidden="true">
          {product.name.slice(0, 1)}
        </div>
        <span className={`badge-tag ${product.is_free ? 'badge-free' : 'badge-paid'}`}>
          {product.is_free ? 'Miễn phí' : 'Bản quyền'}
        </span>
      </div>
      <h3>{product.name}</h3>
      <p className="card-desc">{product.short_description}</p>
      <div className="product-card-footer">
        <span className="price-display">
          {product.is_free ? 'Miễn phí' : Number.isFinite(price) ? money.format(price) : 'Xem thông tin'}
        </span>
        <span className="card-action-btn">
          {product.is_free ? 'Tải về' : 'Xem gói'} →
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
      <FeatureBar />
      <section id="danh-muc" className="catalog-section">
        <div className="catalog-header">
          <h2>Danh mục ứng dụng</h2>
          <div className="filter-tabs" role="group" aria-label="Lọc loại phần mềm">
            {[
              ['all', 'Tất cả'],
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
                  ← Trước
                </button>
                <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Trang {page + 1}
                </span>
                <button disabled={result.value.length <= size} onClick={() => setPage(page + 1)}>
                  Sau →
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
      <a className="back-link" href="/">← Về danh mục</a>
      <div className="detail-card">
        <span className={`badge-tag ${product.is_free ? 'badge-free' : 'badge-paid'}`}>
          {product.is_free ? 'Miễn phí' : 'Bản quyền'}
        </span>
        <h1>{product.name}</h1>
        <p className="lead">{product.short_description}</p>
      </div>

      <div className="detail-card">
        <h2 style={{ fontSize: 18, fontWeight: 600, margin: '0 0 14px' }}>Chi tiết tính năng</h2>
        <div style={{ lineHeight: 1.7, fontSize: 14 }}>
          <Markdown>{product.content_md}</Markdown>
        </div>
      </div>

      {product.is_free ? (
        <section className="download-banner">
          <h2>Tải ứng dụng miễn phí</h2>
          <p>Phần mềm này hoàn toàn miễn phí, không yêu cầu key và không giới hạn số máy cài đặt.</p>
          <div>
            {product.releases.length ? (
              <a className="btn-primary" href={`/api/v1/products/${product.slug}/download`}>
                Tải bản mới nhất ({product.releases[0].version}) ↓
              </a>
            ) : (
              <p style={{ margin: 0, fontSize: 13 }}>Bản phát hành chính thức sẽ sớm có mặt tại đây.</p>
            )}
          </div>
        </section>
      ) : (
        <section className="detail-card">
          <h2 style={{ fontSize: 18, fontWeight: 600, margin: '0 0 14px' }}>Các gói bản quyền</h2>
          {product.plans.length ? (
            <div className="plans-list">
              {product.plans.map(plan => (
                <div className="plan-item" key={plan.id}>
                  <div>
                    <strong>{plan.name}</strong>
                    <small>
                      {plan.duration_days === null ? 'Vĩnh viễn (Lifetime)' : `${plan.duration_days} ngày`} · Tối đa {plan.max_devices} thiết bị
                    </small>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div className="price">{money.format(plan.price_vnd)}</div>
                    <a className="btn-primary" href={`/tai-khoan?product=${product.slug}&plan=${plan.id}`}>
                      Mua ngay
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

      <section className="detail-card">
        <h2 style={{ fontSize: 18, fontWeight: 600, margin: '0 0 14px' }}>Lịch sử phiên bản</h2>
        {product.releases.length ? (
          product.releases.map(release => (
            <div style={{ padding: '12px 0', borderBottom: '1px solid #f1f5f9' }} key={release.version}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>Phiên bản {release.version}</strong>
                {release.published_at && (
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {new Date(release.published_at).toLocaleDateString('vi-VN')}
                  </span>
                )}
              </div>
              <div style={{ marginTop: 6, fontSize: 13, color: 'var(--muted)' }}>
                <Markdown>{release.changelog_md}</Markdown>
              </div>
            </div>
          ))
        ) : (
          <p className="notice-box">Chưa có bản phát hành công khai.</p>
        )}
      </section>

      <a className="btn-secondary" href="/tai-lieu">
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
    <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
      {email && (
        <p style={{ margin: 0 }}>
          Email hỗ trợ: <strong><a href={'mailto:' + email}>{email}</a></strong>
        </p>
      )}
      {contact && /^https?:\/\//i.test(contact) && (
        <a className="btn-secondary" style={{ width: 'fit-content' }} href={contact}>
          Mở kênh chat hỗ trợ ↗
        </a>
      )}
      {!email && !contact && <p style={{ margin: 0 }}>Thông tin liên hệ sẽ hiển thị khi quản trị viên công bố.</p>}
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
        <h3 style={{ fontSize: 16, fontWeight: 600, margin: '20px 0 8px' }}>1. Tải và cài đặt ứng dụng</h3>
        <p style={{ fontSize: 14, color: 'var(--muted)', margin: '0 0 16px' }}>Chọn đúng bộ cài tương ứng với hệ điều hành (.exe cho Windows, .dmg cho macOS, .deb/.AppImage cho Linux). Trên Windows, đối chiếu mã băm SHA-256 để đảm bảo tính toàn vẹn.</p>
        <h3 style={{ fontSize: 16, fontWeight: 600, margin: '20px 0 8px' }}>2. Kích hoạt bản quyền qua Ed25519</h3>
        <p style={{ fontSize: 14, color: 'var(--muted)', margin: '0 0 16px' }}>Sau khi mua bản quyền, mở ứng dụng máy tính, vào mục Cài đặt bản quyền và dán License Key của bạn để máy chủ xác thực.</p>
        <h3 style={{ fontSize: 16, fontWeight: 600, margin: '20px 0 8px' }}>3. Cơ chế hoạt động ngoại tuyến</h3>
        <p style={{ fontSize: 14, color: 'var(--muted)', margin: '0 0 16px' }}>Sau khi kích hoạt thành công, ứng dụng có thể chạy hoàn toàn ngoại tuyến mà không cần kết nối mạng liên tục.</p>
        <h3 style={{ fontSize: 16, fontWeight: 600, margin: '20px 0 8px' }}>4. Chuyển đổi sang máy mới</h3>
        <p style={{ fontSize: 14, color: 'var(--muted)', margin: '0 0 16px' }}>Bấm Hủy kích hoạt trên máy cũ để giải phóng suất cài đặt, sau đó kích hoạt tự do trên máy tính mới.</p>
      </>
    )
  } else if (path === '/ho-tro') {
    title = 'Trung tâm hỗ trợ khách hàng'
    content = (
      <>
        <p style={{ fontSize: 14, color: 'var(--muted)', margin: '0 0 16px' }}>Nếu bạn cần hỗ trợ về đơn hàng, nạp tiền ví hoặc kích hoạt key, vui lòng liên hệ bộ phận kỹ thuật:</p>
        <Support />
      </>
    )
  } else if (Object.hasOwn(legal, path)) {
    const entry = legal[path as keyof typeof legal]
    title = entry[0]
    content = (
      <>
        <h3 style={{ fontSize: 16, fontWeight: 600, margin: '20px 0 8px' }}>{entry[1]}</h3>
        <p style={{ fontSize: 14, color: 'var(--muted)', margin: '0 0 16px' }}>{entry[2]}</p>
        <a className="btn-secondary" href="/ho-tro">Liên hệ bộ phận đối soát →</a>
      </>
    )
  } else return <Missing />
  document.title = title + ' · Kho ứng dụng'
  return (
    <article className="detail-article">
      <a className="back-link" href="/">← Về cửa hàng</a>
      <div className="detail-card">
        <h1 style={{ fontSize: 24, fontWeight: 700, margin: '0 0 16px' }}>{title}</h1>
        {content}
      </div>
    </article>
  )
}

function Missing() {
  return (
    <section className="detail-article">
      <div className="detail-card" style={{ textAlign: 'center', padding: '48px 20px' }}>
        <h1 style={{ fontSize: 24, fontWeight: 700 }}>Không tìm thấy trang yêu cầu</h1>
        <p style={{ color: 'var(--muted)', margin: '12px 0 20px' }}>Trang bạn đang tìm kiếm có thể đã được chuyển đổi hoặc không tồn tại.</p>
        <a className="btn-primary" href="/">← Về danh mục sản phẩm</a>
      </div>
    </section>
  )
}

function App() {
  return (
    <div className="shell">
      <a className="skip" href="#main">Đến nội dung chính</a>

      {/* Header */}
      <div className="nav-wrapper">
        <header className="navigation">
          <Brand />
          <nav className="nav-links" aria-label="Điều hướng chính">
            <a className="nav-link" href="/#danh-muc">Sản phẩm</a>
            <a className="nav-link" href="/tai-lieu">Tài liệu</a>
            <a className="nav-link" href="/ho-tro">Hỗ trợ</a>
          </nav>
          <div className="nav-actions">
            <a className="btn-secondary" href="/tai-khoan">
              Tài khoản & Ví
            </a>
            <a className="btn-primary" href="/#danh-muc">
              Khám phá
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

      {/* Footer Gọn gàng */}
      <footer className="site-footer">
        <div className="footer-inner">
          <span>© {new Date().getFullYear()} Kho ứng dụng Desktop. Đơn giản, tin cậy & bảo mật.</span>
          <div className="footer-links">
            <a href="/dieu-khoan">Điều khoản</a>
            <a href="/bao-mat">Bảo mật</a>
            <a href="/hoan-tien">Hoàn tiền</a>
            <a href="/ho-tro">Hỗ trợ</a>
          </div>
        </div>
      </footer>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
