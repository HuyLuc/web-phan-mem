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
  return <a className="brand" href="/"><i className="brand-icon" aria-hidden="true"><b /><b /><b /><b /></i>Kho ứng dụng</a>
}

function HeroArt() {
  return <div className="hero-art" aria-hidden="true"><div className="grid-paper" />
    <div className="pane pane-back" /><div className="pane pane-middle" />
    <div className="pane pane-front"><div className="chrome"><i /><i /><i /></div><div className="fold"><i /><b /></div></div>
  </div>
}

function Hero() {
  return <header className="hero"><div><h1>Phần mềm cho<br /><em>máy tính của bạn.</em></h1>
    <p>Khám phá ứng dụng desktop miễn phí và trả phí. Tìm công cụ phù hợp với cách bạn làm việc.</p>
    <a className="cta" href="#danh-muc">Khám phá phần mềm <span aria-hidden="true">↓</span></a></div><HeroArt /></header>
}

function Failure({ retry }: { retry: () => void }) {
  return <div className="notice" role="alert"><p>Chưa tải được dữ liệu. Vui lòng kiểm tra kết nối.</p><button className="text-action" onClick={retry}>Thử lại ↻</button></div>
}

function ProductCard({ product }: { product: Product }) {
  const price = Math.min(...product.plans.map(plan => plan.price_vnd))
  return <a className="product-card" href={detailLink(product.slug)}>
    <div className="card-top"><span className="app-icon" aria-hidden="true">{product.name.slice(0, 1)}</span><span className="pill">{product.is_free ? 'Miễn phí' : 'Trả phí'}</span></div>
    <h3>{product.name}</h3><p>{product.short_description}</p>
    <div className="card-end"><span>{product.is_free ? 'Miễn phí' : Number.isFinite(price) ? 'Từ ' + money.format(price) : 'Xem thông tin'}</span><span aria-hidden="true">↗</span></div>
  </a>
}

function Catalog() {
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(0)
  const size = 12
  const params = new URLSearchParams({ offset: String(page * size), limit: String(size + 1) })
  if (filter !== 'all') params.set('is_free', String(filter === 'free'))
  const { result, retry } = useApi<Product[]>('products?' + params)
  return <><Hero /><section id="danh-muc" className="catalog"><div className="catalog-head"><h2>Danh mục phần mềm</h2>
    <div className="filters" role="group" aria-label="Lọc loại phần mềm">{[['all', 'Tất cả'], ['free', 'Miễn phí'], ['paid', 'Trả phí']].map(([key, name]) =>
      <button key={key} aria-pressed={filter === key} onClick={() => { setFilter(key); setPage(0) }}>{name}</button>)}</div></div>
    {result.state === 'error' ? <Failure retry={retry} /> : result.state === 'loading' ? <div role="status" className="notice">Đang tải danh mục…</div> :
      <>{result.value.length ? <div className="cards">{result.value.slice(0, size).map(product => <ProductCard key={product.id} product={product} />)}</div> :
        <p className="notice">Chưa có phần mềm {filter === 'all' ? 'được xuất bản' : 'thuộc loại này'}.</p>}
        {(page > 0 || result.value.length > size) && <nav className="pager" aria-label="Phân trang"><button disabled={!page} onClick={() => setPage(page - 1)}>Trang trước</button><span>Trang {page + 1}</span><button disabled={result.value.length <= size} onClick={() => setPage(page + 1)}>Trang sau</button></nav>}</>}
  </section></>
}

function Detail({ slug }: { slug: string }) {
  const { result, retry } = useApi<ProductDetail>('products/' + slug)
  useEffect(() => {
    if (result.state === 'ready') document.title = result.value.name + ' · Kho ứng dụng'
  }, [result])
  if (result.state === 'error') return result.code === 404 ? <Missing /> : <Failure retry={retry} />
  if (result.state === 'loading') return <p className="notice" role="status">Đang tải sản phẩm…</p>
  const product = result.value
  return <article className="article"><a className="back" href="/">← Danh mục phần mềm</a><div className="pill">{product.is_free ? 'Miễn phí' : 'Trả phí'}</div>
    <h1>{product.name}</h1><p className="lead">{product.short_description}</p>
    <div className="prose"><Markdown>{product.content_md}</Markdown></div>
    {product.is_free ? (
      <section className="download-box">
        <h2>Tải phần mềm miễn phí</h2>
        <p>Phần mềm này hoàn toàn miễn phí, không yêu cầu License Key và không giới hạn số thiết bị.</p>
        <div className="download-actions">
          {product.releases.length ? (
            <a className="cta" href={`/api/v1/products/${product.slug}/download`}>
              Tải bản mới nhất ({product.releases[0].version}) ↓
            </a>
          ) : (
            <p className="notice">Bản phát hành chính thức sẽ sớm được cập nhật tại đây.</p>
          )}
        </div>
      </section>
    ) : (
      <section><h2>Gói bản quyền</h2>{product.plans.length ? <ul className="plans">{product.plans.map(plan => <li key={plan.id}><div><strong>{plan.name}</strong><small>{plan.duration_days === null ? 'Vĩnh viễn' : plan.duration_days + ' ngày'} · {plan.max_devices} thiết bị</small></div><b>{money.format(plan.price_vnd)}</b></li>)}</ul> : <p>Chưa có gói giá được công bố.</p>}</section>
    )}
    <section><h2>Lịch sử cập nhật</h2>{product.releases.length ? product.releases.map(release => <div className="release" key={release.version}><h3>Phiên bản {release.version}</h3>{release.published_at && <time>{new Date(release.published_at).toLocaleDateString('vi-VN')}</time>}<div className="prose"><Markdown>{release.changelog_md}</Markdown></div></div>) : <p>Chưa có bản phát hành công khai.</p>}</section>
    <a className="text-action" href="/tai-lieu">Hướng dẫn cài đặt và kích hoạt →</a>
  </article>
}

