import { useEffect, useState } from 'react'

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
  const [wallet, setWallet] = useState<WalletData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showDeposit, setShowDeposit] = useState(false)
  const [amount, setAmount] = useState(50000)
  const [activeDeposit, setActiveDeposit] = useState<DepositOrder | null>(null)
  const [busy, setBusy] = useState(false)
  const [copiedKey, setCopiedKey] = useState('')
  const [promoConfig, setPromoConfig] = useState<{ enabled?: boolean; percent?: number; min_vnd?: number; title?: string } | null>(null)

  useEffect(() => {
    fetch('/api/v1/public/config')
      .then(r => r.json())
      .then(c => {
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

  // Hỗ trợ preview modal cho chụp ảnh/test
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('preview_qr') === '1') {
      setShowDeposit(true)
      setActiveDeposit({
        id: 'demo-order-id',
        deposit_code: 'NAP998877',
        expected_amount_vnd: 50000,
        actual_amount_vnd: null,
        status: 'PENDING',
        expires_at: new Date(Date.now() + 900000).toISOString(),
        paid_at: null,
        qr_url: 'https://img.vietqr.io/image/970422-0987654321-compact2.png?amount=50000&addInfo=NAP998877&accountName=KHO%20PHAN%20MEM%20DESKTOP',
        bank_info: {
          bank_id: 'MBBANK (Quân Đội)',
          account_no: '0987654321',
          account_name: 'KHO PHAN MEM DESKTOP',
        },
      })
    }
  }, [])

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
        }
      } catch {
        // bỏ qua lỗi polling
      }
    }, 3000)
    return () => clearInterval(interval)
  }, [activeDeposit])

  async function handleCreateDeposit(e: React.FormEvent) {
    e.preventDefault()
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

  function copy(text: string, key: string) {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(''), 2000)
  }

  return (
    <div>
      {/* Dub Dashboard Wallet Card */}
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
              {wallet ? money.format(wallet.balance_vnd) : '0 ₫'}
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
          {wallet && wallet.transactions.length > 0 ? (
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
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--color-fog)', background: '#fafafa', border: '1px solid var(--color-ash)', borderRadius: 8 }}>
              Chưa có giao dịch nào được ghi nhận.
            </div>
          )}
        </div>
      </div>

      {error && <div style={{ marginTop: 16, color: '#b91c1c', fontSize: 13, background: '#fef2f2', padding: 12, borderRadius: 6, border: '1px solid #fecaca' }}>{error}</div>}

      {/* Dub VietQR Modal */}
      {showDeposit && (
        <div className="qr-modal-backdrop">
          <div className="qr-modal-container">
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
                  <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: '#166534', display: 'flex', alignItems: 'center', gap: 8 }}>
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
                  {[20000, 50000, 100000, 200000, 500000].map((val) => (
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
                    min="10000"
                    step="1000"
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
                {activeDeposit.status === 'PENDING' ? (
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
                      <span>Đang chờ chuyển khoản (tự động cộng ví trong 2s)</span>
                    </div>
                  </>
                ) : (
                  <div style={{ padding: '24px 0' }}>
                    <div style={{ fontSize: 32, marginBottom: 8 }}>✅</div>
                    <h4 style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-mint-text)', margin: '0 0 8px 0' }}>
                      Nạp tiền thành công!
                    </h4>
                    <p style={{ fontSize: 13, color: 'var(--color-fog)', margin: '0 0 16px 0' }}>
                      Đã cộng +{money.format(activeDeposit.actual_amount_vnd || activeDeposit.expected_amount_vnd)} vào ví của bạn.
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
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
