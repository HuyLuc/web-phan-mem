import { useEffect, useRef, useState, type FormEvent } from 'react'
import AdminPanel from './AdminPanel'
import WalletView from './Wallet'
import './account.css'

type Session = { access_token: string; user: { email: string; full_name: string; role: string } }
type GoogleIdentity = {
  initialize: (options: { client_id: string; callback: (result: {credential: string}) => void }) => void
  renderButton: (element: HTMLElement, options: object) => void
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } }
    turnstile?: {
      render: (el: HTMLElement, options: object) => string
      remove: (id: string) => void
      reset: (id: string) => void
    }
  }
}

type LicenseItem = {
  id: string
  product_id: string
  product_name: string
  plan_id: string
  plan_name: string
  license_key: string
  status: string
  max_devices: number
  active_devices_count: number
  expires_at: string | null
  created_at: string
}

type DeviceItem = {
  id: string
  hwid: string
  device_name: string
  is_active: boolean
  activated_at: string | null
  last_seen_at: string | null
}

type OrderItem = {
  id: string
  order_code: string
  product_id: string
  product_name: string
  plan_id: string
  plan_name: string
  order_type: string
  amount_vnd: number
  status: string
  license_key: string | null
  created_at: string
}

type UpgradeOption = {
  current_plan_id: string
  current_plan_name: string
  days_remaining: number
  credit_vnd: number
  target_plan_id: string
  target_plan_name: string
  target_plan_price_vnd: number
  target_plan_duration_days: number | null
  target_plan_max_devices: number
  amount_to_pay_vnd: number
}

type CommissionItem = {
  id: string
  order_id: string
  order_amount_vnd: number
  commission_rate_percent: number
  commission_amount_vnd: number
  status: string
  created_at: string
  referred_user_email?: string
}

type AffiliateDashboard = {
  referral_code: string
  referral_link_path: string
  is_enabled: boolean
  commission_rate_percent: number
  total_referred_users: number
  total_commission_earned_vnd: number
  recent_commissions: CommissionItem[]
}

const scripts = new Map<string, Promise<void>>()
function loadScript(url: string) {
  if (!scripts.has(url)) {
    scripts.set(url, new Promise<void>((resolve, reject) => {
      const tag = document.createElement('script')
      tag.src = url
      tag.async = true
      tag.onload = () => resolve()
      tag.onerror = () => { scripts.delete(url); tag.remove(); reject(Error('Không tải được dịch vụ xác thực.')) }
      document.head.append(tag)
    }))
  }
  return scripts.get(url)!
}

async function auth(path: string, body?: object) {
  const response = await fetch('/api/v1/auth/' + path, { method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  const data = await response.json()
  if (!response.ok) throw Error(data.detail || 'Không thể kết nối tài khoản.')
  return data
}
let refreshing: Promise<Session> | undefined
function refresh() {
  refreshing ??= auth('refresh').finally(() => { refreshing = undefined }) as Promise<Session>
  return refreshing
}

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })

