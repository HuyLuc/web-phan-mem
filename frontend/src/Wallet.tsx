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

  // Polling khi có lệnh nạp PENDING
  useEffect(() => {
    if (!activeDeposit || activeDeposit.status !== 'PENDING') return
    const interval = setInterval(async () => {
      try {
        const order: DepositOrder = await api('/deposits/' + activeDeposit.id)
        if (order.status !== 'PENDING') {
          setActiveDeposit(order)
          await loadWallet()
        }
      } catch {
        // bỏ qua lỗi polling tạm thời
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
    <section className="wallet-card">
      <div className="wallet-balance-row">
        <div>
          <small className="wallet-label">Số dư ví của bạn</small>
          <h2 className="wallet-balance">
            {wallet ? money.format(wallet.balance_vnd) : '---'}
          </h2>
        </div>
        <button
          className="cta"
          onClick={() => {
            setShowDeposit(true)
            setActiveDeposit(null)
          }}
        >
          + Nạp tiền VietQR
        </button>
      </div>

      {error && <p className="notice" role="alert">{error}</p>}

      {/* Modal / Popup Nạp tiền VietQR */}
      {showDeposit && (
        <div className="deposit-modal">
          <div className="deposit-dialog">
            <div className="dialog-head">
              <h3>Nạp tiền vào ví qua Dynamic VietQR</h3>
              <button
                className="close-btn"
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
                <p>Chọn hoặc nhập số tiền bạn muốn nạp (tối thiểu 10.000 đ):</p>
                <div className="preset-amounts">
                  {[20000, 50000, 100000, 200000, 500000].map((val) => (
                    <button
                      type="button"
                      key={val}
                      className={amount === val ? 'preset active' : 'preset'}
                      onClick={() => setAmount(val)}
                    >
                      {money.format(val)}
                    </button>
                  ))}
                </div>
                <label>
                  Số tiền khác:
                  <input
                    type="number"
                    min="10000"
                    step="1000"
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    required
                  />
                </label>
                <button className="cta" disabled={busy}>
                  {busy ? 'Đang tạo mã VietQR…' : 'Tạo mã thanh toán VietQR →'}
                </button>
              </form>
            ) : (
              <div className="vietqr-box">
                {activeDeposit.status === 'PENDING' ? (
                  <>
                    <p className="qr-hint">
                      Quét mã QR dưới đây bằng app ngân hàng của bạn. Số tiền và nội dung chuyển khoản đã được điền sẵn.
                    </p>
                    {activeDeposit.qr_url && (
                      <div className="qr-image-wrap">
                        <img
                          src={activeDeposit.qr_url}
                          alt="Mã Dynamic VietQR"
                          className="vietqr-img"
                        />
                        <a
                          className="text-action"
                          href={activeDeposit.qr_url}
                          target="_blank"
                          rel="noreferrer"
                          download="vietqr.png"
                        >
                          Tải ảnh mã QR ⤓
                        </a>
                      </div>
                    )}
                    <div className="transfer-details">
                      <div className="detail-item">
                        <span>Ngân hàng:</span>
                        <strong>{activeDeposit.bank_info.bank_id || 'Ngân hàng thụ hưởng'}</strong>
                      </div>
                      <div className="detail-item">
                        <span>Số tài khoản:</span>
                        <div className="with-copy">
                          <strong>{activeDeposit.bank_info.account_no}</strong>
                          <button
                            type="button"
                            onClick={() => copy(activeDeposit.bank_info.account_no, 'stk')}
                          >
                            {copiedKey === 'stk' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>
                      <div className="detail-item">
                        <span>Chủ tài khoản:</span>
                        <strong>{activeDeposit.bank_info.account_name}</strong>
                      </div>
                      <div className="detail-item">
                        <span>Số tiền:</span>
                        <div className="with-copy">
                          <strong className="amount-highlight">
                            {money.format(activeDeposit.expected_amount_vnd)}
                          </strong>
                          <button
                            type="button"
                            onClick={() => copy(String(activeDeposit.expected_amount_vnd), 'amount')}
                          >
                            {copiedKey === 'amount' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>
                      <div className="detail-item note-highlight">
                        <span>Nội dung bắt buộc:</span>
                        <div className="with-copy">
                          <code>{activeDeposit.deposit_code}</code>
                          <button
                            type="button"
                            onClick={() => copy(activeDeposit.deposit_code, 'code')}
                          >
                            {copiedKey === 'code' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>
                    </div>
                    <div className="waiting-spinner">
                      <span className="dot-pulse" /> Đang đợi ngân hàng ghi nhận giao dịch… (Tự động cập nhật)
                    </div>
                  </>
                ) : (
                  <div className="success-box">
                    <h4> Thanh toán thành công!</h4>
                    <p>
                      Đã cộng{' '}
                      <strong>{money.format(activeDeposit.actual_amount_vnd || activeDeposit.expected_amount_vnd)}</strong>{' '}
                      vào ví của bạn.
                    </p>
                    {activeDeposit.status === 'PAID_MISMATCH' && (
                      <p className="notice">
                        Lưu ý: Số tiền thực nhận lệch so với lệnh tạo ban đầu. Hệ thống đã cộng đúng số tiền thực nhận vào ví.
                      </p>
                    )}
                    <button
                      className="cta"
                      onClick={() => {
                        setShowDeposit(false)
                        setActiveDeposit(null)
                      }}
                    >
                      Đóng
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lịch sử giao dịch */}
      <div className="wallet-history">
        <h3>Lịch sử giao dịch</h3>
        {loading ? (
          <p>Đang tải lịch sử…</p>
        ) : !wallet || wallet.transactions.length === 0 ? (
          <p className="empty-msg">Chưa có giao dịch nào được ghi nhận.</p>
        ) : (
          <ul className="tx-list">
            {wallet.transactions.map((tx) => (
              <li key={tx.id} className="tx-item">
                <div>
                  <strong>
                    {tx.tx_type === 'DEPOSIT'
                      ? 'Nạp tiền vào ví'
                      : tx.tx_type === 'PURCHASE'
                      ? 'Mua phần mềm'
                      : tx.tx_type === 'RENEWAL'
                      ? 'Gia hạn phần mềm'
                      : tx.tx_type === 'ADMIN_ADJUST'
                      ? 'Điều chỉnh quản trị'
                      : tx.tx_type}
                  </strong>
                  {tx.tag && <span className="pill tag-pill">{tx.tag}</span>}
                  <small>{new Date(tx.created_at).toLocaleString('vi-VN')}</small>
                </div>
                <b className={tx.amount_vnd >= 0 ? 'text-green' : 'text-red'}>
                  {tx.amount_vnd >= 0 ? '+' : ''}
                  {money.format(tx.amount_vnd)}
                </b>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
