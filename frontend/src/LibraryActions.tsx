import { useEffect, useState } from 'react'
import { type Product } from './catalog'
import Checkout from './Checkout'

export default function LibraryActions({ license }: { license: { is_trial?: boolean; id: string; product_id: string; plan_id: string; status: string; expires_at: string | null } }) {
  const [product, setProduct] = useState<Product | null>(null)
  const [planId, setPlanId] = useState(() => new URLSearchParams(location.search).get('renew') === license.id ? new URLSearchParams(location.search).get('plan') || license.plan_id : license.plan_id)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function load() {
    setBusy(true); setError('')
    try {
      // Catalog chỉ công khai sản phẩm đang bán; duyệt từng trang để không bỏ sót thư viện lớn.
      for (let offset = 0; ; offset += 100) {
        const res = await fetch('/api/v1/products?limit=100&offset=' + offset)
        if (!res.ok) throw Error('Không tải được gói giá. Vui lòng thử lại.')
        const items: Product[] = await res.json()
        const match = items.find(item => item.id === license.product_id)
        if (match) { setProduct(match); return }
        if (items.length < 100) throw Error('Sản phẩm đã ngừng bán hoặc chưa được công khai.')
      }
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  useEffect(() => { if (new URLSearchParams(location.search).get('renew') === license.id) void load() }, [license.id])
  const plan = product?.plans.find(item => item.id === planId)
  return <div style={{ marginTop: 12 }}>
    {!product && <button className="btn-secondary" disabled={busy} onClick={load}>{busy ? 'Đang tải…' : license.is_trial ? 'Tải bộ cài / Mua bản quyền' : 'Tải bộ cài / Gia hạn'}</button>}
    {error && <p role="alert">{error}</p>}
    {product && <>
      <a href={'/san-pham/' + encodeURIComponent(product.slug)}>Tải bản cài đặt mới nhất</a>
      {!license.is_trial && license.expires_at && license.status !== 'revoked' && <>
        <p>Gia hạn giấy phép hiện tại:</p>
        <select aria-label="Gói gia hạn" value={planId} onChange={e => setPlanId(e.target.value)}>
          <option value="" disabled>Chọn gói gia hạn</option>
          {product.plans.filter(item => item.duration_days !== null).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        {plan && plan.duration_days !== null && <Checkout plan={plan} productName={product.name} licenseId={license.id} returnUrl={'/tai-khoan?tab=licenses&renew=' + license.id + '&plan=' + plan.id} />}
      </>}
    </>}
  </div>
}
