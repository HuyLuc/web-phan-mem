use std::time::{SystemTime, UNIX_EPOCH};
use ed25519_dalek::{Signature, VerifyingKey, Verifier};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LicensePayload {
    pub license_key: String,
    pub product_slug: String,
    pub plan_code: String,
    pub hwid: String,
    pub device_name: String,
    pub issued_at: String,
    pub expires_at: Option<String>,
    pub offline_grace_until: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LicenseState {
    pub is_valid: bool,
    pub is_offline: bool,
    pub payload: Option<LicensePayload>,
    pub error_message: Option<String>,
}

/// Lấy mã định danh phần cứng (Hardware ID) duy nhất của thiết bị
pub fn get_hardware_id() -> String {
    #[cfg(target_os = "windows")]
    {
        // Trên Windows: Dùng UUID máy hoặc machine GUID từ registry/powershell
        use std::process::Command;
        if let Ok(output) = Command::new("wmic").args(["csproduct", "get", "UUID"]).output() {
            let s = String::from_utf8_lossy(&output.stdout);
            let lines: Vec<&str> = s.lines().map(|l| l.trim()).filter(|l| !l.is_empty() && *l != "UUID").collect();
            if let Some(uuid) = lines.first() {
                return format!("win-{}", uuid.to_lowercase());
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        use std::process::Command;
        if let Ok(output) = Command::new("ioreg").args(["-rd1", "-c", "IOPlatformExpertDevice"]).output() {
            let s = String::from_utf8_lossy(&output.stdout);
            for line in s.lines() {
                if line.contains("IOPlatformUUID") {
                    if let Some(val) = line.split('=').nth(1) {
                        let clean = val.replace(['"', ' '], "").to_lowercase();
                        return format!("mac-{}", clean);
                    }
                }
            }
        }
    }

    // Fallback: SHA256 hostname + username
    let hostname = hostname::get().map(|h| h.to_string_lossy().to_string()).unwrap_or_else(|_| "unknown_host".into());
    format!("device-{}", &hostname)
}

/// Xác minh chữ ký số Ed25519 của License Token hoàn toàn Offline
pub fn verify_offline_token(token: &str, public_key_hex: &str, expected_hwid: &str) -> LicenseState {
    let parts: Vec<&str> = token.split('.').collect();
    if parts.len() != 2 {
        return LicenseState {
            is_valid: false,
            is_offline: true,
            payload: None,
            error_message: Some("Cấu trúc token không đúng định dạng <payload>.<signature>".into()),
        };
    }

    let payload_b64 = parts[0];
    let sig_b64 = parts[1];

    // 1. Giải mã Base64
    let payload_bytes = match base64::decode(payload_b64) {
        Ok(b) => b,
        Err(_) => return LicenseState {
            is_valid: false,
            is_offline: true,
            payload: None,
            error_message: Some("Không thể giải mã base64 payload".into()),
        },
    };

    let sig_bytes = match base64::decode(sig_b64) {
        Ok(b) => b,
        Err(_) => return LicenseState {
            is_valid: false,
            is_offline: true,
            payload: None,
            error_message: Some("Không thể giải mã base64 signature".into()),
        },
    };

    // 2. Parse Public Key Ed25519 (32 bytes)
    let pubkey_bytes = match hex::decode(public_key_hex) {
        Ok(b) => b,
        Err(_) => return LicenseState {
            is_valid: false,
            is_offline: true,
            payload: None,
            error_message: Some("Khóa công khai Ed25519 không đúng định dạng hex".into()),
        },
    };

    if pubkey_bytes.len() != 32 {
        return LicenseState {
            is_valid: false,
            is_offline: true,
            payload: None,
            error_message: Some("Độ dài Public Key phải đúng 32 bytes".into()),
        };
    }

    let mut key_arr = [0u8; 32];
    key_arr.copy_from_slice(&pubkey_bytes);
    let verifying_key = match VerifyingKey::from_bytes(&key_arr) {
        Ok(k) => k,
        Err(_) => return LicenseState {
            is_valid: false,
            is_offline: true,
            payload: None,
            error_message: Some("Khóa Ed25519 không hợp lệ".into()),
        },
    };

    let signature = match Signature::from_slice(&sig_bytes) {
        Ok(s) => s,
        Err(_) => return LicenseState {
            is_valid: false,
            is_offline: true,
            payload: None,
            error_message: Some("Chữ ký số không đúng độ dài 64 bytes".into()),
        },
    };

    // 3. Kiểm tra chữ ký số Ed25519
    if let Err(_) = verifying_key.verify(&payload_bytes, &signature) {
        return LicenseState {
            is_valid: false,
            is_offline: true,
            payload: None,
            error_message: Some("Chữ ký số Ed25519 không hợp lệ! Token có thể đã bị chỉnh sửa.".into()),
        };
    }

    // 4. Parse JSON payload
    let payload: LicensePayload = match serde_json::from_slice(&payload_bytes) {
        Ok(p) => p,
        Err(_) => return LicenseState {
            is_valid: false,
            is_offline: true,
            payload: None,
            error_message: Some("Dữ liệu payload JSON bị hỏng".into()),
        },
    };

    // 5. Kiểm tra HWID khớp với máy
    if payload.hwid != expected_hwid {
        return LicenseState {
            is_valid: false,
            is_offline: true,
            payload: Some(payload),
            error_message: Some("License này được cấp cho máy khác, không khớp HWID của thiết bị này.".into()),
        };
    }

    // 6. Kiểm tra thời hạn Offline Grace Period
    if let Ok(grace_dt) = chrono::DateTime::parse_from_rfc3339(&payload.offline_grace_until) {
        let now = chrono::Utc::now();
        if now > grace_dt.with_timezone(&chrono::Utc) {
            return LicenseState {
                is_valid: false,
                is_offline: true,
                payload: Some(payload),
                error_message: Some("Đã hết hạn sử dụng Offline (Grace Period). Vui lòng kết nối Internet để ứng dụng tự động làm mới chữ ký số.".into()),
            };
        }
    }

    LicenseState {
        is_valid: true,
        is_offline: true,
        payload: Some(payload),
        error_message: None,
    }
}
