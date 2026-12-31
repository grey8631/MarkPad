use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IntegrationStatus {
    pub context_menu: bool,
    pub assoc_md: bool,
    pub assoc_txt: bool,
}

#[cfg(target_os = "windows")]
mod win {
    use super::IntegrationStatus;
    use winreg::enums::*;
    use winreg::RegKey;

    const CONTEXT_MENU_PATH: &str = r"Software\Classes\*\shell\OpenWithMarkPad";
    const PROG_ID_PATH: &str = r"Software\Classes\MarkPad.Document";
    const PROG_ID: &str = "MarkPad.Document";

    fn current_exe_str() -> Result<String, String> {
        std::env::current_exe()
            .map(|p| p.to_string_lossy().into_owned())
            .map_err(|e| format!("无法获取当前程序路径: {e}"))
    }

    pub fn get_status() -> Result<IntegrationStatus, String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let context_menu = hkcu.open_subkey(CONTEXT_MENU_PATH).is_ok();
        let assoc_md = hkcu
            .open_subkey(r"Software\Classes\.md")
            .and_then(|k| k.get_value::<String, _>(""))
            .map(|v| v == PROG_ID)
            .unwrap_or(false);
        let assoc_txt = hkcu
            .open_subkey(r"Software\Classes\.txt")
            .and_then(|k| k.get_value::<String, _>(""))
            .map(|v| v == PROG_ID)
            .unwrap_or(false);
        Ok(IntegrationStatus {
            context_menu,
            assoc_md,
            assoc_txt,
        })
    }

    pub fn set_context_menu(enable: bool) -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if enable {
            let exe = current_exe_str()?;
            let (key, _) = hkcu
                .create_subkey(CONTEXT_MENU_PATH)
                .map_err(|e| format!("写入右键菜单注册表失败: {e}"))?;
            key.set_value("", &"用 MarkPad 打开")
                .map_err(|e| format!("设置菜单标题失败: {e}"))?;
            key.set_value("Icon", &exe)
                .map_err(|e| format!("设置菜单图标失败: {e}"))?;
            let (cmd_key, _) = key
                .create_subkey("command")
                .map_err(|e| format!("创建菜单命令项失败: {e}"))?;
            cmd_key
                .set_value("", &format!("\"{exe}\" \"%1\""))
                .map_err(|e| format!("设置菜单命令失败: {e}"))?;
        } else if hkcu.open_subkey(CONTEXT_MENU_PATH).is_ok() {
            hkcu.delete_subkey_all(CONTEXT_MENU_PATH)
                .map_err(|e| format!("移除右键菜单失败: {e}"))?;
        }
        Ok(())
    }

    fn ensure_prog_id(hkcu: &RegKey) -> Result<(), String> {
        let exe = current_exe_str()?;
        let (key, _) = hkcu
            .create_subkey(PROG_ID_PATH)
            .map_err(|e| format!("创建文件类型项失败: {e}"))?;
        key.set_value("", &"MarkPad 文档")
            .map_err(|e| format!("设置文件类型描述失败: {e}"))?;
        let (icon_key, _) = key
            .create_subkey("DefaultIcon")
            .map_err(|e| format!("创建默认图标项失败: {e}"))?;
        icon_key
            .set_value("", &format!("\"{exe}\",0"))
            .map_err(|e| format!("设置默认图标失败: {e}"))?;
        let (cmd_key, _) = key
            .create_subkey(r"shell\open\command")
            .map_err(|e| format!("创建打开命令项失败: {e}"))?;
        cmd_key
            .set_value("", &format!("\"{exe}\" \"%1\""))
            .map_err(|e| format!("设置打开命令失败: {e}"))?;
        Ok(())
    }

    pub fn set_assoc(ext: &str, enable: bool) -> Result<(), String> {
        let norm = match ext.trim().to_lowercase().as_str() {
            ".md" | "md" => ".md",
            ".txt" | "txt" => ".txt",
            _ => return Err("仅支持关联 .md 或 .txt 扩展名".to_string()),
        };
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let key_path = format!(r"Software\Classes\{norm}");

        if enable {
            ensure_prog_id(&hkcu)?;
            let (ext_key, _) = hkcu
                .create_subkey(&key_path)
                .map_err(|e| format!("写入扩展名关联失败: {e}"))?;
            ext_key
                .set_value("", &PROG_ID)
                .map_err(|e| format!("设置扩展名默认程序失败: {e}"))?;
        } else if let Ok(ext_key) = hkcu.open_subkey(&key_path) {
            let cur = ext_key.get_value::<String, _>("").unwrap_or_default();
            if cur == PROG_ID {
                drop(ext_key);
                let _ = hkcu.delete_subkey_all(&key_path);
            }
        }
        Ok(())
    }

    fn clean_font_name(raw: &str) -> Vec<String> {
        let mut s = raw.trim().to_string();
        for suffix in [" (TrueType)", " (OpenType)", " (All res)", " (Raster)"] {
            if s.ends_with(suffix) {
                s = s[..s.len() - suffix.len()].to_string();
            }
        }
        let mut out = Vec::new();
        for part in s.split('&') {
            let mut name = part.trim().to_string();
            for style in [
                " Bold Italic",
                " Semibold Italic",
                " Semilight Italic",
                " Light Italic",
                " Medium Italic",
                " Bold",
                " Italic",
                " Regular",
                " Semibold",
                " Semilight",
                " Light",
                " Medium",
                " Oblique",
            ] {
                if name.ends_with(style) {
                    name = name[..name.len() - style.len()].trim().to_string();
                }
            }
            if !name.is_empty() && !name.starts_with('@') {
                out.push(name);
            }
        }
        out
    }

    pub fn list_fonts() -> Vec<String> {
        use std::collections::BTreeSet;
        let mut fonts = BTreeSet::new();
        let keys = [
            (
                RegKey::predef(HKEY_LOCAL_MACHINE),
                r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
            ),
            (
                RegKey::predef(HKEY_CURRENT_USER),
                r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
            ),
        ];
        for (root, path) in keys {
            if let Ok(key) = root.open_subkey(path) {
                for item in key.enum_values().flatten() {
                    for name in clean_font_name(&item.0) {
                        fonts.insert(name);
                    }
                }
            }
        }
        fonts.into_iter().collect()
    }
}

#[tauri::command]
pub fn get_windows_integration_status() -> Result<IntegrationStatus, String> {
    #[cfg(target_os = "windows")]
    {
        return win::get_status();
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(IntegrationStatus {
            context_menu: false,
            assoc_md: false,
            assoc_txt: false,
        })
    }
}

#[tauri::command]
pub fn set_context_menu_integration(enable: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        return win::set_context_menu(enable);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = enable;
        Err("仅 Windows 支持系统右键菜单集成".to_string())
    }
}

#[tauri::command]
pub fn set_file_association(ext: String, enable: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        return win::set_assoc(&ext, enable);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (ext, enable);
        Err("仅 Windows 支持文件关联集成".to_string())
    }
}

#[tauri::command]
pub fn list_system_fonts() -> Vec<String> {
    #[cfg(target_os = "windows")]
    {
        return win::list_fonts();
    }
    #[cfg(not(target_os = "windows"))]
    {
        Vec::new()
    }
}

#[cfg(test)]
mod tests {
    #[cfg(target_os = "windows")]
    #[test]
    fn test_list_system_fonts_non_empty() {
        let fonts = super::list_system_fonts();
        assert!(!fonts.is_empty());
    }
}