function AccountView({ admin = false }: { admin?: boolean }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [register, setRegister] = useState(false)
  const [message, setMessage] = useState('')
  const [activeTab, setActiveTab] = useState<'wallet' | 'licenses' | 'orders' | 'affiliate'>('wallet')
  const [licenses, setLicenses] = useState<LicenseItem[]>([])
  const [orders, setOrders] = useState<OrderItem[]>([])
  const [affiliateData, setAffiliateData] = useState<AffiliateDashboard | null>(null)
  const [copiedKey, setCopiedKey] = useState('')
  const [expandedLicId, setExpandedLicId] = useState<string | null>(null)
  const [licenseDevices, setLicenseDevices] = useState<Record<string, DeviceItem[]>>({})
  const [loadingDevices, setLoadingDevices] = useState<string | null>(null)
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null)
  const [deviceMsg, setDeviceMsg] = useState<{ licId: string; text: string; error?: boolean } | null>(null)
  const [upgradingLicId, setUpgradingLicId] = useState<string | null>(null)
  const [upgradeOptions, setUpgradeOptions] = useState<Record<string, UpgradeOption[]>>({})
  const [loadingUpgrade, setLoadingUpgrade] = useState<string | null>(null)
  const [upgradeMsg, setUpgradeMsg] = useState<{ licId: string; text: string; error?: boolean } | null>(null)
  const [upgradeBusy, setUpgradeBusy] = useState(false)

  const googleButton = useRef<HTMLDivElement>(null)
  const challengeBox = useRef<HTMLDivElement>(null)
  const challenge = useRef('')
  const widget = useRef<string | undefined>(undefined)

  // Xem trước UI nếu có param preview
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('preview') === 'wallet') {
      setSession({
        access_token: 'demo-token',
        user: { email: 'khachhang@example.com', full_name: 'Nguyễn Văn A', role: 'customer' },
      })
      setLoading(false)
    }
    if (params.get('tab') === 'licenses') setActiveTab('licenses')
    if (params.get('tab') === 'orders') setActiveTab('orders')
    if (params.get('tab') === 'affiliate') setActiveTab('affiliate')
    if (params.get('ref')) {
      try { localStorage.setItem('affiliate_ref', params.get('ref')!.trim().toUpperCase()) } catch {}
    }
    if (params.get('register') === '1') setRegister(true)
  }, [])

  const accept = (value: Session) => {
    setSession(value)
    setMessage('')
    const target = new URLSearchParams(location.search).get('return_url')
    if (target) {
      const url = new URL(target, location.origin)
      if (url.origin === location.origin && url.pathname !== location.pathname) location.assign(url.href)
    }
  }

  useEffect(() => {
    let active = true
    refresh().then(value => { if (active) setSession(value) }).catch(() => {}).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!session) return
    if (activeTab === 'licenses') {
      fetch('/api/v1/licenses/my-licenses', { headers: { Authorization: 'Bearer ' + session.access_token } })
        .then(res => res.json())
        .then(data => Array.isArray(data) && setLicenses(data))
        .catch(() => {})
    } else if (activeTab === 'orders') {
      fetch('/api/v1/orders/my-orders', { headers: { Authorization: 'Bearer ' + session.access_token } })
        .then(res => res.json())
        .then(data => Array.isArray(data) && setOrders(data))
        .catch(() => {})
    } else if (activeTab === 'affiliate') {
      fetch('/api/v1/affiliate/me', { headers: { Authorization: 'Bearer ' + session.access_token } })
        .then(res => res.json())
        .then(data => data && setAffiliateData(data))
        .catch(() => {})
    }
  }, [session, activeTab])

  useEffect(() => {
    if (loading || session) return
    let active = true
    const report = (err: Error) => { if (active) setMessage(err.message) }
    const client = import.meta.env.VITE_GOOGLE_CLIENT_ID
    const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY
    if (client) loadScript('https://accounts.google.com/gsi/client').then(() => {
      if (!active || !googleButton.current) return
      const google = window.google!.accounts.id
      google.initialize({ client_id: client, callback: ({ credential }) => { auth('google', { credential }).then(accept).catch(report) } })
      google.renderButton(googleButton.current, { theme: 'outline', size: 'large', locale: 'vi' })
    }).catch(report)
    if (sitekey) loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit').then(() => {
      if (!active || !challengeBox.current) return
      widget.current = window.turnstile!.render(challengeBox.current, { sitekey,
        callback: (token: string) => { challenge.current = token },
        'expired-callback': () => { challenge.current = '' } })
    }).catch(report)
    return () => { active = false; if (widget.current) window.turnstile?.remove(widget.current); widget.current = undefined; challenge.current = '' }
  }, [loading, session])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      const data = Object.fromEntries(new FormData(event.currentTarget))
      const refCode = localStorage.getItem('affiliate_ref') || undefined
      accept(await auth(register ? 'register' : 'login', { ...data, challenge: challenge.current, referral_code: register ? refCode : undefined }))
    } catch (error) {
      setMessage((error as Error).message)
      if (widget.current) { challenge.current = ''; window.turnstile?.reset(widget.current) }
    } finally { setBusy(false) }
  }

  function copy(text: string, key: string) {
    navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(''), 2000)
  }

  async function loadDevices(licId: string) {
    if (!session) return
    setLoadingDevices(licId)
    try {
      const res = await fetch(`/api/v1/licenses/${licId}/devices`, {
        headers: { Authorization: 'Bearer ' + session.access_token },
      })
      const data = await res.json()
      if (Array.isArray(data)) {
        setLicenseDevices(prev => ({ ...prev, [licId]: data }))
      }
    } catch {
      setDeviceMsg({ licId, text: 'Không thể tải danh sách thiết bị.', error: true })
    } finally {
      setLoadingDevices(null)
    }
  }

  function toggleDevices(licId: string) {
    if (expandedLicId === licId) {
      setExpandedLicId(null)
    } else {
      setExpandedLicId(licId)
      if (!licenseDevices[licId]) {
        loadDevices(licId)
      }
    }
  }

  async function deactivateDevice(licId: string, deviceId: string) {
    if (!session) return
    if (!window.confirm('Bạn có chắc chắn muốn gỡ thiết bị này? Ứng dụng trên máy này sẽ không thể tiếp tục hoạt động trừ khi được kích hoạt lại.')) return

    setDeactivatingId(deviceId)
    setDeviceMsg(null)
    try {
      const res = await fetch(`/api/v1/licenses/${licId}/devices/${deviceId}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + session.access_token },
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Không thể gỡ thiết bị.')

      setDeviceMsg({ licId, text: 'Đã gỡ thiết bị thành công.' })
      await loadDevices(licId)
      const licRes = await fetch('/api/v1/licenses/my-licenses', {
        headers: { Authorization: 'Bearer ' + session.access_token },
      })
      const licData = await licRes.json()
      if (Array.isArray(licData)) setLicenses(licData)
    } catch (err) {
      setDeviceMsg({ licId, text: (err as Error).message, error: true })
    } finally {
      setDeactivatingId(null)
    }
  }

  async function loadUpgradeOptions(licId: string) {
    if (!session) return
    setLoadingUpgrade(licId)
    setUpgradeMsg(null)
    try {
      const res = await fetch(`/api/v1/licenses/${licId}/upgrade-options`, {
        headers: { Authorization: 'Bearer ' + session.access_token },
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Không tải được gói nâng cấp.')
      setUpgradeOptions(prev => ({ ...prev, [licId]: data }))
    } catch (e) {
      setUpgradeMsg({ licId, text: (e as Error).message, error: true })
    } finally {
      setLoadingUpgrade(null)
    }
  }

  function toggleUpgrade(licId: string) {
    if (upgradingLicId === licId) {
      setUpgradingLicId(null)
    } else {
      setUpgradingLicId(licId)
      if (!upgradeOptions[licId]) {
        loadUpgradeOptions(licId)
      }
    }
  }

  async function handleExecuteUpgrade(licId: string, targetPlanId: string) {
    if (!session) return
    if (!window.confirm('Xác nhận thanh toán số dư ví để nâng cấp lên gói này?')) return
    setUpgradeBusy(true)
    setUpgradeMsg(null)
    try {
      const res = await fetch('/api/v1/orders/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({
          plan_id: targetPlanId,
          order_type: 'UPGRADE',
          target_license_id: licId,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (res.status === 402 && typeof data.detail === 'object') {
          const needed = data.detail.needed_amount_vnd
          throw new Error(`Ví không đủ số dư (cần thêm ${money.format(needed)}). Vui lòng nạp thêm tiền.`)
        }
        throw new Error(data.detail || 'Không thể nâng cấp gói.')
      }
      setUpgradeMsg({ licId, text: '✓ Nâng cấp bản quyền thành công!', error: false })
      // Refresh licenses
      fetch('/api/v1/licenses/my-licenses', { headers: { Authorization: 'Bearer ' + session.access_token } })
        .then(r => r.json())
        .then(d => Array.isArray(d) && setLicenses(d))
      loadUpgradeOptions(licId)
    } catch (e) {
      setUpgradeMsg({ licId, text: (e as Error).message, error: true })
    } finally {
      setUpgradeBusy(false)
    }
  }

  if (loading) {
    return (
      <section className="account-wrap">
        <div className="account-card" style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--color-fog)' }}>
          Đang kết nối tài khoản…
        </div>
      </section>
    )
  }

  if (session && admin && session.user.role === 'admin') {
    return <AdminPanel token={session.access_token} renew={async () => { const next = await refresh(); setSession(next); return next.access_token }} />
  }

  return (
    <section className="account-wrap" style={{ maxWidth: activeTab !== 'wallet' ? 880 : 680 }}>
      <a className="back-link" href="/">← Về trang chủ</a>
      <div className="account-card">
        <h1>{session ? 'Hồ sơ tài khoản & Quản lý bản quyền' : register ? 'Tạo tài khoản mới' : 'Đăng nhập'}</h1>
        <p className="auth-desc">
          {session ? 'Quản lý số dư ví, danh sách License Key và đơn hàng đã mua.' : 'Truy cập để quản lý bản quyền phần mềm và giao dịch.'}
        </p>

        {message && <div style={{ color: '#b91c1c', fontSize: 13, background: '#fef2f2', padding: 12, borderRadius: 6, marginBottom: 16 }}>{message}</div>}

        {session ? (
          <>
            <div className="profile-bar">
              <div>
                <strong>{session.user.full_name}</strong>
                <p>{session.user.email} · {session.user.role === 'admin' ? 'Quản trị viên hệ thống' : 'Khách hàng'}</p>
                {session.user.role === 'admin' && (
                  <p style={{ marginTop: 8 }}>
                    <a className="btn-secondary" style={{ fontSize: 12, padding: '4px 10px' }} href="/quan-tri">
                      Trang quản trị →
                    </a>
                  </p>
                )}
              </div>
              <button
                className="btn-secondary"
                style={{ color: '#dc2626' }}
                onClick={() => {
                  auth('logout').finally(() => {
                    setSession(null)
                    window.location.href = '/'
                  })
                }}
              >
                Đăng xuất
              </button>
            </div>

            {/* Dub Tab Switcher */}
            <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid var(--color-ash)', paddingBottom: 12, marginBottom: 20 }}>
              <button
                className={`category-pill ${activeTab === 'wallet' ? 'active' : ''}`}
                onClick={() => setActiveTab('wallet')}
              >
                Ví & Nạp tiền VietQR
              </button>
              <button
                className={`category-pill ${activeTab === 'licenses' ? 'active' : ''}`}
                onClick={() => setActiveTab('licenses')}
              >
                Bản quyền của tôi
              </button>
              <button
                className={`category-pill ${activeTab === 'orders' ? 'active' : ''}`}
                onClick={() => setActiveTab('orders')}
              >
                Lịch sử đơn hàng
              </button>
              <button
                className={`category-pill ${activeTab === 'affiliate' ? 'active' : ''}`}
                onClick={() => setActiveTab('affiliate')}
              >
                🤝 Tiếp thị liên kết (Affiliate)
              </button>
            </div>

            {activeTab === 'wallet' ? (
              <WalletView
                token={session.access_token}
                renew={async () => {
                  const next = await refresh()
                  setSession(next)
                  return next.access_token
                }}
              />
            ) : activeTab === 'licenses' ? (
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-midnight-ink)', margin: '0 0 16px 0' }}>
                  Danh sách Giấy phép Bản quyền (Ed25519)
                </h3>
                {licenses.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {licenses.map(lic => (
                      <div key={lic.id} style={{ border: '1px solid var(--color-ash)', borderRadius: 10, padding: 16, background: '#fafafa' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                          <div>
                            <strong style={{ fontSize: 15, color: 'var(--color-midnight-ink)' }}>{lic.product_name}</strong>
                            <span style={{ fontSize: 12, color: 'var(--color-fog)', marginLeft: 8 }}>({lic.plan_name})</span>
                          </div>
                          <span className={`feature-pill ${lic.status === 'active' ? 'mint' : 'tangerine'}`} style={{ padding: '2px 8px', fontSize: 11 }}>
                            {lic.status === 'active' ? 'Đang hoạt động' : lic.status === 'revoked' ? 'Đã thu hồi' : 'Hết hạn'}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#ffffff', border: '1px solid var(--color-ash)', padding: '8px 12px', borderRadius: 6, margin: '8px 0' }}>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13, fontWeight: 600, color: 'var(--color-electric-blue)', flex: 1 }}>
                            {lic.license_key}
                          </span>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ fontSize: 11, padding: '3px 8px' }}
                            onClick={() => copy(lic.license_key, lic.id)}
                          >
                            {copiedKey === lic.id ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--color-fog)', marginTop: 8 }}>
                          <span>Thiết bị: {lic.active_devices_count}/{lic.max_devices} máy</span>
                          <span>Hạn dùng: {lic.expires_at ? new Date(lic.expires_at).toLocaleDateString('vi-VN') : 'Vĩnh viễn'}</span>
                        </div>

                        <div style={{ marginTop: 12, borderTop: '1px solid var(--color-ash)', paddingTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ fontSize: 12, padding: '4px 10px', display: 'flex', alignItems: 'center', gap: 6 }}
                              onClick={() => toggleDevices(lic.id)}
                            >
                              <span>🖥️ Quản lý thiết bị ({lic.active_devices_count}/{lic.max_devices})</span>
                              <span style={{ fontSize: 10, color: 'var(--color-fog)' }}>
                                {expandedLicId === lic.id ? '▲' : '▼'}
                              </span>
                            </button>
                            {lic.expires_at && lic.status === 'active' && (
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ fontSize: 12, padding: '4px 10px', display: 'flex', alignItems: 'center', gap: 6, color: '#2563eb' }}
                                onClick={() => toggleUpgrade(lic.id)}
                              >
                                <span>⚡ Nâng cấp gói</span>
                                <span style={{ fontSize: 10 }}>
                                  {upgradingLicId === lic.id ? '▲' : '▼'}
                                </span>
                              </button>
                            )}
                          </div>
                          {lic.active_devices_count >= lic.max_devices && (
                            <span style={{ fontSize: 11, color: '#dc2626', fontWeight: 500 }}>Đã dùng hết số máy</span>
                          )}
                        </div>

                        {upgradingLicId === lic.id && (
                          <div style={{ marginTop: 12, padding: 12, background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: 8 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                              <strong style={{ fontSize: 13, color: 'var(--color-midnight-ink)' }}>
                                ⚡ Nâng cấp gói bản quyền (Tự động bù trừ giá gói cũ)
                              </strong>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ fontSize: 11, padding: '2px 8px' }}
                                onClick={() => loadUpgradeOptions(lic.id)}
                                disabled={loadingUpgrade === lic.id}
                              >
                                {loadingUpgrade === lic.id ? 'Đang tính…' : 'Tính lại'}
                              </button>
                            </div>

                            {upgradeMsg?.licId === lic.id && (
                              <div style={{ fontSize: 12, padding: '6px 10px', borderRadius: 4, marginBottom: 8, background: upgradeMsg.error ? '#fef2f2' : '#f0fdf4', color: upgradeMsg.error ? '#dc2626' : '#16a34a' }}>
                                {upgradeMsg.text}
                              </div>
                            )}

                            {loadingUpgrade === lic.id && !upgradeOptions[lic.id] ? (
                              <div style={{ fontSize: 12, color: 'var(--color-fog)', textAlign: 'center', padding: '12px 0' }}>
                                Đang tính toán giá trị hoàn bù từ số ngày còn lại…
                              </div>
                            ) : (upgradeOptions[lic.id] || []).length === 0 ? (
                              <div style={{ fontSize: 12, color: 'var(--color-fog)', textAlign: 'center', padding: '12px 0' }}>
                                Hiện không có gói nào cao hơn gói hiện tại để nâng cấp.
                              </div>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {(upgradeOptions[lic.id] || []).map(opt => (
                                  <div
                                    key={opt.target_plan_id}
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      padding: '10px 12px',
                                      borderRadius: 6,
                                      border: '1px solid var(--color-ash)',
                                      background: '#ffffff',
                                    }}
                                  >
                                    <div>
                                      <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--color-midnight-ink)' }}>
                                        {opt.target_plan_name} ({opt.target_plan_duration_days ? `${opt.target_plan_duration_days} ngày` : 'Vĩnh viễn'}, {opt.target_plan_max_devices} máy)
                                      </div>
                                      <div style={{ fontSize: 11, color: 'var(--color-fog)', marginTop: 2 }}>
                                        Giá niêm yết: {money.format(opt.target_plan_price_vnd)} · Đã bù trừ {opt.days_remaining} ngày cũ: <span style={{ color: '#16a34a' }}>-{money.format(opt.credit_vnd)}</span>
                                      </div>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                      <div style={{ textAlign: 'right' }}>
                                        <div style={{ fontSize: 11, color: 'var(--color-fog)' }}>Cần thanh toán:</div>
                                        <div style={{ fontSize: 14, fontWeight: 700, color: '#2563eb' }}>
                                          {money.format(opt.amount_to_pay_vnd)}
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        className="btn-primary"
                                        style={{ fontSize: 12, padding: '6px 12px' }}
                                        disabled={upgradeBusy}
                                        onClick={() => handleExecuteUpgrade(lic.id, opt.target_plan_id)}
                                      >
                                        {upgradeBusy ? '...' : 'Nâng cấp →'}
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {expandedLicId === lic.id && (
                          <div style={{ marginTop: 12, padding: 12, background: '#ffffff', border: '1px solid var(--color-ash)', borderRadius: 8 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                              <h4 style={{ margin: 0, fontSize: 13, fontWeight: 600, color: 'var(--color-midnight-ink)' }}>
                                Thiết bị đang liên kết ({lic.active_devices_count}/{lic.max_devices})
                              </h4>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ fontSize: 11, padding: '2px 8px' }}
                                onClick={() => loadDevices(lic.id)}
                                disabled={loadingDevices === lic.id}
                              >
                                {loadingDevices === lic.id ? 'Đang làm mới…' : 'Làm mới'}
                              </button>
                            </div>

                            {deviceMsg?.licId === lic.id && (
                              <div style={{ fontSize: 12, padding: '6px 10px', borderRadius: 4, marginBottom: 8, background: deviceMsg.error ? '#fef2f2' : '#f0fdf4', color: deviceMsg.error ? '#dc2626' : '#16a34a' }}>
                                {deviceMsg.text}
                              </div>
                            )}

                            {loadingDevices === lic.id && !licenseDevices[lic.id] ? (
                              <div style={{ fontSize: 12, color: 'var(--color-fog)', textAlign: 'center', padding: '12px 0' }}>
                                Đang tải danh sách thiết bị…
                              </div>
                            ) : (licenseDevices[lic.id] || []).length === 0 ? (
                              <div style={{ fontSize: 12, color: 'var(--color-fog)', textAlign: 'center', padding: '12px 0' }}>
                                Chưa có thiết bị nào kích hoạt bằng mã bản quyền này. Mở ứng dụng Desktop và nhập License Key để kích hoạt máy.
                              </div>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {(licenseDevices[lic.id] || []).map(dev => (
                                  <div
                                    key={dev.id}
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      padding: '8px 12px',
                                      borderRadius: 6,
                                      border: '1px solid var(--color-ash)',
                                      background: dev.is_active ? '#fafafa' : '#f5f5f5',
                                    }}
                                  >
                                    <div>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                        <strong style={{ fontSize: 13, color: dev.is_active ? 'var(--color-midnight-ink)' : 'var(--color-fog)' }}>
                                          {dev.device_name || 'Thiết bị không tên'}
                                        </strong>
                                        <span className={`feature-pill ${dev.is_active ? 'mint' : 'tangerine'}`} style={{ fontSize: 10, padding: '1px 6px' }}>
                                          {dev.is_active ? 'Online / Hoạt động' : 'Đã gỡ'}
                                        </span>
                                      </div>
                                      <div style={{ fontSize: 11, color: 'var(--color-fog)', marginTop: 2, fontFamily: 'var(--font-mono)' }}>
                                        HWID: {dev.hwid.slice(0, 16)}...
                                      </div>
                                      <div style={{ fontSize: 11, color: 'var(--color-fog)', marginTop: 2 }}>
                                        Kích hoạt: {dev.activated_at ? new Date(dev.activated_at).toLocaleDateString('vi-VN') : '—'} · Lần cuối: {dev.last_seen_at ? new Date(dev.last_seen_at).toLocaleString('vi-VN') : '—'}
                                      </div>
                                    </div>

                                    {dev.is_active && (
                                      <button
                                        type="button"
                                        className="btn-secondary"
                                        style={{ color: '#dc2626', fontSize: 11, padding: '4px 10px', borderColor: '#fca5a5' }}
                                        disabled={deactivatingId === dev.id}
                                        onClick={() => deactivateDevice(lic.id, dev.id)}
                                      >
                                        {deactivatingId === dev.id ? 'Đang gỡ…' : 'Gỡ máy này'}
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: 32, color: 'var(--color-fog)', border: '1px dashed var(--color-ash)', borderRadius: 8 }}>
                    Bạn chưa có License Key nào. Hãy khám phá và mua gói phần mềm ngay!
                  </div>
                )}
              </div>
            ) : activeTab === 'orders' ? (
              <div>
                <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-midnight-ink)', margin: '0 0 16px 0' }}>
                  Lịch sử giao dịch mua hàng
                </h3>
                {orders.length > 0 ? (
                  <div className="tx-table-wrap">
                    <table className="tx-table">
                      <thead>
                        <tr>
                          <th>Mã đơn</th>
                          <th>Phần mềm</th>
                          <th>Gói</th>
                          <th>Số tiền</th>
                          <th>Trạng thái</th>
                          <th>Ngày mua</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orders.map(o => (
                          <tr key={o.id}>
                            <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{o.order_code}</td>
                            <td>{o.product_name}</td>
                            <td style={{ color: 'var(--color-fog)' }}>{o.plan_name}</td>
                            <td style={{ fontWeight: 600 }}>{money.format(o.amount_vnd)}</td>
                            <td>
                              <span className={`feature-pill ${o.status === 'COMPLETED' ? 'mint' : 'tangerine'}`} style={{ padding: '2px 6px', fontSize: 11 }}>
                                {o.status === 'COMPLETED' ? 'Hoàn tất' : 'Đã hoàn tiền'}
                              </span>
                            </td>
                            <td style={{ color: 'var(--color-fog)' }}>{new Date(o.created_at).toLocaleDateString('vi-VN')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: 32, color: 'var(--color-fog)', border: '1px dashed var(--color-ash)', borderRadius: 8 }}>
                    Chưa có đơn hàng nào được ghi nhận.
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <div>
                    <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-midnight-ink)', margin: 0 }}>
                      Chương trình Cộng tác viên (Affiliate)
                    </h3>
                    <p style={{ fontSize: 13, color: 'var(--color-steel)', margin: '4px 0 0' }}>
                      Chia sẻ link giới thiệu để nhận hoa hồng tự động vào ví khi khách mua bản quyền.
                    </p>
                  </div>
                </div>

                {affiliateData ? (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginBottom: 24 }}>
                      <div style={{ background: '#f8fafc', border: '1px solid var(--color-ash)', borderRadius: 10, padding: 16 }}>
                        <div style={{ fontSize: 12, color: 'var(--color-fog)', textTransform: 'uppercase', fontWeight: 600, marginBottom: 8 }}>
                          Mã giới thiệu của bạn
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 18, fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--color-midnight-ink)', letterSpacing: '0.05em' }}>
                            {affiliateData.referral_code}
                          </span>
                          <button
                            type="button"
                            className="btn-secondary"
                            style={{ fontSize: 11, padding: '3px 8px' }}
                            onClick={() => copy(affiliateData.referral_code, 'ref_code')}
                          >
                            {copiedKey === 'ref_code' ? '✓ Đã chép' : 'Sao chép'}
                          </button>
                        </div>
                      </div>

                      <div style={{ background: '#f8fafc', border: '1px solid var(--color-ash)', borderRadius: 10, padding: 16 }}>
                        <div style={{ fontSize: 12, color: 'var(--color-fog)', textTransform: 'uppercase', fontWeight: 600, marginBottom: 8 }}>
                          Link giới thiệu trực tiếp
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input
                            readOnly
                            value={`${window.location.origin}/?ref=${affiliateData.referral_code}`}
                            style={{ flex: 1, padding: '4px 8px', fontSize: 12, border: '1px solid var(--color-ash)', borderRadius: 6, background: '#ffffff', color: 'var(--color-slate)' }}
                          />
                          <button
                            type="button"
                            className="btn-primary"
                            style={{ fontSize: 11, padding: '4px 10px', whiteSpace: 'nowrap' }}
                            onClick={() => copy(`${window.location.origin}/?ref=${affiliateData.referral_code}`, 'ref_link')}
                          >
                            {copiedKey === 'ref_link' ? '✓ Đã chép' : 'Sao chép link'}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 24 }}>
                      <div style={{ border: '1px solid var(--color-ash)', borderRadius: 8, padding: 14, background: '#ffffff' }}>
                        <div style={{ fontSize: 12, color: 'var(--color-fog)' }}>Mức hoa hồng hiện tại</div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-midnight-ink)', marginTop: 4 }}>
                          {affiliateData.commission_rate_percent}%
                        </div>
                      </div>
                      <div style={{ border: '1px solid var(--color-ash)', borderRadius: 8, padding: 14, background: '#ffffff' }}>
                        <div style={{ fontSize: 12, color: 'var(--color-fog)' }}>Khách hàng đã giới thiệu</div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-midnight-ink)', marginTop: 4 }}>
                          {affiliateData.total_referred_users} <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--color-fog)' }}>người</span>
                        </div>
                      </div>
                      <div style={{ border: '1px solid var(--color-ash)', borderRadius: 8, padding: 14, background: '#ffffff' }}>
                        <div style={{ fontSize: 12, color: 'var(--color-fog)' }}>Tổng hoa hồng tích lũy</div>
                        <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-mint-text)', marginTop: 4 }}>
                          {money.format(affiliateData.total_commission_earned_vnd)}
                        </div>
                      </div>
                    </div>

                    <h4 style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-midnight-ink)', margin: '0 0 12px 0' }}>
                      Lịch sử nhận hoa hồng
                    </h4>
                    {affiliateData.recent_commissions.length > 0 ? (
                      <div className="tx-table-wrap">
                        <table className="tx-table">
                          <thead>
                            <tr>
                              <th>Thời gian</th>
                              <th>Khách hàng</th>
                              <th>Giá trị đơn</th>
                              <th>Tỷ lệ</th>
                              <th>Tiền hoa hồng</th>
                              <th>Trạng thái</th>
                            </tr>
                          </thead>
                          <tbody>
                            {affiliateData.recent_commissions.map((comm) => (
                              <tr key={comm.id}>
                                <td style={{ color: 'var(--color-fog)' }}>{new Date(comm.created_at).toLocaleString('vi-VN')}</td>
                                <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{comm.referred_user_email || 'Khách giới thiệu'}</td>
                                <td>{money.format(comm.order_amount_vnd)}</td>
                                <td>{comm.commission_rate_percent}%</td>
                                <td style={{ fontWeight: 600, color: 'var(--color-mint-text)' }}>+{money.format(comm.commission_amount_vnd)}</td>
                                <td>
                                  <span className="feature-pill mint" style={{ padding: '2px 6px', fontSize: 11 }}>
                                    Đã cộng vào ví
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div style={{ textAlign: 'center', padding: 24, color: 'var(--color-fog)', border: '1px dashed var(--color-ash)', borderRadius: 8 }}>
                        Chưa phát sinh hoa hồng nào. Hãy chia sẻ link giới thiệu của bạn ngay hôm nay!
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ textAlign: 'center', padding: 32, color: 'var(--color-fog)' }}>
                    Đang tải dữ liệu tiếp thị liên kết…
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid var(--color-ash)', paddingBottom: 12, marginBottom: 20 }}>
              <button
                className={`category-pill ${!register ? 'active' : ''}`}
                onClick={() => { setRegister(false); setMessage('') }}
              >
                Đăng nhập
              </button>
              <button
                className={`category-pill ${register ? 'active' : ''}`}
                onClick={() => { setRegister(true); setMessage('') }}
              >
                Đăng ký tài khoản
              </button>
            </div>

            <form onSubmit={submit}>
              {register && (
                <label>
                  Họ và tên
                  <input name="full_name" required placeholder="Nguyễn Văn A" />
                </label>
              )}
              <label>
                Địa chỉ Email
                <input name="email" type="email" required placeholder="name@example.com" />
              </label>
              <label>
                Mật khẩu
                <input name="password" type="password" required placeholder="••••••••" />
              </label>

              <div ref={challengeBox} style={{ margin: '8px 0' }} />

              <button className="btn-primary" style={{ width: '100%', justifyContent: 'center', padding: '10px 0', fontSize: 14 }} disabled={busy}>
                {busy ? 'Đang xác thực…' : register ? 'Tạo tài khoản' : 'Đăng nhập'}
              </button>
            </form>

            <div style={{ textAlign: 'center', margin: '20px 0', position: 'relative' }}>
              <span style={{ background: '#ffffff', padding: '0 12px', color: 'var(--color-fog)', fontSize: 12, position: 'relative', zIndex: 1 }}>
                hoặc tiếp tục với
              </span>
              <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 1, background: 'var(--color-ash)' }} />
            </div>

            <div ref={googleButton} style={{ display: 'flex', justifyContent: 'center' }} />
          </>
        )}
      </div>
    </section>
  )
}

export default function Account() {
  return <AccountView />
}

export function Admin() {
  return <AccountView admin />
}
