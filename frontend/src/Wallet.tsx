import { notify, Skeleton } from './Feedback'
import { useEffect, useRef, useState } from 'react'
import { Icon } from './Novix'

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
  payment_provider?: string
  payment_url?: string | null
  payment_description?: string | null
  bank_info: {
    bank_id: string
    account_no: string
    account_name: string
  }
}

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
const transactionNotes: Record<string, string> = {
  MATCHED: 'Đã xác nhận chuyển khoản',
  MISMATCH_AMOUNT: 'Đã cộng đúng số tiền nhận',
  REUSED_QR: 'Chuyển khoản bổ sung',
  DEPOSIT_PROMO: 'Ưu đãi nạp tiền',
  REFUND_TO_WALLET: 'Hoàn tiền về ví',
}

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
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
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
    return () => { document.removeEventListener('keydown', keydown); document.body.style.overflow = previousOverflow; previous?.focus() }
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
    const depositId = new URLSearchParams(location.search).get('payment_deposit')
    if (depositId && /^[0-9a-f-]{36}$/i.test(depositId)) {
      api('/deposits/' + depositId).then(order => {
        setActiveDeposit(order); setShowDeposit(true)
      }).catch(e => setError((e as Error).message))
    }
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
      notify('Đã sao chép thông tin chuyển khoản.')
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
    <div className="wallet-view">
      <div className="dub-wallet-card">
        <div className="wallet-balance-box">
          <div className="wallet-balance-copy">
            <div className="wallet-hero-label"><Icon name="wallet" /> VÍ NOVIX</div>
            <div className="balance-title">Số dư khả dụng</div>
            <div className={`balance-amount${wallet && money.format(wallet.balance_vnd).length > 13 ? ' balance-amount-long' : ''}`} aria-live="polite">
              {wallet ? money.format(wallet.balance_vnd) : loading ? 'Đang tải…' : 'Chưa xác định'}
            </div>
            <p>Dùng để mua phần mềm và gia hạn bản quyền.</p>
          </div>
          <div className="wallet-fund-action">
          <button
            className="wallet-deposit-button"
            onClick={() => {
              setShowDeposit(true)
              setActiveDeposit(null)
              setError('')
            }}
          >
            <span aria-hidden="true">+</span> Nạp tiền vào ví <Icon name="arrow" />
          </button>
          <span><Icon name="shield" /> Chuyển khoản VietQR</span>
          </div>
        </div>

        <section className="wallet-history" aria-labelledby="wallet-history-title">
          <div className="wallet-section-heading">
            <div><h2 id="wallet-history-title">Lịch sử giao dịch</h2><p>Theo dõi các khoản nạp và thanh toán của bạn.</p></div>
            {wallet && <span className="wallet-history-count">{wallet.transactions.length} giao dịch gần đây</span>}
          </div>
          {loading ? <Skeleton label="Đang tải giao dịch…" /> : !wallet ? <button className="btn-secondary" onClick={loadWallet}>Thử tải lại ví</button> : wallet.transactions.length > 0 ? (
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
                      <td style={{ color: 'var(--color-fog)' }}>{new Date(tx.created_at).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                      <td>
                        <span className={`tx-type-badge ${tx.tx_type === 'DEPOSIT' || tx.tx_type === 'BONUS' || tx.tx_type === 'AFFILIATE_COMMISSION' ? 'deposit' : 'purchase'}`}>
                          {tx.tx_type === 'DEPOSIT' ? 'Nạp tiền' : tx.tx_type === 'BONUS' ? 'Thưởng nạp' : tx.tx_type === 'AFFILIATE_COMMISSION' ? 'Hoa hồng CTV' : tx.tx_type === 'REFUND_TO_WALLET' ? 'Hoàn tiền' : tx.tx_type === 'RENEWAL' ? 'Gia hạn' : tx.tx_type === 'UPGRADE' ? 'Nâng cấp' : 'Mua bản quyền'}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600, color: tx.amount_vnd > 0 ? 'var(--color-mint-text)' : 'var(--color-midnight-ink)' }}>
                        {tx.amount_vnd > 0 ? '+' : ''}{money.format(tx.amount_vnd)}
                      </td>
                      <td style={{ color: 'var(--color-slate)' }}>{money.format(tx.balance_after_vnd)}</td>
                      <td style={{ color: 'var(--color-fog)' }}>{transactionNotes[tx.tag || ''] || 'Giao dịch đã ghi nhận'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="wallet-empty">
              <span className="wallet-empty-icon"><Icon name="orders" /></span>
              <h3>Chưa có giao dịch</h3>
              <p>Các khoản nạp tiền, mua phần mềm và gia hạn<br className="wallet-desktop-break" /> sẽ xuất hiện tại đây.</p>
            </div>
          )}
        </section>
        <div className="wallet-help"><span><Icon name="shield" /> Số dư và lịch sử được cập nhật tự động.</span><a href="/ho-tro">Cần hỗ trợ? <Icon name="arrow" /></a></div>
      </div>

      {error && !showDeposit && <div className="wallet-error" role="alert">{error}</div>}

      {/* NOVIX VietQR Modal */}
      {showDeposit && (
        <div className="qr-modal-backdrop">
          <div ref={modal} className={`qr-modal-container${activeDeposit?.status === 'PENDING' && remaining > 0 ? ' qr-modal-payment' : ''}`} role="dialog" aria-modal="true" aria-labelledby="wallet-deposit-title">
            <div className="qr-modal-head">
              <div><span className="account-eyebrow">VÍ NOVIX</span><h2 id="wallet-deposit-title" className="qr-modal-title">{activeDeposit ? 'Thanh toán chuyển khoản' : 'Thêm tiền vào ví'}</h2></div>
              <button
                className="wallet-modal-close"
                aria-label="Đóng cửa sổ nạp tiền"
                onClick={() => {
                  setShowDeposit(false)
                  setActiveDeposit(null)
                }}
              >
                ✕
              </button>
            </div>
            {error && <p className="wallet-error" role="alert">{error}</p>}

            {!activeDeposit ? (
              <form onSubmit={handleCreateDeposit} className="wallet-deposit-form">
                <p className="wallet-modal-intro">Chọn số tiền muốn nạp. Bạn có thể quét QR bằng ứng dụng ngân hàng hoặc mở trang thanh toán payOS.</p>
                <div className="wallet-amount-presets" aria-label="Chọn nhanh số tiền nạp">
                  {[...new Set([minDeposit, 50000, 100000, 200000])].filter(value => value >= minDeposit).map(value => (
                    <button type="button" key={value} aria-pressed={amount === value} onClick={() => setAmount(value)}>{money.format(value)}</button>
                  ))}
                </div>
                {promoConfig?.enabled && (
                  <div style={{ background: 'var(--color-success-bg)', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: 'var(--color-success-text)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 16 }}>🎁</span>
                    <div>
                      <strong>Ưu đãi nạp tiền:</strong> {promoConfig.title || `Tặng ngay ${promoConfig.percent}% khi nạp từ ${money.format(promoConfig.min_vnd || 0)}`}
                    </div>
                  </div>
                )}
                <div>
                  <label htmlFor="wallet-deposit-amount" className="wallet-amount-label">
                    Số tiền muốn nạp
                  </label>
                  <input
                    type="number"
                    id="wallet-deposit-amount"
                    className="wallet-amount-input"
                    inputMode="numeric"
                    min={minDeposit}
                    max={1000000000}
                    step="1"
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    required
                  />
                  <p className="wallet-minimum">Đơn vị VNĐ · Tối thiểu {money.format(minDeposit)}</p>
                  {promoConfig?.enabled && amount >= (promoConfig.min_vnd || 0) && (
                    <div style={{ marginTop: 6, fontSize: 12, color: 'var(--color-mint-text)', fontWeight: 600 }}>
                      ✨ Thưởng thêm: +{money.format(Math.floor(amount * (promoConfig.percent || 0) / 100))} (Tổng vào ví: {money.format(amount + Math.floor(amount * (promoConfig.percent || 0) / 100))})
                    </div>
                  )}
                </div>
                <button className="btn-primary wallet-submit" disabled={busy}>
                  {busy ? 'Đang tạo mã QR…' : 'Tạo mã thanh toán'} <Icon name="arrow" />
                </button>
                <p className="wallet-form-note"><Icon name="shield" /> Chỉ cộng ví sau khi nhận được xác nhận thanh toán.</p>
              </form>
            ) : (
              <div style={{ textAlign: 'center' }}>
                {activeDeposit.status === 'PENDING' && remaining > 0 ? (
                  <div className="wallet-payment-layout">
                  <div className="wallet-qr-panel">
                    <p className="wallet-qr-instruction">
                      Mở ứng dụng ngân hàng để quét mã
                    </p>
                    {activeDeposit.qr_url && (
                      <div className="qr-code-wrapper">
                        <img
                          src={activeDeposit.qr_url}
                          alt={'Mã QR chuyển khoản cho lệnh ' + activeDeposit.deposit_code}
                          className="qr-image"
                        />
                      </div>
                    )}
                    <p className="wallet-qr-timer" role="timer" aria-live="off">Mã hết hạn sau <strong>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</strong></p>
                    <button className="wallet-save-qr" onClick={saveQr}><Icon name="download" /> Lưu ảnh mã QR</button>
                  </div>
                  <div className="wallet-transfer-panel">
                    <h3>Thông tin chuyển khoản</h3>
                    <p className="wallet-transfer-hint">Kiểm tra thông tin trước khi xác nhận.</p>
                    <div className="vietqr-details-list">
                      <div className="vietqr-detail-row">
                        <span className="vietqr-detail-label">Ngân hàng:</span>
                        <strong className="vietqr-detail-val">{['970422', 'MBBank', 'MB'].includes(activeDeposit.bank_info.bank_id) ? 'MB Bank' : activeDeposit.bank_info.bank_id || 'Chưa có thông tin'}</strong>
                      </div>
                      <div className="vietqr-detail-row">
                        <span className="vietqr-detail-label">Số tài khoản:</span>
                        <div className="vietqr-detail-val">
                          <span>{activeDeposit.bank_info.account_no}</span>
                          <button
                            type="button"
                            className="copy-pill-btn"
                            aria-label="Sao chép số tài khoản"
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
                            aria-label="Sao chép nội dung chuyển khoản"
                            onClick={() => copy(String(activeDeposit.expected_amount_vnd), 'tien')}
                          >
                            {copiedKey === 'tien' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>
                      <div className="vietqr-detail-row">
                        <span className="vietqr-detail-label">Nội dung chuyển:</span>
                        <div className="vietqr-detail-val">
                          <strong style={{ color: 'var(--color-midnight-ink)', fontFamily: 'var(--font-mono)' }}>{activeDeposit.payment_description || activeDeposit.deposit_code}</strong>
                          <button
                            type="button"
                            className="copy-pill-btn"
                            onClick={() => copy(activeDeposit.payment_description || activeDeposit.deposit_code, 'nd')}
                          >
                            {copiedKey === 'nd' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>
                    </div>
                    {activeDeposit.payment_url && (
                      <a className="btn-primary wallet-payos-link" href={activeDeposit.payment_url} target="_blank" rel="noopener noreferrer">Thanh toán trên payOS <Icon name="arrow" /></a>
                    )}
                    <div className="qr-status-pill">
                      <span className="pulse-dot"></span>
                      <span>Đang chờ xác nhận thanh toán</span>
                    </div>
                  </div>
                  </div>
                ) : ['PAID', 'PAID_MISMATCH'].includes(activeDeposit.status) ? (
                  <div className="wallet-payment-result">
                    <span className="wallet-result-icon"><Icon name="shield" /></span>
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
                {!['PAID', 'PAID_MISMATCH'].includes(activeDeposit.status) && <p className="wallet-transfer-support">Chưa nhận được tiền sau 2 phút? <a href="/ho-tro">Liên hệ hỗ trợ</a> với mã <strong>{activeDeposit.deposit_code}</strong>.</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
