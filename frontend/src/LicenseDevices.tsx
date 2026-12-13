import type { DeviceItem } from './licenseDeviceApi'

export default function LicenseDevices({ devices, loading, error, notice, removingId, activeCount, maxDevices, onRetry, onDeactivate }: {
  devices?: DeviceItem[]; loading: boolean; error?: string; notice?: { text: string; error?: boolean }
  removingId: string | null; activeCount: number; maxDevices: number
  onRetry: () => void; onDeactivate: (deviceId: string) => void
}) {
  return <section aria-label="Thiết bị của giấy phép" aria-busy={loading} style={{ marginTop: 12, padding: 12, background: 'var(--color-canvas-white)', border: '1px solid var(--color-ash)', borderRadius: 8 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', marginBottom: 10 }}>
      <h4 style={{ margin: 0, fontSize: 13 }}>Thiết bị đang liên kết ({activeCount}/{maxDevices})</h4>
      <button type="button" className="btn-secondary" disabled={loading || removingId !== null} onClick={onRetry}>
        {loading ? 'Đang tải…' : error || !devices ? 'Thử lại' : 'Làm mới'}
      </button>
    </div>
    {error ? <p role="alert">{error}</p> : loading ? <p role="status">Đang tải danh sách thiết bị…</p> : <>
      {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
      {!devices ? <p role="status">Chưa tải được danh sách thiết bị. Bấm Thử lại để tải.</p> : devices.length === 0 ?
        <p>Chưa có thiết bị nào kích hoạt bằng mã bản quyền này. Mở ứng dụng Desktop và nhập License Key để kích hoạt máy.</p> :
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>{devices.map(device => <div key={device.id} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 6, border: '1px solid var(--color-ash)', background: device.is_active ? 'var(--color-subtle-bg)' : 'var(--color-paper-mist)' }}>
          <div>
            <strong>{device.device_name || 'Thiết bị không tên'}</strong>{' '}
            <span className={`feature-pill ${device.is_active ? 'mint' : 'tangerine'}`}>{device.is_active ? 'Đang kích hoạt' : 'Đã gỡ'}</span>
            <div style={{ fontSize: 11, color: 'var(--color-fog)', fontFamily: 'var(--font-mono)', overflowWrap: 'anywhere' }}>HWID: {device.hwid_masked}</div>
            <div style={{ fontSize: 11, color: 'var(--color-fog)' }}>Kích hoạt: {new Date(device.activated_at).toLocaleDateString('vi-VN')} · Lần cuối: {new Date(device.last_seen_at).toLocaleString('vi-VN')}</div>
          </div>
          {device.is_active && <button type="button" className="btn-secondary" disabled={removingId !== null} onClick={() => onDeactivate(device.id)} style={{ color: '#dc2626', borderColor: '#fca5a5' }}>{removingId === device.id ? 'Đang gỡ…' : 'Gỡ máy này'}</button>}
        </div>)}</div>}
    </>}
  </section>
}
