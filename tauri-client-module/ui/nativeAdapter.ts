import type { LicenseHost } from './LicenseModal'

type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>
/** Truyền invoke từ @tauri-apps/api/core của ứng dụng chủ. Giữ adapter ổn định ngoài render. */
export function createLicenseHost(invoke: Invoke): LicenseHost {
  return {
    getHardwareId: () => invoke('license_hardware_id'),
    verifyToken: token => invoke('license_verify', { token }),
    readToken: () => invoke('license_read'),
    saveToken: token => invoke('license_save', { token }),
  }
}