function Support() {
  const { result, retry } = useApi<PublicConfig>('public/config')
  if (result.state === 'error') return <Failure retry={retry} />
  if (result.state === 'loading') return <p role="status">Đang tải thông tin liên hệ…</p>
  const email = result.value.support_email
  const contact = result.value.support_contact_url
  return <div>{email && <p><a className="text-action" href={'mailto:' + email}>{email}</a></p>}{contact && /^https?:\/\//i.test(contact) && <a className="text-action" href={contact}>Mở kênh hỗ trợ ↗</a>}
    {!email && !contact && <p>Thông tin liên hệ sẽ hiển thị khi cửa hàng công bố kênh hỗ trợ.</p>}</div>
}

function Info() {
  let title: string
  let content
  if (path === '/tai-lieu') {
    title = 'Tài liệu hướng dẫn'
    content = <><h2>Cài đặt phần mềm</h2><p>Chọn bộ cài dành cho hệ điều hành của bạn. Trên Windows, kiểm tra nguồn tải và mã SHA-256 trước khi chạy bộ cài, đặc biệt khi SmartScreen hiển thị cảnh báo.</p>
      <h2>Kích hoạt bản quyền</h2><p>Ứng dụng miễn phí dùng được ngay. Với gói trả phí, mở mục Bản quyền trong ứng dụng, nhập License Key của bạn và kết nối Internet để kích hoạt.</p>
      <h2>Chuyển sang máy mới</h2><p>Gỡ kích hoạt thiết bị cũ khi đang trực tuyến để giải phóng một suất, sau đó nhập lại key trên thiết bị mới.</p>
      <h2>Lịch sử cập nhật</h2><p>Chọn một phần mềm trong <a href="/#danh-muc">danh mục</a> để xem các phiên bản đã phát hành và nội dung thay đổi.</p></>
  } else if (path === '/ho-tro') {
    title = 'Liên hệ hỗ trợ'
    content = <><p>Khi gửi yêu cầu, hãy ghi tên phần mềm, hệ điều hành và mã giao dịch hoặc mã lỗi liên quan.</p><Support /></>
  } else if (Object.hasOwn(legal, path)) {
    const entry = legal[path as keyof typeof legal]
    title = entry[0]
    content = <><h2>{entry[1]}</h2><p>{entry[2]}</p><a href="/ho-tro">Liên hệ hỗ trợ →</a></>
  } else return <Missing />
  document.title = title + ' · Kho ứng dụng'
  return <article className="article"><a className="back" href="/">← Về cửa hàng</a><h1>{title}</h1><div className="prose">{content}</div></article>
}

function Missing() {
  return <section className="article"><h1>Không tìm thấy trang</h1><a className="text-action" href="/">Về danh mục phần mềm →</a></section>
}

function App() {
  return <div className="shell"><a className="skip" href="#main">Đến nội dung chính</a><header className="navigation"><Brand /><nav aria-label="Điều hướng chính">
    <a href="/#danh-muc">Sản phẩm</a><a href="/tai-lieu">Tài liệu</a><a href="/ho-tro">Hỗ trợ ↗</a><a href="/tai-khoan">Tài khoản</a></nav></header>
    <main id="main">
      {path === '/' ? <Catalog /> :
       path === '/tai-khoan' ? <Account /> :
       path === '/quan-tri' ? <Admin /> :
       /^\/san-pham\/[^/]+$/.test(path) ? <Detail slug={path.slice('/san-pham/'.length)} /> :
       <Info />}
    </main>
    <footer><span>© {new Date().getFullYear()} Kho ứng dụng</span><nav aria-label="Chính sách">{Object.entries(legal).map(([url, [title]]) => <a href={url} key={url}>{title}</a>)}<a href="/ho-tro">Hỗ trợ</a></nav></footer>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
