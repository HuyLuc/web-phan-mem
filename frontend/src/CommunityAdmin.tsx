import { confirmAdmin } from './AdminDialog'
import { useEffect, useState } from 'react'
import type { MemberRequest } from './customerApi'
import type { Board } from './Community'

export default function CommunityAdmin({ api, products }: { api: MemberRequest; products: { name: string; slug: string }[] }) {
  const [slug, setSlug] = useState('')
  const [feedback, setFeedback] = useState('')
  const [status, setStatus] = useState('pending')
  const [sort, setSort] = useState('latest')
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<Board & { subscribers: number; ideas: number; votes: number }>()
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setData(undefined); setError('')
    api('community?status=' + status + '&sort=' + sort + '&offset=' + offset).then(result => {
      if (active) setData(result)
    }).catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [status, attempt, offset, sort])
  async function change(id: string, next: string) {
    if (next === 'public' && !await confirmAdmin('Công khai ý tưởng', 'Hãy kiểm tra thông tin cá nhân trước khi cho phép mọi người xem ý tưởng này.')) return
    setBusy(true)
    try {
      await api('community/' + id, 'PATCH', { status: next })
      if (data?.items.length === 1 && offset) setOffset(offset - 20)
      setAttempt(v => v + 1)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  async function announce() {
    if (!slug || busy) return
    setBusy(true); setFeedback('')
    try {
      const path = 'community/notices/' + encodeURIComponent(slug)
      const { eligible } = await api(path)
      if (!eligible) { setFeedback('Chưa có người nhận mới cho sản phẩm này.'); return }
      const name = products.find(p => p.slug === slug)?.name
      if (!await confirmAdmin('Gửi email', 'Giới thiệu “' + name + '” đến tối đa ' + eligible + ' người đã xác nhận. Thư đã gửi không thể thu hồi.')) return
      const result = await api(path, 'POST')
      setFeedback('Đã gửi ' + result.sent + ' thư. Số lỗi: ' + result.failed + '.')
    } catch (e) { setFeedback((e as Error).message) }
    finally { setBusy(false) }
  }
  return <section className="customer-panel">
    <h2>Ý tưởng và bản tin</h2>
    <p>Địa chỉ đã xác nhận nhận tin: {data?.subscribers ?? '…'}</p>
    <details className="customer-panel">
      <summary>Thông báo sản phẩm mới</summary>
      <p>Chỉ gửi khi có bộ cài công khai. Mỗi lượt tối đa 50 địa chỉ, bỏ qua những người đã nhận tin về sản phẩm này.</p>
      <div className="customer-row">
        <select disabled={busy} aria-label="Sản phẩm thông báo" value={slug} onChange={e => { setSlug(e.target.value); setFeedback('') }}>
          <option value="">{products.length ? 'Chọn sản phẩm' : 'Chưa có sản phẩm công khai'}</option>
          {products.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}
        </select>
        <button className="btn-secondary" disabled={busy || !slug} onClick={announce}>Kiểm tra trước khi gửi</button>
      </div>
      {feedback && <p role="status">{feedback}</p>}
    </details>
    <div className="customer-row"><select aria-label="Trạng thái ý tưởng" value={status} disabled={busy} onChange={e => { setStatus(e.target.value); setOffset(0) }}>
      <option value="pending">Chờ duyệt</option><option value="public">Công khai</option><option value="hidden">Đã ẩn</option>
    </select>
    <select aria-label="Sắp xếp ý tưởng" value={sort} disabled={busy} onChange={e => { setSort(e.target.value); setOffset(0) }}>
      <option value="latest">Mới nhất</option><option value="votes">Nhiều phiếu nhất</option>
    </select>
    {data && <span>{data.ideas} đề xuất · {data.votes} phiếu</span>}</div>
    {error && <p role="alert">{error} <button className="btn-secondary" onClick={() => setAttempt(v => v + 1)}>Thử lại</button></p>}
    {data?.items.length === 0 && <p>Chưa có ý tưởng ở mục này.</p>}
    {data?.items.map(item => <article key={item.id} className="nv-vote">
      <div><small>{item.editorial ? 'NOVIX' : 'Cộng đồng'} · {item.votes} phiếu</small><h3>{item.title}</h3><p>{item.body}</p></div>
      <div>{status !== 'public' && <button className="btn-primary" disabled={busy} onClick={() => change(item.id, 'public')}>Duyệt</button>}
        {status !== 'hidden' && <button className="btn-secondary" disabled={busy} onClick={() => change(item.id, 'hidden')}>Ẩn</button>}</div>
    </article>)}
    {!!offset && <button className="btn-secondary" onClick={() => setOffset(offset - 20)}>Trang trước</button>}
    {data?.more && <button className="btn-secondary" onClick={() => setOffset(offset + 20)}>Trang sau</button>}
  </section>
}
