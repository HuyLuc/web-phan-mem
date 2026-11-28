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
      {/* Fintech Wallet Card */}
      <div className="wallet-fintech-card">
        <div className="wallet-fintech-header">
          <span className="tag">VÍ SỐ DƯ ĐIỆN TỬ</span>
          <span className="brand-mini">DYNAMIC VIETQR ⚡</span>
        </div>
        <div className="wallet-fintech-balance">
          <small>Số dư khả dụng</small>
          <h2>{wallet ? money.format(wallet.balance_vnd) : '0 ₫'}</h2>
        </div>
        <div className="wallet-fintech-action-row">
          <span style={{ fontSize: 13, color: '#c7d2fe' }}>
            Nạp tự động 24/7 · Không mất phí giao dịch
          </span>
          <button
            className="btn-deposit-gold"
            onClick={() => {
              setShowDeposit(true)
              setActiveDeposit(null)
            }}
          >
            <span>+ Nạp tiền VietQR</span>
          </button>
        </div>
      </div>

      {error && <div className="notice-box" role="alert" style={{ marginTop: 20 }}>{error}</div>}

      {/* VietQR Modal */}
      {showDeposit && (
        <div className="deposit-overlay">
          <div className="deposit-modal-box">
            <div className="modal-header-row">
              <h3>Nạp tiền vào ví qua VietQR</h3>
              <button
                className="modal-close-icon"
                onClick={() => {
                  setShowDeposit(false)
                  setActiveDeposit(null)
                }}
              >
                ✕
              </button>
            </div>

            {!activeDeposit ? (
              <form onSubmit={handleCreateDeposit}>
                <p style={{ fontSize: 14, color: 'var(--muted)', margin: '0 0 12px' }}>
                  Chọn nhanh số tiền nạp hoặc nhập số tiền tùy ý (tối thiểu 10.000 đ):
                </p>
                <div className="preset-chips-wrap">
                  {[20000, 50000, 100000, 200000, 500000].map((val) => (
                    <button
                      type="button"
                      key={val}
                      className={`preset-chip ${amount === val ? 'active' : ''}`}
                      onClick={() => setAmount(val)}
                    >
                      {money.format(val)}
                    </button>
                  ))}
                </div>
                <label>
                  Số tiền tùy chỉnh:
                  <input
                    type="number"
                    min="10000"
                    step="1000"
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    required
                  />
                </label>
                <button className="btn-primary" style={{ width: '100%', marginTop: 16 }} disabled={busy}>
                  {busy ? 'Đang tạo mã VietQR…' : 'Tạo mã thanh toán VietQR →'}
                </button>
              </form>
            ) : (
              <div style={{ textAlign: 'center' }}>
                {activeDeposit.status === 'PENDING' ? (
                  <>
                    <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 12px' }}>
                      Mở app ngân hàng quét mã QR bên dưới. Số tiền và nội dung chuyển khoản đã được điền sẵn.
                    </p>
                    {activeDeposit.qr_url && (
                      <div className="qr-frame">
                        <img
                          src={activeDeposit.qr_url}
                          alt="Dynamic VietQR Code"
                        />
                      </div>
                    )}
                    <div className="transfer-summary-box">
                      <div className="transfer-line">
                        <span className="meta-key">Ngân hàng:</span>
                        <strong className="meta-val">{activeDeposit.bank_info.bank_id || 'MBBank'}</strong>
                      </div>
                      <div className="transfer-line">
                        <span className="meta-key">Số tài khoản:</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong className="meta-val">{activeDeposit.bank_info.account_no}</strong>
                          <button
                            type="button"
                            className={`copy-pill-btn ${copiedKey === 'stk' ? 'copied' : ''}`}
                            onClick={() => copy(activeDeposit.bank_info.account_no, 'stk')}
                          >
                            {copiedKey === 'stk' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>
                      <div className="transfer-line">
                        <span className="meta-key">Tên thụ hưởng:</span>
                        <strong className="meta-val">{activeDeposit.bank_info.account_name}</strong>
                      </div>
                      <div className="transfer-line">
                        <span className="meta-key">Số tiền nạp:</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong className="meta-val" style={{ color: 'var(--primary)', fontSize: 16 }}>
                            {money.format(activeDeposit.expected_amount_vnd)}
                          </strong>
                          <button
                            type="button"
                            className={`copy-pill-btn ${copiedKey === 'tien' ? 'copied' : ''}`}
                            onClick={() => copy(String(activeDeposit.expected_amount_vnd), 'tien')}
                          >
                            {copiedKey === 'tien' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>
                      <div className="transfer-line">
                        <span className="meta-key">Nội dung chuyển:</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div className="code-badge-highlight">
                            <code>{activeDeposit.deposit_code}</code>
                          </div>
                          <button
                            type="button"
                            className={`copy-pill-btn ${copiedKey === 'nd' ? 'copied' : ''}`}
                            onClick={() => copy(activeDeposit.deposit_code, 'nd')}
                          >
                            {copiedKey === 'nd' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="listening-pulse">
                      <span className="pulse-dot" />
                      <span>Đang chờ ngân hàng xác nhận giao dịch tự động…</span>
                    </div>
                  </>
                ) : (
                  <div style={{ padding: '32px 16px' }}>
                    <div style={{ fontSize: 44, color: '#10b981', marginBottom: 12 }}>✓</div>
                    <h4 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 8px' }}>
                      Nạp tiền thành công!
                    </h4>
                    <p style={{ color: 'var(--muted)', fontSize: 14 }}>
                      Số tiền {money.format(activeDeposit.actual_amount_vnd || activeDeposit.expected_amount_vnd)} đã được cộng vào ví của bạn.
                    </p>
                    <button
                      className="btn-primary"
                      style={{ marginTop: 16 }}
                      onClick={() => setShowDeposit(false)}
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

      {/* Lịch sử giao dịch */}
      <div className="history-section">
        <h3>Lịch sử giao dịch ví</h3>
        {wallet?.transactions.length ? (
          <ul className="tx-cards-list">
            {wallet.transactions.map((tx) => (
              <li className="tx-card-row" key={tx.id}>
                <div>
                  <strong>{tx.tx_type === 'DEPOSIT' ? 'Nạp tiền VietQR' : tx.tx_type}</strong>
                  {tx.tag && <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--muted)' }}>({tx.tag})</span>}
                  <small>{new Date(tx.created_at).toLocaleString('vi-VN')}</small>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span
                    style={{
                      fontWeight: 700,
                      fontSize: 15,
                      color: tx.amount_vnd > 0 ? '#059669' : '#dc2626',
                    }}
                  >
                    {tx.amount_vnd > 0 ? '+' : ''}
                    {money.format(tx.amount_vnd)}
                  </span>
                  <small>Số dư sau: {money.format(tx.balance_after_vnd)}</small>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p style={{ color: 'var(--muted)', fontSize: 14 }}>Chưa có biến động số dư nào phát sinh.</p>
        )}
      </div>
    </div>
  )
}
