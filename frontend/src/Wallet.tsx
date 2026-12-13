import { useEffect, useRef, useState } from 'react'

export type Transaction = {
  id: string
  tx_type: string
  amount_vnd: number
  balance_before_vnd: number
  balance_after_vnd: number
  tag: string | null
  created_at: string
}

export type WalletData = {
  balance_vnd: number
  transactions: Transaction[]
}

export type DepositOrder = {
  id: string
  deposit_code: string
  expected_amount_vnd: number
  actual_amount_vnd: number | null
  status: string
  expires_at: string
  paid_at: string | null
  qr_url: string
  bank_info: {
    bank_id: string
    account_no: string
    account_name: string
  }
}

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })

export default function WalletView({ token, renew }: { token: string; renew: () => Promise<string> }) {
  const modal = useRef<HTMLDivElement>(null)
  const [wallet, setWallet] = useState<WalletData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showDeposit, setShowDeposit] = useState(() => new URLSearchParams(location.search).has('return_checkout'))
  const [minDeposit, setMinDeposit] = useState(10000)
  const [now, setNow] = useState(Date.now())
  const checkoutTarget = new URLSearchParams(location.search).get('return_checkout')
  let checkoutUrl = ''
  try {
    const url = new URL(checkoutTarget || '', location.origin)
    if (checkoutTarget && url.origin === location.origin) checkoutUrl = url.pathname + url.search
  } catch {}
  const [amount, setAmount] = useState(() => Math.max(10000, Number(new URLSearchParams(location.search).get('amount')) || 50000))
  const [activeDeposit, setActiveDeposit] = useState<DepositOrder | null>(null)
  const [busy, setBusy] = useState(false)
  const [copiedKey, setCopiedKey] = useState('')
  const [promoConfig, setPromoConfig] = useState<{ enabled?: boolean; percent?: number; min_vnd?: number; title?: string } | null>(null)

  useEffect(() => {
    fetch('/api/v1/public/config')
      .then(r => r.json())
      .then(c => {
        const minimum = Number(c.min_deposit_vnd) || 10000
        setMinDeposit(minimum)
        setAmount(value => Math.max(value, minimum))
        if (c.deposit_promo_enabled) {
          setPromoConfig({
            enabled: c.deposit_promo_enabled,
            percent: c.deposit_promo_percent,
            min_vnd: c.deposit_promo_min_vnd,
            title: c.deposit_promo_title,
          })
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!activeDeposit || activeDeposit.status !== 'PENDING') return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [activeDeposit])
  const remaining = activeDeposit ? Math.max(0, Math.ceil((Date.parse(activeDeposit.expires_at) - now) / 1000)) : 0

  useEffect(() => {
    if (!showDeposit) return
    const previous = document.activeElement as HTMLElement | null
    const focusable = () => Array.from(modal.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), a[href]') || [])
    focusable()[0]?.focus()
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setShowDeposit(false); return }
      if (event.key !== 'Tab') return
      const items = focusable(), first = items[0], last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', keydown)
    return () => { document.removeEventListener('keydown', keydown); previous?.focus() }
  }, [showDeposit])

  async function api(path: string, method = 'GET', data?: object) {
    const send = (access: string) =>
      fetch('/api/v1/wallet' + path, {
        method,
        headers: {
          Authorization: 'Bearer ' + access,
          'Content-Type': 'application/json',
        },
        body: data && JSON.stringify(data),
      })
    let res = await send(token)
    if (res.status === 401) res = await send(await renew())
    const json = await res.json()
    if (!res.ok) throw new Error(json.detail || 'Lỗi kết nối ví số dư.')
    return json
  }

  async function loadWallet() {
    try {
      const data = await api('')
      setWallet(data)
      setError('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadWallet()
  }, [])

  useEffect(() => {
    if (!activeDeposit || activeDeposit.status !== 'PENDING' || activeDeposit.id === 'demo-order-id') return
    const interval = setInterval(async () => {
      try {
        const order: DepositOrder = await api('/deposits/' + activeDeposit.id)
        if (order.status !== 'PENDING') {
          setActiveDeposit(order)
          await loadWallet()
          if (checkoutUrl && ['PAID', 'PAID_MISMATCH'].includes(order.status)) location.assign(checkoutUrl)
        }
      } catch {
        // bỏ qua lỗi polling
      }
    }, 3000)
    return () => clearInterval(interval)
  }, [activeDeposit])

  async function handleCreateDeposit(e: React.FormEvent) {
    e.preventDefault()
    if (!Number.isSafeInteger(amount) || amount < minDeposit) { setError('Số tiền nạp tối thiểu là ' + money.format(minDeposit)); return }
    setBusy(true)
    setError('')
    try {
      const order = await api('/deposits', 'POST', { amount_vnd: amount })
      setActiveDeposit(order)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(''), 2000)
    } catch { setError('Không thể sao chép. Vui lòng chọn và chép nội dung thủ công.') }
  }
  async function saveQr() {
    if (!activeDeposit) return
    try {
      const response = await fetch(activeDeposit.qr_url)
      if (!response.ok) throw Error()
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url; link.download = activeDeposit.deposit_code + '.png'; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch { setError('Không lưu được ảnh tự động. Hãy nhấn giữ ảnh QR để lưu trên điện thoại.') }
  }

  return (
    <div>
      {/* NOVIX Dashboard Wallet Card */}
      <div className="dub-wallet-card">
        <div className="wallet-badge-row">
          <span className="wallet-badge">
            <span style={{ color: 'var(--color-electric-blue)' }}>✦</span>
            <span>VÍ SỐ DƯ TÀI KHOẢN</span>
          </span>
          <span style={{ fontSize: 12, color: 'var(--color-fog)', fontWeight: 500 }}>
            Tự động khớp lệnh 24/7
          </span>
        </div>

        <div className="wallet-balance-box">
          <div>
            <div className="balance-title">Số dư khả dụng</div>
            <div className="balance-amount">
              {wallet ? money.format(wallet.balance_vnd) : loading ? 'Đang tải…' : 'Chưa xác định'}
            </div>
          </div>
          <button
            className="btn-primary"
            onClick={() => {
              setShowDeposit(true)
              setActiveDeposit(null)
            }}
          >
            + Nạp tiền VietQR
          </button>
        </div>

        <div>
          <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-midnight-ink)', margin: '0 0 12px 0' }}>
            Lịch sử biến động số dư
          </h3>
          {loading ? <p role="status">Đang tải giao dịch…</p> : !wallet ? <button className="btn-secondary" onClick={loadWallet}>Thử tải lại ví</button> : wallet.transactions.length > 0 ? (
            <div className="tx-table-wrap">
              <table className="tx-table">
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Loại</th>
                    <th>Số tiền</th>
                    <th>Số dư sau GD</th>
                    <th>Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {wallet.transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td style={{ color: 'var(--color-fog)' }}>{new Date(tx.created_at).toLocaleString('vi-VN')}</td>
                      <td>
                        <span className={`tx-type-badge ${tx.tx_type === 'DEPOSIT' || tx.tx_type === 'BONUS' || tx.tx_type === 'AFFILIATE_COMMISSION' ? 'deposit' : 'purchase'}`}>
                          {tx.tx_type === 'DEPOSIT' ? 'Nạp tiền' : tx.tx_type === 'BONUS' ? '🎁 Thưởng nạp' : tx.tx_type === 'AFFILIATE_COMMISSION' ? '🤝 Hoa hồng CTV' : tx.tx_type === 'REFUND_TO_WALLET' ? '↩ Hoàn tiền' : tx.tx_type === 'RENEWAL' ? 'Gia hạn' : tx.tx_type === 'UPGRADE' ? 'Nâng cấp' : 'Mua bản quyền'}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600, color: tx.amount_vnd > 0 ? 'var(--color-mint-text)' : 'var(--color-midnight-ink)' }}>
                        {tx.amount_vnd > 0 ? '+' : ''}{money.format(tx.amount_vnd)}
                      </td>
                      <td style={{ color: 'var(--color-slate)' }}>{money.format(tx.balance_after_vnd)}</td>
                      <td style={{ color: 'var(--color-fog)' }}>{tx.tag || 'Giao dịch hệ thống'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--color-fog)', background: 'var(--color-subtle-bg)', border: '1px solid var(--color-ash)', borderRadius: 8 }}>
              Chưa có giao dịch nào được ghi nhận.
            </div>
          )}
        </div>
      </div>

      {error && <div style={{ marginTop: 16, color: 'var(--color-error-text)', fontSize: 13, background: 'var(--color-error-bg)', padding: 12, borderRadius: 6, border: '1px solid #fecaca' }}>{error}</div>}

      {/* NOVIX VietQR Modal */}
      {showDeposit && (
        <div className="qr-modal-backdrop">
          <div ref={modal} className="qr-modal-container" role="dialog" aria-modal="true" aria-label="Nạp tiền qua VietQR">
            {error && <p role="alert">{error}</p>}
            <div className="qr-modal-head">
              <h3 className="qr-modal-title">Nạp tiền vào ví qua VietQR</h3>
              <button
                className="btn-ghost"
                style={{ padding: '2px 8px', fontSize: 16 }}
                onClick={() => {
                  setShowDeposit(false)
                  setActiveDeposit(null)
                }}
              >
                ✕
              </button>
            </div>

            {!activeDeposit ? (
              <form onSubmit={handleCreateDeposit} style={{ display: 'grid', gap: 16 }}>
                {promoConfig?.enabled && (
                  <div style={{ background: 'var(--color-success-bg)', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: 'var(--color-success-text)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 16 }}>🎁</span>
                    <div>
                      <strong>Ưu đãi nạp tiền:</strong> {promoConfig.title || `Tặng ngay ${promoConfig.percent}% khi nạp từ ${money.format(promoConfig.min_vnd || 0)}`}
                    </div>
                  </div>
                )}
                <p style={{ fontSize: 13, color: 'var(--color-steel)', margin: 0 }}>
                  Chọn nhanh hạn mức nạp tiền tự động:
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {[20000, 50000, 100000, 200000, 500000].filter(val => val >= minDeposit).map((val) => (
                    <button
                      type="button"
                      key={val}
                      className={`category-pill ${amount === val ? 'active' : ''}`}
                      onClick={() => setAmount(val)}
                    >
                      {money.format(val)}
                    </button>
                  ))}
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--color-slate)', marginBottom: 6 }}>
                    Hoặc nhập số tiền tùy ý (VNĐ):
                  </label>
                  <input
                    type="number"
                    min={minDeposit}
                    step="1"
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    required
                    style={{ width: '100%', padding: '8px 12px', border: '1px solid var(--color-ash)', borderRadius: 6, fontSize: 13 }}
                  />
                  {promoConfig?.enabled && amount >= (promoConfig.min_vnd || 0) && (
                    <div style={{ marginTop: 6, fontSize: 12, color: 'var(--color-mint-text)', fontWeight: 600 }}>
                      ✨ Thưởng thêm: +{money.format(Math.floor(amount * (promoConfig.percent || 0) / 100))} (Tổng vào ví: {money.format(amount + Math.floor(amount * (promoConfig.percent || 0) / 100))})
                    </div>
                  )}
                </div>
                <button className="btn-primary" style={{ width: '100%', justifyContent: 'center', padding: '9px 0' }} disabled={busy}>
                  {busy ? 'Đang tạo mã VietQR…' : 'Khởi tạo mã VietQR →'}
                </button>
              </form>
            ) : (
              <div style={{ textAlign: 'center' }}>
                {activeDeposit.status === 'PENDING' && remaining > 0 ? (
                  <>
                    <p style={{ fontSize: 13, color: 'var(--color-steel)', margin: '0 0 12px' }}>
                      Quét mã QR dưới đây bằng bất kỳ ứng dụng ngân hàng nào
                    </p>
                    {activeDeposit.qr_url && (
                      <div className="qr-code-wrapper">
                        <img
                          src={activeDeposit.qr_url}
                          alt="Dynamic VietQR Code"
                          className="qr-image"
                        />
                      </div>
                    )}
                    <p role="status">Mã QR còn {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</p>
                    <button className="btn-secondary" onClick={saveQr}>Lưu ảnh mã QR</button>
                    <div className="vietqr-details-list">
                      <div className="vietqr-detail-row">
                        <span className="vietqr-detail-label">Ngân hàng:</span>
                        <strong className="vietqr-detail-val">{activeDeposit.bank_info.bank_id || 'MBBank'}</strong>
                      </div>
                      <div className="vietqr-detail-row">
                        <span className="vietqr-detail-label">Số tài khoản:</span>
                        <div className="vietqr-detail-val">
                          <span>{activeDeposit.bank_info.account_no}</span>
                          <button
                            type="button"
                            className="copy-pill-btn"
                            onClick={() => copy(activeDeposit.bank_info.account_no, 'stk')}
                          >
                            {copiedKey === 'stk' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>
                      <div className="vietqr-detail-row">
                        <span className="vietqr-detail-label">Chủ tài khoản:</span>
                        <strong className="vietqr-detail-val">{activeDeposit.bank_info.account_name}</strong>
                      </div>
                      <div className="vietqr-detail-row">
                        <span className="vietqr-detail-label">Số tiền:</span>
                        <div className="vietqr-detail-val">
                          <strong style={{ color: 'var(--color-electric-blue)' }}>{money.format(activeDeposit.expected_amount_vnd)}</strong>
                          <button
                            type="button"
                            className="copy-pill-btn"
                            onClick={() => copy(String(activeDeposit.expected_amount_vnd), 'tien')}
                          >
                            {copiedKey === 'tien' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>
                      <div className="vietqr-detail-row">
                        <span className="vietqr-detail-label">Nội dung chuyển:</span>
                        <div className="vietqr-detail-val">
                          <strong style={{ color: 'var(--color-midnight-ink)', fontFamily: 'var(--font-mono)' }}>{activeDeposit.deposit_code}</strong>
                          <button
                            type="button"
                            className="copy-pill-btn"
                            onClick={() => copy(activeDeposit.deposit_code, 'nd')}
                          >
                            {copiedKey === 'nd' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="qr-status-pill">
                      <span className="pulse-dot"></span>
                      <span>Đang chờ chuyển khoản, tự động kiểm tra trạng thái</span>
                    </div>
                  </>
                ) : ['PAID', 'PAID_MISMATCH'].includes(activeDeposit.status) ? (
                  <div style={{ padding: '24px 0' }}>
                    <div style={{ fontSize: 32, marginBottom: 8 }}>✅</div>
                    <h4 style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-mint-text)', margin: '0 0 8px 0' }}>
                      {activeDeposit.status === 'PAID_MISMATCH' ? 'Đã nhận số tiền khác với lệnh nạp' : 'Nạp tiền thành công!'}
                    </h4>
                    <p style={{ fontSize: 13, color: 'var(--color-fog)', margin: '0 0 16px 0' }}>
                      Đã cộng +{money.format(activeDeposit.actual_amount_vnd ?? activeDeposit.expected_amount_vnd)} vào ví của bạn.
                    </p>
                    <button
                      className="btn-primary"
                      onClick={() => {
                        setShowDeposit(false)
                        setActiveDeposit(null)
                      }}
                    >
                      Đóng cửa sổ
                    </button>
                  </div>
                ) : <div role="status"><p>{activeDeposit.status === 'EXPIRED' || remaining === 0 ? 'Mã QR đã hết hạn. Chưa có xác nhận tiền vào ví.' : 'Lệnh nạp chưa được thanh toán: ' + activeDeposit.status}</p><button className="btn-secondary" onClick={() => setActiveDeposit(null)}>Tạo lệnh nạp mới</button></div>}
                <p>Đã chuyển nhưng sau 2 phút chưa thấy tiền? <a href="/tai-lieu">Liên hệ hỗ trợ</a> kèm mã {activeDeposit.deposit_code} và biên lai.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
