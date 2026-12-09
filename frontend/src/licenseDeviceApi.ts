export type DeviceItem = {
  id: string
  device_name: string
  hwid_masked: string
  app_version: string
  is_active: boolean
  activated_at: string
  last_seen_at: string
  revoked_at: string | null
}

function validDevice(value: unknown): value is DeviceItem {
  if (!value || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  return ['id', 'device_name', 'hwid_masked', 'app_version'].every(key => typeof row[key] === 'string')
    && typeof row.id === 'string' && row.id.trim().length > 0
    && typeof row.hwid_masked === 'string' && row.hwid_masked.trim().length > 0
    && typeof row.is_active === 'boolean'
    && ['activated_at', 'last_seen_at'].every(key => typeof row[key] === 'string' && Number.isFinite(Date.parse(row[key] as string)))
    && (row.revoked_at === null || (typeof row.revoked_at === 'string' && Number.isFinite(Date.parse(row.revoked_at))))
}

export async function loadLicenseDevices(licenseId: string, accessToken: string, request: typeof fetch = fetch): Promise<DeviceItem[]> {
  let response: Response
  try {
    response = await request(`/api/v1/licenses/${encodeURIComponent(licenseId)}/devices`, {
      headers: { Authorization: 'Bearer ' + accessToken },
    })
  } catch { throw Error('Không thể kết nối để tải danh sách thiết bị. Vui lòng thử lại.') }
  if (!response.ok) {
    if (response.status === 401) throw Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại rồi thử tải thiết bị.')
    if (response.status === 403) throw Error('Bạn không có quyền xem thiết bị của giấy phép này.')
    throw Error(`Không thể tải danh sách thiết bị (HTTP ${response.status}). Vui lòng thử lại.`)
  }
  let data: unknown
  try { data = await response.json() }
  catch { throw Error('Phản hồi danh sách thiết bị không phải JSON hợp lệ. Vui lòng thử lại.') }
  if (!Array.isArray(data) || !data.every(validDevice)) {
    throw Error('Dữ liệu danh sách thiết bị không đúng định dạng. Vui lòng thử lại.')
  }
  // Chỉ giữ hợp đồng công khai; không truyền HWID thô hoặc trường ngoài hợp đồng tới UI.
  return data.map(({ id, device_name, hwid_masked, app_version, is_active, activated_at, last_seen_at, revoked_at }) => ({
    id, device_name, hwid_masked, app_version, is_active, activated_at, last_seen_at, revoked_at,
  }))
}
