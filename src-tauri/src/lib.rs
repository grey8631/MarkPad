mod file_ops;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            file_ops::open_file,
            file_ops::read_file_chunk,
            file_ops::search_large_file,
            file_ops::save_file,
            file_ops::read_dir_entries,
            file_ops::get_startup_files,
        ])
        .run(tauri::generate_context!())
        .expect("error while running MarkPad");
}
