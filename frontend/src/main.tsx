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
      <div className="brand-icon" aria-hidden="true">
        <div className="brand-icon-spark" />
      </div>
      <span>Kho ứng dụng</span>
    </a>
  )
}

function HeroWorkbench() {
  return (
    <div className="hero-art-wrapper" aria-hidden="true">
      <div className="workbench-card">
        <div className="workbench-header">
          <div className="workbench-status">
            <span className="workbench-pulse" />
            <span>FINANCIAL BENCH · LIVE</span>
          </div>
          <span className="workbench-chip">ED25519 CRYPTO</span>
        </div>
        <div className="workbench-metrics">
          <div className="metric-box">
            <span className="metric-label">DYNAMIC VIETQR</span>
            <span className="metric-val">TỰ ĐỘNG 100%</span>
          </div>
          <div className="metric-box">
            <span className="metric-label">THỜI GIAN CẤP PHÁT</span>
            <span className="metric-val">&lt; 1 GIÂY</span>
          </div>
        </div>
        <div className="workbench-row">
          <span>Khóa thiết bị máy trạm</span>
          <code>SHA256 Machine ID</code>
        </div>
        <div className="workbench-row">
          <span>Bảo mật ví tiền</span>
          <code>ROW LOCK FOR UPDATE</code>
        </div>
      </div>
    </div>
  )
}

function Hero() {
  return (
    <header className="hero">
      <div className="hero-left">
        <h1>
          Bản quyền phần mềm desktop.<br />
          <em>Chính xác như tài chính.</em>
        </h1>
        <p>
          Kho ứng dụng desktop chất lượng cao cho macOS, Windows và Linux. Thanh toán Dynamic VietQR tự động, quản lý thiết bị chuẩn mực và kích hoạt ngay tức thì.
        </p>
        <div className="hero-actions">
          <a className="btn-ember" href="#danh-muc">
            Khám phá phần mềm <span aria-hidden="true">→</span>
          </a>
          <a className="btn-ghost" href="/tai-lieu">
            Tài liệu kích hoạt
          </a>
        </div>
      </div>
      <HeroWorkbench />
    </header>
  )
}

function TrustBand() {
  return (
    <section className="trust-band">
      <div className="trust-container">
        <div className="trust-item">
          <h4>VietQR Pro</h4>
          <p>Đối soát ngân hàng theo thời gian thực với khóa dòng FOR UPDATE an toàn tuyệt đối.</p>
        </div>
        <div className="trust-item">
          <h4>Ed25519</h4>
          <p>Chữ ký số mật mã tiêu chuẩn quốc tế cho License Key, chống giả mạo và tamper-proof.</p>
        </div>
        <div className="trust-item">
          <h4>Offline-First</h4>
          <p>Kích hoạt 1 lần, hoạt động ổn định và kiểm tra trạng thái ngoại tuyến tin cậy.</p>
        </div>
        <div className="trust-item">
          <h4>Hoàn tiền 100%</h4>
          <p>Chính sách đối soát và hoàn tiền minh bạch, thu hồi key tự động trong tích tắc.</p>
        </div>
      </div>
    </section>
  )
}

function Failure({ retry }: { retry: () => void }) {
  return (
    <div className="notice" role="alert">
      <p>Chưa tải được dữ liệu. Vui lòng kiểm tra kết nối mạng.</p>
      <button className="text-action" onClick={retry}>
        Thử lại ↻
      </button>
    </div>
  )
}

