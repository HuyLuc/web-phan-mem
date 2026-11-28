import React, { useState, useEffect } from 'react'

export type LicenseInfo = {
  license_key: string
  product_slug: string
  plan_code: string
  hwid: string
  device_name: string
  issued_at: string
  expires_at: string | null
  offline_grace_until: string
}

type Props = {
  isOpen: boolean
  onClose: () => void
  serverUrl?: string
  productSlug: string
  onLicenseActive?: (info: LicenseInfo) => void
}

export default function LicenseModal({
  isOpen,
  onClose,
  serverUrl = 'https://api.software.vn',
  productSlug,
  onLicenseActive,
}: Props) {
  const [licenseKey, setLicenseKey] = useState('')
  const [currentLicense, setCurrentLicense] = useState<LicenseInfo | null>(null)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)

  useEffect(() => {
    // Đọc license token từ LocalStorage / AppData
    const savedToken = localStorage.getItem('app_license_token')
    const savedPayload = localStorage.getItem('app_license_payload')
    if (savedPayload) {
      try {
        const parsed = JSON.parse(savedPayload)
        setCurrentLicense(parsed)
      } catch {}
    }
  }, [])

  if (!isOpen) return null

  // 1. Kích hoạt thiết bị online
  async function handleActivate() {
    if (!licenseKey.trim()) return
    setLoading(true)
    setMessage(null)
    try {
      const hwid = 'win-' + Math.random().toString(36).substring(2, 10) // Lấy từ invoke('get_hardware_id')
      const res = await fetch(`${serverUrl}/api/v1/licenses/activate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          license_key: licenseKey.trim(),
          product_slug: productSlug,
          hwid,
          device_name: 'Desktop App (' + navigator.userAgent.slice(0, 20) + ')',
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Kích hoạt không thành công.')

      localStorage.setItem('app_license_token', data.license_token)
      localStorage.setItem('app_license_payload', JSON.stringify(data.payload))
      setCurrentLicense(data.payload)
      setMessage({ text: 'Kích hoạt bản quyền thành công! Máy đã sẵn sàng hoạt động.' })
      if (onLicenseActive) onLicenseActive(data.payload)
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true })
    } finally {
      setLoading(false)
    }
  }

  // 2. Gỡ kích hoạt máy này (yêu cầu online)
  async function handleDeactivate() {
    if (!currentLicense) return
    if (!window.confirm('Bạn có chắc chắn muốn gỡ bản quyền khỏi máy này để chuyển sang máy khác?')) return
    setLoading(true)
    setMessage(null)
    try {
      const token = localStorage.getItem('app_license_token') || ''
      const res = await fetch(`${serverUrl}/api/v1/licenses/deactivate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          hwid: currentLicense.hwid,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Không thể gỡ bản quyền.')

      localStorage.removeItem('app_license_token')
      localStorage.removeItem('app_license_payload')
      setCurrentLicense(null)
      setLicenseKey('')
      setMessage({ text: 'Đã gỡ bản quyền khỏi thiết bị này thành công.' })
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999,
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    }}>
      <div style={{
        background: '#ffffff', borderRadius: 12, padding: 24, width: '100%', maxWidth: 480,
        boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)', border: '1px solid #e5e5e5'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: '#0a0a0a' }}>
            Quản lý Bản quyền Phần mềm (Ed25519)
          </h3>
          <button onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 18, color: '#737373' }}>
            ✕
          </button>
        </div>

        {message && (
          <div style={{
            fontSize: 12, padding: '8px 12px', borderRadius: 6, marginBottom: 16,
            background: message.error ? '#fef2f2' : '#f0fdf4',
            color: message.error ? '#dc2626' : '#16a34a',
            border: `1px solid ${message.error ? '#fecaca' : '#bbf7d0'}`
          }}>
            {message.text}
          </div>
        )}

        {currentLicense ? (
          <div>
            <div style={{ background: '#fafafa', border: '1px solid #e5e5e5', borderRadius: 8, padding: 14, marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 12, color: '#737373' }}>Gói bản quyền:</span>
                <strong style={{ fontSize: 13, color: '#0a0a0a' }}>{currentLicense.plan_code}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 12, color: '#737373' }}>Mã License Key:</span>
                <code style={{ fontSize: 12, color: '#2563eb', fontWeight: 600 }}>{currentLicense.license_key}</code>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 12, color: '#737373' }}>Hạn dùng bản quyền:</span>
                <span style={{ fontSize: 12, color: '#0a0a0a' }}>
                  {currentLicense.expires_at ? new Date(currentLicense.expires_at).toLocaleDateString('vi-VN') : 'Vĩnh viễn'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 12, color: '#737373' }}>Hạn Offline Grace:</span>
                <span style={{ fontSize: 12, color: '#16a34a', fontWeight: 500 }}>
                  {new Date(currentLicense.offline_grace_until).toLocaleString('vi-VN')}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={handleDeactivate}
                disabled={loading}
                style={{
                  flex: 1, padding: '8px 0', borderRadius: 6, fontSize: 13, fontWeight: 500,
                  background: '#ffffff', border: '1px solid #fca5a5', color: '#dc2626', cursor: 'pointer'
                }}
              >
                {loading ? 'Đang xử lý…' : 'Gỡ kích hoạt máy này'}
              </button>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '8px 16px', borderRadius: 6, fontSize: 13, fontWeight: 500,
                  background: '#0a0a0a', color: '#ffffff', border: 'none', cursor: 'pointer'
                }}
              >
                Đóng
              </button>
            </div>
          </div>
        ) : (
          <div>
            <p style={{ fontSize: 13, color: '#525252', margin: '0 0 12px' }}>
              Vui lòng nhập License Key nhận được sau khi thanh toán trên trang web để kích hoạt ứng dụng trên thiết bị này:
            </p>
            <input
              type="text"
              placeholder="VD: 5A72-88B1-C9D4-EF02"
              value={licenseKey}
              onChange={e => setLicenseKey(e.target.value)}
              style={{
                width: '100%', boxSizing: 'border-box', padding: '10px 12px',
                border: '1px solid #e5e5e5', borderRadius: 6, fontSize: 14,
                fontFamily: 'monospace', textTransform: 'uppercase', marginBottom: 16
              }}
            />
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                onClick={handleActivate}
                disabled={loading || !licenseKey.trim()}
                style={{
                  flex: 1, padding: '9px 0', borderRadius: 6, fontSize: 13, fontWeight: 600,
                  background: '#2563eb', color: '#ffffff', border: 'none', cursor: 'pointer'
                }}
              >
                {loading ? 'Đang kích hoạt…' : 'Kích hoạt ngay'}
              </button>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '9px 16px', borderRadius: 6, fontSize: 13,
                  background: '#ffffff', border: '1px solid #e5e5e5', color: '#0a0a0a', cursor: 'pointer'
                }}
              >
                Để sau
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
