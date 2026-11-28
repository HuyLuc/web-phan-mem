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
        🦉
      </div>
      <span>Kho ứng dụng</span>
    </a>
  )
}

function HeroMascot() {
  return (
    <div className="mascot-container" aria-hidden="true">
      <div className="mascot-box">
        <div className="mascot-avatar">🦉</div>
        <div className="mascot-bubble">
          Phần mềm siêu mượt! ✨
        </div>
      </div>
    </div>
  )
}

function Hero() {
  return (
    <header className="hero-section">
      <HeroMascot />
      <div className="hero-content">
        <h1>
          Miễn phí. Vui vẻ. Nhanh chóng.<br />
          <span className="dark">Phần mềm cho máy tính!</span>
        </h1>
        <p>
          Khám phá và tải các ứng dụng máy tính tốt nhất cho macOS, Windows và Linux. Nạp tiền VietQR tự động và nhận bản quyền tức thì!
        </p>
        <div className="hero-btns">
          <a className="btn-duo-green" href="#danh-muc">
            Bắt đầu ngay 🚀
          </a>
          <a className="btn-duo-white" href="/tai-lieu">
            Tài liệu kích hoạt
          </a>
        </div>
      </div>
    </header>
  )
}

function StickersBar() {
  return (
    <section className="stickers-bar">
      <div className="stickers-container">
        <div className="sticker-item">
          <div className="sticker-emoji">⚡</div>
          <div>
            <h4>Dynamic VietQR</h4>
            <p>Khớp lệnh nạp tự động 24/7</p>
          </div>
        </div>
        <div className="sticker-item">
          <div className="sticker-emoji">🛡️</div>
          <div>
            <h4>Chữ ký Ed25519</h4>
            <p>Bảo mật chống can thiệp</p>
          </div>
        </div>
        <div className="sticker-item">
          <div className="sticker-emoji">💻</div>
          <div>
            <h4>Đa nền tảng</h4>
            <p>macOS, Windows, Linux</p>
          </div>
        </div>
        <div className="sticker-item">
          <div className="sticker-emoji">↩️</div>
          <div>
            <h4>Hoàn tiền 100%</h4>
            <p>Cam kết minh bạch trong 7 ngày</p>
          </div>
        </div>
      </div>
    </section>
  )
}

