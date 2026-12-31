mod file_ops;
mod session;
mod windows_integration;

use std::path::Path;
use tauri::{Emitter, Manager};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
            let files: Vec<String> = argv
                .iter()
                .skip(1)
                .filter(|arg| !arg.starts_with('-'))
                .filter(|arg| Path::new(arg.as_str()).is_file())
                .cloned()
                .collect();
            if !files.is_empty() {
                let _ = app.emit("single-instance-files", files);
            }
        }))
        .invoke_handler(tauri::generate_handler![
            file_ops::open_file,
            file_ops::read_file_chunk,
            file_ops::search_large_file,
            file_ops::search_in_files,
            file_ops::replace_in_files,
            file_ops::save_file,
            file_ops::get_file_mtime,
            file_ops::save_pasted_image,
            file_ops::read_file_base64,
            file_ops::read_dir_entries,
            file_ops::get_startup_files,
            file_ops::reveal_in_explorer,
            file_ops::set_always_on_top,
            session::load_session,
            session::save_session,
            windows_integration::get_windows_integration_status,
            windows_integration::set_context_menu_integration,
            windows_integration::set_file_association,
            windows_integration::list_system_fonts,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MarkPad");
}
