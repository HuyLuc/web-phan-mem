//! Chép cùng license.rs vào host Tauri 2; xem README để đăng ký lệnh và cấu hình native.
use tauri::{AppHandle, Manager, State};
use crate::license::{get_hardware_id, verify_offline_token, LicenseState};

pub struct LicenseConfig {
    pub public_key_hex: String,
    pub product_slug: String,
}

fn token_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    let directory = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    Ok(directory.join("license.token"))
}

#[tauri::command]
pub fn license_hardware_id(config: State<'_, LicenseConfig>) -> Result<String, String> { get_hardware_id(&config.product_slug) }

#[tauri::command]
pub fn license_verify(token: String, config: State<'_, LicenseConfig>) -> Result<LicenseState, String> {
    let hwid = get_hardware_id(&config.product_slug)?;
    let mut result = verify_offline_token(&token, &config.public_key_hex, &hwid);
    if result.payload.as_ref().map(|p| p.product_slug.as_str()) != Some(config.product_slug.as_str()) {
        result.is_valid = false;
        result.payload = None;
        result.error_message = Some("Chứng chỉ không thuộc sản phẩm này.".into());
    }
    Ok(result)
}

#[tauri::command]
pub fn license_read(app: AppHandle) -> Result<Option<String>, String> {
    match std::fs::read_to_string(token_path(&app)?) {
        Ok(value) => Ok(Some(value)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("Không đọc được chứng chỉ local.".into()),
    }
}

#[tauri::command]
pub fn license_save(app: AppHandle, config: State<'_, LicenseConfig>, token: Option<String>) -> Result<(), String> {
    let path = token_path(&app)?;
    match token {
        Some(value) => {
            let result = license_verify(value.clone(), config)?;
            if !result.is_valid { return Err(result.error_message.unwrap_or("Chứng chỉ không hợp lệ.".into())); }
            std::fs::write(path, value).map_err(|_| "Không lưu được chứng chỉ local.".to_string())
        },
        None => match std::fs::remove_file(path) {
            Ok(()) => Ok(()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(_) => Err("Không xóa được chứng chỉ local.".into()),
        },
    }
}
