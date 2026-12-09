use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use ed25519_dalek::{Signature, VerifyingKey};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LicensePayload {
    pub license_key: String,
    pub product_slug: String,
    pub plan_code: String,
    pub hwid: String,
    pub device_name: String,
    pub issued_at: i64,
    pub expires_at: Option<i64>,
    pub offline_grace_until: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LicenseState {
    pub is_valid: bool,
    pub is_offline: bool,
    pub payload: Option<LicensePayload>,
    pub error_message: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    fn certificate(expires: i64, grace: i64) -> (String, String) {
        let key = SigningKey::from_bytes(&[42u8; 32]);
        let payload = serde_json::json!({
            "license_key": "FIXTURE-TEST-ONLY", "product_slug": "fixture", "plan_code": "monthly",
            "hwid": "fixture-hardware", "device_name": "Fixture",
            "issued_at": chrono::Utc::now().timestamp() - 60,
            "expires_at": expires, "offline_grace_until": grace
        });
        let bytes = serde_json::to_vec(&payload).unwrap();
        let signature = key.sign(&bytes);
        (format!("{}.{}", URL_SAFE_NO_PAD.encode(bytes), URL_SAFE_NO_PAD.encode(signature.to_bytes())), hex::encode(key.verifying_key().to_bytes()))
    }

    #[test]
    fn valid_backend_format_and_wrong_hardware() {
        let now = chrono::Utc::now().timestamp();
        let (token, key) = certificate(now + 3600, now + 1800);
        assert!(verify_offline_token(&token, &key, "fixture-hardware").is_valid);
        assert!(!verify_offline_token(&token, &key, "different-hardware").is_valid);
    }
    #[test]
    fn expired_license_or_offline_grace_is_denied() {
        let now = chrono::Utc::now().timestamp();
        for (expires, grace) in [(now - 1, now + 1800), (now + 3600, now - 1)] {
            let (token, key) = certificate(expires, grace);
            assert!(!verify_offline_token(&token, &key, "fixture-hardware").is_valid);
        }
    }
    #[test]
    fn modified_payload_and_invalid_input_are_denied() {
        let now = chrono::Utc::now().timestamp();
        let (token, key) = certificate(now + 3600, now + 1800);
        let forged = format!("{}.{}", URL_SAFE_NO_PAD.encode(b"{}"), token.split('.').nth(1).unwrap());
        for value in [forged.as_str(), "not-a-token", "*.bad-signature"] {
            assert!(!verify_offline_token(value, &key, "fixture-hardware").is_valid);
        }
    }
}

/// Lấy mã định danh phần cứng (Hardware ID) duy nhất của thiết bị
pub fn get_hardware_id(product_slug: &str) -> Result<String, String> {
    if product_slug.trim().is_empty() { return Err("Host chưa cấu hình sản phẩm.".into()); }
    let raw = hardware_uuid()?;
    // Domain separation theo sản phẩm; không gửi UUID phần cứng thô lên server.
    let mut digest = Sha256::new();
    digest.update(b"storefront-license-hwid-v1\0");
    digest.update(product_slug.as_bytes());
    digest.update(b"\0");
    digest.update(raw.as_bytes());
    Ok(hex::encode(digest.finalize()))
}

fn hardware_uuid() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use std::process::Command;
        let output = Command::new("powershell.exe").args([
            "-NoProfile", "-NonInteractive", "-Command",
            "(Get-CimInstance Win32_ComputerSystemProduct).UUID"
        ]).output().map_err(|_| "Không đọc được UUID phần cứng")?;
        let uuid = String::from_utf8_lossy(&output.stdout).trim().to_lowercase();
        if output.status.success() && uuid.len() == 36 && uuid.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
            && uuid.chars().any(|c| c.is_ascii_hexdigit() && c != '0' && c != 'f') {
            return Ok(format!("win-{}", uuid));
        }
    }
    #[cfg(target_os = "macos")]
    {
        use std::process::Command;
        if let Ok(output) = Command::new("ioreg").args(["-rd1", "-c", "IOPlatformExpertDevice"]).output() {
            let text = String::from_utf8_lossy(&output.stdout);
            for line in text.lines().filter(|line| line.contains("IOPlatformUUID")) {
                if let Some(value) = line.split('=').nth(1) {
                    let uuid = value.replace(['"', ' '], "").to_lowercase();
                    if output.status.success() && uuid.len() == 36 { return Ok(format!("mac-{}", uuid)); }
                }
            }
        }
    }
    // Không dùng tên máy hoặc số ngẫu nhiên làm danh tính thiết bị.
    Err("Không có HWID ổn định. Host cần cung cấp mã phần cứng phù hợp nền tảng.".into())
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
    let payload_bytes = match URL_SAFE_NO_PAD.decode(payload_b64) {
        Ok(b) => b,
        Err(_) => return LicenseState {
            is_valid: false,
            is_offline: true,
            payload: None,
            error_message: Some("Không thể giải mã base64 payload".into()),
        },
    };

    let sig_bytes = match URL_SAFE_NO_PAD.decode(sig_b64) {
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
    if let Err(_) = verifying_key.verify_strict(&payload_bytes, &signature) {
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

    // Backend dùng Unix seconds. Từ chối thời gian bất hợp lệ và hết hạn.
    let now = chrono::Utc::now().timestamp();
    if payload.issued_at > now || payload.offline_grace_until <= payload.issued_at
        || now >= payload.offline_grace_until
        || payload.expires_at.map_or(false, |expires| now >= expires) {
        return LicenseState {
            is_valid: false, is_offline: true, payload: Some(payload),
            error_message: Some("Cần kết nối Internet để xác thực định kỳ bản quyền hoặc gia hạn giấy phép.".into()),
        };
    }

    LicenseState {
        is_valid: true,
        is_offline: true,
        payload: Some(payload),
        error_message: None,
    }
}