function Failure({ retry }: { retry: () => void }) {
  return (
    <div className="notice-box" role="alert">
      <p>Chưa tải được dữ liệu. Vui lòng kiểm tra lại kết nối mạng.</p>
      <button className="btn-duo-blue" style={{ marginTop: 12, padding: '8px 16px', fontSize: 13 }} onClick={retry}>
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
        <div className="app-icon-badge" aria-hidden="true">
          {product.is_free ? '🎁' : '💎'}
        </div>
        <span className={`tag-pill ${product.is_free ? 'tag-free' : 'tag-paid'}`}>
          {product.is_free ? 'Miễn phí' : 'Bản quyền'}
        </span>
      </div>
      <h3>{product.name}</h3>
      <p className="card-desc">{product.short_description}</p>
      <div className="card-footer">
        <span className="card-price">
          {product.is_free ? 'Miễn phí tải' : Number.isFinite(price) ? money.format(price) : 'Xem thông tin'}
        </span>
        <span className="card-btn">
          {product.is_free ? 'Tải ngay ↓' : 'Xem gói →'}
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
      <StickersBar />
      <section id="danh-muc" className="catalog-section">
        <div className="catalog-head">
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
            Đang tải danh mục sản phẩm… 🦉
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
                <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--color-pencil-gray)' }}>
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
      <a className="back-link" href="/">← Về danh mục sản phẩm</a>
      <div className="duo-box">
        <span className={`tag-pill ${product.is_free ? 'tag-free' : 'tag-paid'}`}>
          {product.is_free ? 'Miễn phí' : 'Bản quyền'}
        </span>
        <h1>{product.name}</h1>
        <p className="lead">{product.short_description}</p>
      </div>

      <div className="duo-box">
        <h2 style={{ fontSize: 22, fontWeight: 900, color: 'var(--color-charcoal)', margin: '0 0 16px' }}>
          Chi tiết tính năng ✨
        </h2>
        <div style={{ lineHeight: 1.7, fontSize: 16 }}>
          <Markdown>{product.content_md}</Markdown>
        </div>
      </div>

      {product.is_free ? (
        <section className="download-highlight-box">
          <h2>Tải ứng dụng miễn phí ngay! 🎁</h2>
          <p>Phần mềm này hoàn toàn miễn phí, không yêu cầu key và không giới hạn số máy cài đặt.</p>
          <div>
            {product.releases.length ? (
              <a className="btn-duo-green" href={`/api/v1/products/${product.slug}/download`}>
                Tải bản mới nhất ({product.releases[0].version}) ↓
              </a>
            ) : (
              <p style={{ margin: 0 }}>Bản phát hành chính thức sẽ sớm có mặt tại đây.</p>
            )}
          </div>
        </section>
      ) : (
        <section className="duo-box">
          <h2 style={{ fontSize: 22, fontWeight: 900, color: 'var(--color-charcoal)', margin: '0 0 16px' }}>
            Các gói bản quyền 💎
          </h2>
          {product.plans.length ? (
            <div className="plans-grid">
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
                    <a className="btn-duo-green" style={{ padding: '8px 16px', fontSize: 13 }} href={`/tai-khoan?product=${product.slug}&plan=${plan.id}`}>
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

      <section className="duo-box">
        <h2 style={{ fontSize: 22, fontWeight: 900, color: 'var(--color-charcoal)', margin: '0 0 16px' }}>
          Lịch sử phiên bản 🚀
        </h2>
        {product.releases.length ? (
          product.releases.map(release => (
            <div style={{ padding: '14px 0', borderBottom: '2px solid #f0f0f0' }} key={release.version}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 16, fontWeight: 800 }}>Phiên bản {release.version}</strong>
                {release.published_at && (
                  <span style={{ fontSize: 13, color: 'var(--color-pencil-gray)', fontWeight: 700 }}>
                    {new Date(release.published_at).toLocaleDateString('vi-VN')}
                  </span>
                )}
              </div>
              <div style={{ marginTop: 8, fontSize: 14, color: 'var(--color-pencil-gray)' }}>
                <Markdown>{release.changelog_md}</Markdown>
              </div>
            </div>
          ))
        ) : (
          <p className="notice-box">Chưa có bản phát hành công khai.</p>
        )}
      </section>

      <a className="btn-duo-white" href="/tai-lieu">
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
        <p style={{ margin: 0, fontWeight: 700 }}>
          Email hỗ trợ: <a style={{ color: 'var(--color-spark-blue)' }} href={'mailto:' + email}>{email}</a>
        </p>
      )}
      {contact && /^https?:\/\//i.test(contact) && (
        <a className="btn-duo-blue" style={{ width: 'fit-content' }} href={contact}>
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
        <h3 style={{ fontSize: 18, fontWeight: 800, margin: '24px 0 8px' }}>1. Tải và cài đặt ứng dụng</h3>
        <p style={{ fontSize: 15, color: 'var(--color-pencil-gray)', margin: '0 0 16px' }}>Chọn đúng bộ cài tương ứng với hệ điều hành (.exe cho Windows, .dmg cho macOS, .deb/.AppImage cho Linux). Trên Windows, đối chiếu mã băm SHA-256 để đảm bảo tính toàn vẹn.</p>
        <h3 style={{ fontSize: 18, fontWeight: 800, margin: '24px 0 8px' }}>2. Kích hoạt bản quyền qua Ed25519</h3>
        <p style={{ fontSize: 15, color: 'var(--color-pencil-gray)', margin: '0 0 16px' }}>Sau khi mua bản quyền, mở ứng dụng máy tính, vào mục Cài đặt bản quyền và dán License Key của bạn để máy chủ xác thực.</p>
        <h3 style={{ fontSize: 18, fontWeight: 800, margin: '24px 0 8px' }}>3. Cơ chế hoạt động ngoại tuyến</h3>
        <p style={{ fontSize: 15, color: 'var(--color-pencil-gray)', margin: '0 0 16px' }}>Sau khi kích hoạt thành công, ứng dụng có thể chạy hoàn toàn ngoại tuyến mà không cần kết nối mạng liên tục.</p>
        <h3 style={{ fontSize: 18, fontWeight: 800, margin: '24px 0 8px' }}>4. Chuyển đổi sang máy mới</h3>
        <p style={{ fontSize: 15, color: 'var(--color-pencil-gray)', margin: '0 0 16px' }}>Bấm Hủy kích hoạt trên máy cũ để giải phóng suất cài đặt, sau đó kích hoạt tự do trên máy tính mới.</p>
      </>
    )
  } else if (path === '/ho-tro') {
    title = 'Trung tâm hỗ trợ khách hàng'
    content = (
      <>
        <p style={{ fontSize: 15, color: 'var(--color-pencil-gray)', margin: '0 0 16px' }}>Nếu bạn cần hỗ trợ về đơn hàng, nạp tiền ví hoặc kích hoạt key, vui lòng liên hệ bộ phận kỹ thuật:</p>
        <Support />
      </>
    )
  } else if (Object.hasOwn(legal, path)) {
    const entry = legal[path as keyof typeof legal]
    title = entry[0]
    content = (
      <>
        <h3 style={{ fontSize: 18, fontWeight: 800, margin: '24px 0 8px' }}>{entry[1]}</h3>
        <p style={{ fontSize: 15, color: 'var(--color-pencil-gray)', margin: '0 0 16px' }}>{entry[2]}</p>
        <a className="btn-duo-blue" style={{ marginTop: 16 }} href="/ho-tro">Liên hệ bộ phận đối soát →</a>
      </>
    )
  } else return <Missing />
  document.title = title + ' · Kho ứng dụng'
  return (
    <article className="detail-article">
      <a className="back-link" href="/">← Về cửa hàng</a>
      <div className="duo-box">
        <h1 style={{ fontSize: 28, fontWeight: 900, margin: '0 0 16px' }}>{title}</h1>
        {content}
      </div>
    </article>
  )
}