function ProductCard({ product }: { product: Product }) {
  const price = Math.min(...product.plans.map(plan => plan.price_vnd))
  return (
    <a className="product-card" href={detailLink(product.slug)}>
      <div className="card-top">
        <span className="app-icon" aria-hidden="true">
          {product.name.slice(0, 1)}
        </span>
        <span className={`pill ${product.is_free ? 'pill-free' : ''}`}>
          {product.is_free ? 'Miễn phí' : 'Bản quyền'}
        </span>
      </div>
      <h3>{product.name}</h3>
      <p>{product.short_description}</p>
      <div className="card-end">
        <span className="card-price">
          {product.is_free ? 'Tải miễn phí' : Number.isFinite(price) ? 'Từ ' + money.format(price) : 'Xem thông tin'}
        </span>
        <span className="card-arrow" aria-hidden="true">↗</span>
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
      <TrustBand />
      <section id="danh-muc" className="catalog">
        <div className="catalog-head">
          <div>
            <h2>Danh mục sản phẩm</h2>
          </div>
          <div className="filters" role="group" aria-label="Lọc loại phần mềm">
            {[
              ['all', 'Tất cả'],
              ['free', 'Miễn phí'],
              ['paid', 'Trả phí'],
            ].map(([key, name]) => (
              <button
                key={key}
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
        </div>
        {result.state === 'error' ? (
          <Failure retry={retry} />
        ) : result.state === 'loading' ? (
          <div role="status" className="notice">
            Đang tải danh mục sản phẩm…
          </div>
        ) : (
          <>
            {result.value.length ? (
              <div className="cards">
                {result.value.slice(0, size).map(product => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            ) : (
              <p className="notice">Chưa có phần mềm {filter === 'all' ? 'được xuất bản' : 'thuộc loại này'}.</p>
            )}
            {(page > 0 || result.value.length > size) && (
              <nav className="pager" aria-label="Phân trang">
                <button disabled={!page} onClick={() => setPage(page - 1)}>
                  ← Trang trước
                </button>
                <span>Trang {page + 1}</span>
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
  if (result.state === 'loading') return <p className="notice" role="status">Đang tải sản phẩm…</p>
  const product = result.value

  return (
    <article className="article">
      <a className="back" href="/">← Danh mục sản phẩm</a>
      <div className={`pill ${product.is_free ? 'pill-free' : ''}`}>
        {product.is_free ? 'Miễn phí' : 'Bản quyền'}
      </div>
      <h1>{product.name}</h1>
      <p className="lead">{product.short_description}</p>
      <div className="prose">
        <Markdown>{product.content_md}</Markdown>
      </div>

      {product.is_free ? (
        <section className="download-box">
          <h2>Tải phần mềm miễn phí</h2>
          <p>Phần mềm này hoàn toàn miễn phí, không yêu cầu License Key và không giới hạn thiết bị.</p>
          <div className="download-actions">
            {product.releases.length ? (
              <a className="btn-ember" href={`/api/v1/products/${product.slug}/download`}>
                Tải bản mới nhất ({product.releases[0].version}) ↓
              </a>
            ) : (
              <p className="notice">Bản phát hành chính thức sẽ sớm được cập nhật tại đây.</p>
            )}
          </div>
        </section>
      ) : (
        <section>
          <h2>Gói bản quyền</h2>
          {product.plans.length ? (
            <ul className="plans">
              {product.plans.map(plan => (
                <li key={plan.id}>
                  <div>
                    <strong>{plan.name}</strong>
                    <small>
                      {plan.duration_days === null ? 'Vĩnh viễn (Lifetime)' : `${plan.duration_days} ngày`} · Tối đa {plan.max_devices} máy
                    </small>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                    <b>{money.format(plan.price_vnd)}</b>
                    <a className="btn-ember" href={`/tai-khoan?product=${product.slug}&plan=${plan.id}`}>
                      Mua ngay
                    </a>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="notice">Chưa có gói giá được công bố.</p>
          )}
        </section>
      )}

      <section>
        <h2>Lịch sử phiên bản & Changelog</h2>
        {product.releases.length ? (
          product.releases.map(release => (
            <div className="release" key={release.version}>
              <h3>Phiên bản {release.version}</h3>
              {release.published_at && (
                <time>{new Date(release.published_at).toLocaleDateString('vi-VN')}</time>
              )}
              <div className="prose">
                <Markdown>{release.changelog_md}</Markdown>
              </div>
            </div>
          ))
        ) : (
          <p className="notice">Chưa có bản phát hành công khai.</p>
        )}
      </section>

      <a className="text-action" href="/tai-lieu">
        Hướng dẫn cài đặt và kích hoạt thiết bị →
      </a>
    </article>
  )
}

function Support() {
  const { result, retry } = useApi<PublicConfig>('public/config')
  if (result.state === 'error') return <Failure retry={retry} />
  if (result.state === 'loading') return <p role="status">Đang tải thông tin hỗ trợ…</p>
  const email = result.value.support_email
  const contact = result.value.support_contact_url
  return (
    <div>
      {email && (
        <p>
          Email: <a className="text-action" href={'mailto:' + email}>{email}</a>
        </p>
      )}
      {contact && /^https?:\/\//i.test(contact) && (
        <a className="text-action" href={contact}>
          Mở kênh hỗ trợ trực tuyến ↗
        </a>
      )}
      {!email && !contact && <p>Thông tin hỗ trợ sẽ được cập nhật sớm.</p>}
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
        <h2>Cài đặt ứng dụng</h2>
        <p>Chọn đúng bộ cài tương ứng với hệ điều hành của bạn (.exe cho Windows, .dmg cho macOS, .deb/.AppImage cho Linux). Trên Windows, vui lòng đối chiếu mã băm SHA-256 trước khi thực thi.</p>
        <h2>Kích hoạt bản quyền qua Ed25519</h2>
        <p>Với các gói trả phí, mở mục <strong>Cài đặt bản quyền</strong> trên desktop app, dán License Key và kết nối internet một lần để máy chủ cấp chứng thư số cục bộ.</p>
        <h2>Chuyển đổi thiết bị (Device Deactivation)</h2>
        <p>Gỡ kích hoạt trên thiết bị cũ để giải phóng vị trí trong hạn ngạch, sau đó kích hoạt tự do trên máy tính mới.</p>
        <h2>Kiểm tra tính hợp lệ ngoại tuyến</h2>
        <p>Ứng dụng có thể chạy ngoại tuyến trong thời gian hợp lệ mà không cần kết nối liên tục tới máy chủ.</p>
      </>
    )
  } else if (path === '/ho-tro') {
    title = 'Hỗ trợ khách hàng'
    content = (
      <>
        <p>Khi gửi yêu cầu hỗ trợ, vui lòng đính kèm mã đơn hàng hoặc mã đối soát ngân hàng để được giải quyết nhanh nhất.</p>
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
        <a className="text-action" href="/ho-tro">Liên hệ bộ phận đối soát →</a>
      </>
    )
  } else return <Missing />
  document.title = title + ' · Kho ứng dụng'
  return (
    <article className="article">
      <a className="back" href="/">← Về cửa hàng</a>
      <h1>{title}</h1>
      <div className="prose">{content}</div>
    </article>
  )
}

function Missing() {
  return (
    <section className="article">
      <h1>Không tìm thấy trang yêu cầu</h1>
      <a className="text-action" href="/">← Về danh mục phần mềm</a>
    </section>
  )
}

function App() {
  return (
    <div className="shell">
      <a className="skip" href="#main">Đến nội dung chính</a>
      {/* Brex Announcement Bar */}
      <div className="announcement-bar">
        <span>⚡ Hệ thống nạp tiền ví Dynamic VietQR tự động 24/7 đã sẵn sàng.</span>
        <a href="/tai-khoan">Nạp ví ngay →</a>
      </div>

      {/* Brex Primary Navigation Bar */}
      <div className="navigation-wrap">
        <header className="navigation">
          <Brand />
          <nav aria-label="Điều hướng chính">
            <a href="/#danh-muc">Sản phẩm</a>
            <a href="/tai-lieu">Tài liệu</a>
            <a href="/ho-tro">Hỗ trợ</a>
          </nav>
          <div className="nav-actions">
            <a className="nav-ghost-btn" href="/tai-khoan">
              Ví & Tài khoản
            </a>
            <a className="btn-ember" href="/#danh-muc">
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

      {/* Brex Abyss Deep Dark Footer */}
      <div className="footer-wrap">
        <footer>
          <div className="footer-top">
            <div className="footer-brand">
              <h3>Kho ứng dụng · Workbench</h3>
              <p>Nền tảng phân phối và quản lý giấy phép bản quyền phần mềm máy tính với cơ chế đối soát tài chính tức thời.</p>
            </div>
            <div className="footer-links">
              <div className="footer-col">
                <h5>Sản phẩm</h5>
                <ul>
                  <li><a href="/#danh-muc">Danh mục ứng dụng</a></li>
                  <li><a href="/tai-khoan">Ví số dư VietQR</a></li>
                  <li><a href="/tai-lieu">Tài liệu kích hoạt</a></li>
                </ul>
              </div>
              <div className="footer-col">
                <h5>Chính sách</h5>
                <ul>
                  <li><a href="/dieu-khoan">Điều khoản sử dụng</a></li>
                  <li><a href="/bao-mat">Chính sách bảo mật</a></li>
                  <li><a href="/hoan-tien">Chính sách hoàn tiền</a></li>
                </ul>
              </div>
              <div className="footer-col">
                <h5>Hỗ trợ</h5>
                <ul>
                  <li><a href="/ho-tro">Kênh hỗ trợ</a></li>
                  <li><a href="/tai-khoan">Trang cá nhân</a></li>
                </ul>
              </div>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Kho ứng dụng Desktop. Thiết kế theo tiêu chuẩn công thái học Brex.</span>
            <span>Ed25519 Signed · Dynamic VietQR</span>
          </div>
        </footer>
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
