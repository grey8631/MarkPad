use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionTab {
    pub id: String,
    pub title: String,
    pub path: Option<String>,
    pub content: Option<String>,
    pub is_dirty: bool,
    pub encoding: String,
    pub line_ending: String,
    pub language: String,
    pub view_mode: String,
    pub cursor_line: usize,
    pub cursor_col: usize,
    #[serde(default)]
    pub bookmarks: Vec<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionData {
    pub active_tab_id: Option<String>,
    pub tabs: Vec<SessionTab>,
    #[serde(default)]
    pub recent_files: Vec<String>,
    pub root_folder: Option<String>,
    pub theme: Option<String>,
    pub font_size: Option<u32>,
    pub word_wrap: Option<bool>,
    pub show_whitespace: Option<bool>,
    #[serde(default)]
    pub tab_size: Option<u32>,
    #[serde(default)]
    pub insert_spaces: Option<bool>,
    #[serde(default)]
    pub line_height: Option<f32>,
    #[serde(default)]
    pub content_max_width: Option<u32>,
    #[serde(default)]
    pub editor_font_family: Option<String>,
    #[serde(default)]
    pub prose_font_family: Option<String>,
    #[serde(default)]
    pub focus_mode: Option<bool>,
    #[serde(default)]
    pub typewriter_mode: Option<bool>,
    #[serde(default)]
    pub auto_save_session: Option<bool>,
    #[serde(default)]
    pub toolbar_visible: Option<bool>,
}

fn portable_session_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let exe_dir = exe.parent()?;
    let candidate = exe_dir.join("markpad_data");
    if fs::create_dir_all(&candidate).is_ok() {
        let probe = candidate.join(".write_test");
        if fs::write(&probe, b"ok").is_ok() {
            let _ = fs::remove_file(&probe);
            return Some(candidate);
        }
    }
    None
}

fn resolve_session_path(app: &AppHandle) -> Result<PathBuf, String> {
    if let Some(dir) = portable_session_dir() {
        return Ok(dir.join("session.json"));
    }
    let fallback = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {e}"))?;
    fs::create_dir_all(&fallback).map_err(|e| format!("无法创建数据目录: {e}"))?;
    Ok(fallback.join("session.json"))
}

pub fn save_session_to_path(path: &Path, session: &SessionData) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("无法创建会话目录: {e}"))?;
        }
    }

    let json = serde_json::to_string_pretty(session)
        .map_err(|e| format!("序列化会话失败: {e}"))?;

    let tmp_path = path.with_extension("json.tmp");
    {
        let mut f = File::create(&tmp_path).map_err(|e| format!("写入临时会话文件失败: {e}"))?;
        f.write_all(json.as_bytes())
            .map_err(|e| format!("保存临时会话数据失败: {e}"))?;
        f.flush().map_err(|e| format!("刷新临时会话文件失败: {e}"))?;
    }

    if path.exists() {
        let _ = fs::remove_file(path);
    }
    fs::rename(&tmp_path, path).map_err(|e| format!("替换会话文件失败: {e}"))?;
    Ok(())
}

pub fn load_session_from_path(path: &Path) -> Result<Option<SessionData>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let text = fs::read_to_string(path).map_err(|e| format!("读取会话文件失败: {e}"))?;
    if text.trim().is_empty() {
        return Ok(None);
    }
    let data = serde_json::from_str::<SessionData>(&text)
        .map_err(|e| format!("解析会话文件失败: {e}"))?;
    Ok(Some(data))
}

#[tauri::command]
pub fn load_session(app: AppHandle) -> Result<Option<SessionData>, String> {
    let path = resolve_session_path(&app)?;
    load_session_from_path(&path)
}

#[tauri::command]
pub fn save_session(app: AppHandle, session: SessionData) -> Result<(), String> {
    let path = resolve_session_path(&app)?;
    save_session_to_path(&path, &session)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn test_session_roundtrip() {
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!("markpad_session_test_{ts}/session.json"));

        let sample = SessionData {
            active_tab_id: Some("tab-1".to_string()),
            tabs: vec![SessionTab {
                id: "tab-1".to_string(),
                title: "未命名-1.md".to_string(),
                path: None,
                content: Some("# 草稿\n\n未保存内容测试".to_string()),
                is_dirty: true,
                encoding: "UTF-8".to_string(),
                line_ending: "CRLF".to_string(),
                language: "markdown".to_string(),
                view_mode: "source".to_string(),
                cursor_line: 3,
                cursor_col: 4,
                bookmarks: vec![1, 3],
            }],
            recent_files: vec![r"E:\notes\todo.md".to_string()],
            root_folder: Some(r"E:\notes".to_string()),
            theme: Some("dark".to_string()),
            font_size: Some(15),
            word_wrap: Some(true),
            show_whitespace: Some(false),
            tab_size: Some(4),
            insert_spaces: Some(true),
            line_height: Some(1.65),
            content_max_width: Some(840),
            editor_font_family: None,
            prose_font_family: None,
            focus_mode: Some(false),
            typewriter_mode: Some(false),
            auto_save_session: Some(true),
            toolbar_visible: Some(true),
        };

        save_session_to_path(&path, &sample).unwrap();
        let loaded = load_session_from_path(&path).unwrap().unwrap();
        assert_eq!(loaded, sample);

        // Overwrite atomically
        let mut updated = sample.clone();
        updated.font_size = Some(16);
        save_session_to_path(&path, &updated).unwrap();
        let loaded2 = load_session_from_path(&path).unwrap().unwrap();
        assert_eq!(loaded2.font_size, Some(16));

        let _ = fs::remove_dir_all(path.parent().unwrap());
    }
}