function Missing() {
  return (
    <section className="detail-article">
      <div className="duo-box" style={{ textAlign: 'center', padding: '64px 24px' }}>
        <div style={{ fontSize: 64, marginBottom: 16 }}>🦉</div>
        <h1 style={{ fontSize: 28, fontWeight: 900 }}>Không tìm thấy trang yêu cầu</h1>
        <p style={{ color: 'var(--color-pencil-gray)', margin: '12px 0 24px' }}>Trang bạn đang tìm kiếm có thể đã được chuyển đổi hoặc không tồn tại.</p>
        <a className="btn-duo-green" href="/">← Về danh mục sản phẩm</a>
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
            <a className="btn-duo-white" style={{ padding: '8px 16px', fontSize: 13 }} href="/tai-khoan">
              Tài khoản & Ví
            </a>
            <a className="btn-duo-green" style={{ padding: '8px 18px', fontSize: 13 }} href="/#danh-muc">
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

      {/* Duolingo Full-Bleed Eager Green Footer */}
      <footer className="duo-footer">
        <div className="footer-inner">
          <div className="footer-top">
            <div className="footer-brand">
              <h4>🦉 Kho ứng dụng Desktop</h4>
              <p>Học tập, làm việc và sáng tạo với những phần mềm máy tính bản quyền chất lượng cao nhất!</p>
            </div>
            <div className="footer-links-grid">
              <div className="footer-col">
                <h5>Sản phẩm</h5>
                <ul>
                  <li><a href="/#danh-muc">Danh mục phần mềm</a></li>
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
                  <li><a href="/ho-tro">Trung tâm trợ giúp</a></li>
                  <li><a href="/tai-khoan">Trang cá nhân</a></li>
                </ul>
              </div>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Kho ứng dụng Desktop. Thiết kế theo phong cách Duolingo Playful.</span>
            <span>Ed25519 Signed · Dynamic VietQR</span>
          </div>
        </div>
      </footer>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
