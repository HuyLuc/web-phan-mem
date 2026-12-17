import { useEffect, useState } from 'react'
import { offerPrice, shop, type Offer, type Receipt } from './Shopping'
import { Icon } from './Novix'
import { refresh } from './session'
import { money, type Plan } from './catalog'

export default function Checkout({ plan, productName, couponCode, discount = 0, returnUrl, licenseId, qr, offer, onPayment, lock }: {
  onPayment?: (info: Receipt) => void; lock?: (value: boolean) => void
  qr?: boolean; offer?: Offer
  plan: Plan; productName: string; couponCode?: string; discount?: number; returnUrl: string; licenseId?: string
}) {
  const [balance, setBalance] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)
  const [key] = useState(() => licenseId ? undefined : crypto.randomUUID())
  const total = offer ? offerPrice(offer) : Math.max(0, plan.price_vnd - discount)
  const missing = balance === null ? 0 : Math.max(0, total - balance)
  const loginUrl = '/tai-khoan?return_url=' + encodeURIComponent(returnUrl)
  const topupUrl = '/tai-khoan?amount=' + missing + '&return_checkout=' + encodeURIComponent(returnUrl)

  useEffect(() => {
    let active = true
    refresh().then(async session => {
      const res = await fetch('/api/v1/wallet', { headers: { Authorization: 'Bearer ' + session.access_token } })
      if (!res.ok) throw Error('Chưa tải được số dư ví. Bạn có thể thử lại khi xác nhận.')
      const data = await res.json()
      if (active) setBalance(data.balance_vnd)
    }, () => { if (active) setNeedsLogin(true) }).catch(() => { if (active) setError('Chưa tải được số dư. Vui lòng thử xác nhận lại.') })
    return () => { active = false }
  }, [])

  async function purchase(method: 'qr' | 'wallet') {
    if (busy) return
    setBusy(true); lock?.(true)
    setError('')
    try {
      if (!licenseId) {
        const result = await shop('purchases', 'POST', { key, method, total, offer_id: offer?.id,
          plan_id: offer ? offer.items[0].id : plan.id, coupon_code: couponCode })
        if (result.status === 'completed') location.assign('/tai-khoan?tab=licenses')
        else onPayment?.(result)
        return
      }
      const session = await refresh()
      const response = await fetch('/api/v1/orders/checkout', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({ plan_id: plan.id, order_type: licenseId ? 'RENEWAL' : 'NEW', target_license_id: licenseId, coupon_code: couponCode }),
      })
      const data = await response.json()
      if (response.status === 401) { setNeedsLogin(true); throw Error('Phiên đăng nhập đã hết hạn.') }
      if (response.status === 402) {
        setBalance(Math.max(0, total - Number(data.detail?.needed_amount_vnd || total)))
        throw Error('Số dư chưa đủ. Vui lòng nạp bù rồi xác nhận lại.')
      }
      if (!response.ok) throw Error(typeof data.detail === 'string' ? data.detail : data.detail?.message || 'Không thể thanh toán.')
      location.assign('/tai-khoan?tab=licenses')
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false); lock?.(false) }
  }

  if (!needsLogin && balance === null && !error && !busy) return <p role="status">Đang kiểm tra số dư ví…</p>

  return <div className="checkout-confirm">
    {offer ? <p>{offer.items.map(i => i.name + ' · ' + i.plan).join(' + ')}</p> : <p>{licenseId ? 'Gia hạn' : 'Mua'} {productName} · {plan.name} · {plan.duration_days === null ? 'Vĩnh viễn' : `${plan.duration_days} ngày`} · {plan.max_devices} máy</p>}
    {!needsLogin && balance !== null && <div className="balance-line"><Icon name="wallet" />Số dư ví <strong>{money.format(balance)}</strong></div>}
    {error && <p role="alert">{error}</p>}
    {!needsLogin && qr && total > 0 && <button className="btn-primary nv-buy" disabled={busy}
      onClick={() => purchase('qr')}>Thanh toán QR · {money.format(total)}</button>}
    {needsLogin ? <a className="btn-primary" href={loginUrl}>Đăng nhập để thanh toán</a> : missing > 0 ?
      <a className={qr ? 'btn-secondary' : 'btn-primary'} href={topupUrl}>Nạp bù {money.format(missing)} qua VietQR</a> :
      <button className={qr && total > 0 ? 'btn-secondary nv-buy' : 'btn-primary'} disabled={busy} onClick={() => purchase('wallet')}>{busy ? 'Đang xử lý…' : `Xác nhận thanh toán ${money.format(total)} bằng ví`}</button>}
    <p className="refund-policy">Khi xác nhận, bạn đồng ý với <a href="/hoan-tien">Chính sách hoàn tiền</a>.</p>
  </div>
}
