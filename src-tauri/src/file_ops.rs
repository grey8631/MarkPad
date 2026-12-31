use base64::Engine as _;
use chardetng::EncodingDetector;
use encoding_rs::{Encoding, GB18030, GBK, SHIFT_JIS, UTF_16BE, UTF_16LE, WINDOWS_1252};
use regex::RegexBuilder;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

pub const LARGE_FILE_THRESHOLD: u64 = 10 * 1024 * 1024; // 10 MB
pub const DEFAULT_CHUNK_SIZE: usize = 512 * 1024; // 512 KB

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileData {
    pub path: String,
    pub name: String,
    pub content: String,
    pub encoding: String,
    pub line_ending: String,
    pub size_bytes: u64,
    pub mtime_ms: Option<u64>,
    pub is_large_file: bool,
    pub chunk_offset: u64,
    pub chunk_length: u64,
    pub has_more: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChunkData {
    pub content: String,
    pub offset: u64,
    pub byte_length: u64,
    pub next_offset: u64,
    pub total_size: u64,
    pub has_more: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LargeFileMatch {
    pub line_number: u64,
    pub byte_offset: u64,
    pub preview: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveResult {
    pub size_bytes: u64,
    pub mtime_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntryInfo {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileSearchMatch {
    pub path: String,
    pub relative_path: String,
    pub file_name: String,
    pub line_number: u64,
    pub col: usize,
    pub preview: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchInFilesResult {
    pub matches: Vec<FileSearchMatch>,
    pub scanned_files: usize,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplaceInFilesResult {
    pub replaced_files: usize,
    pub replaced_count: usize,
    pub modified_paths: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PastedImageResult {
    pub relative_path: String,
    pub absolute_path: String,
}

fn file_mtime_ms(path: &Path) -> Option<u64> {
    let meta = fs::metadata(path).ok()?;
    let modified = meta.modified().ok()?;
    let dur = modified.duration_since(UNIX_EPOCH).ok()?;
    Some(dur.as_millis() as u64)
}

pub fn normalize_encoding_label(label: &str) -> &'static str {
    match label.trim().to_uppercase().as_str() {
        "UTF-8 BOM" | "UTF8-BOM" | "UTF_8_BOM" => "UTF-8 BOM",
        "GBK" | "GB2312" | "GB18030" | "CP936" => "GBK",
        "UTF-16LE" | "UTF-16 LE" | "UTF16LE" => "UTF-16LE",
        "UTF-16BE" | "UTF-16 BE" | "UTF16BE" => "UTF-16BE",
        "WINDOWS-1252" | "CP1252" | "ISO-8859-1" | "LATIN1" => "WINDOWS-1252",
        "SHIFT_JIS" | "SHIFT-JIS" | "SJIS" | "CP932" => "SHIFT_JIS",
        _ => "UTF-8",
    }
}

pub fn resolve_encoding(label: &str) -> &'static Encoding {
    match normalize_encoding_label(label) {
        "GBK" => GB18030,
        "UTF-16LE" => UTF_16LE,
        "UTF-16BE" => UTF_16BE,
        "WINDOWS-1252" => WINDOWS_1252,
        "SHIFT_JIS" => SHIFT_JIS,
        _ => encoding_rs::UTF_8,
    }
}

fn canonical_from_encoding(enc: &'static Encoding) -> &'static str {
    if enc == GBK || enc == GB18030 {
        "GBK"
    } else if enc == UTF_16LE {
        "UTF-16LE"
    } else if enc == UTF_16BE {
        "UTF-16BE"
    } else if enc == SHIFT_JIS {
        "SHIFT_JIS"
    } else if enc == WINDOWS_1252 {
        "WINDOWS-1252"
    } else {
        "UTF-8"
    }
}

pub fn detect_encoding(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return "UTF-8 BOM";
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        return "UTF-16LE";
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        return "UTF-16BE";
    }
    if std::str::from_utf8(bytes).is_ok() {
        return "UTF-8";
    }

    let sample_len = bytes.len().min(64 * 1024);
    let sample = &bytes[..sample_len];

    // Also allow truncated UTF-8 at sample boundary to still count as UTF-8
    if sample_len < bytes.len() {
        match std::str::from_utf8(sample) {
            Ok(_) => return "UTF-8",
            Err(e) if e.error_len().is_none() && e.valid_up_to() > 0 => return "UTF-8",
            _ => {}
        }
    }

    let mut detector = EncodingDetector::new();
    detector.feed(sample, sample_len == bytes.len());
    let guessed = detector.guess(Some(b"cn"), false);
    canonical_from_encoding(guessed)
}

pub fn decode_bytes(bytes: &[u8], encoding_label: &str) -> String {
    let norm = normalize_encoding_label(encoding_label);
    let sliced = match norm {
        "UTF-8 BOM" if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) => &bytes[3..],
        "UTF-16LE" if bytes.starts_with(&[0xFF, 0xFE]) => &bytes[2..],
        "UTF-16BE" if bytes.starts_with(&[0xFE, 0xFF]) => &bytes[2..],
        _ => bytes,
    };

    let enc = resolve_encoding(norm);
    let (decoded, _, _) = enc.decode(sliced);
    decoded.into_owned()
}

pub fn encode_text(text: &str, encoding_label: &str) -> Vec<u8> {
    let norm = normalize_encoding_label(encoding_label);
    match norm {
        "UTF-8" => text.as_bytes().to_vec(),
        "UTF-8 BOM" => {
            let mut out = Vec::with_capacity(3 + text.len());
            out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
            out.extend_from_slice(text.as_bytes());
            out
        }
        "UTF-16LE" => {
            // Note: encoding_rs does NOT encode UTF-16 (it falls back to UTF-8 per WHATWG spec).
            // Encode manually with BOM.
            let mut out = Vec::with_capacity(2 + text.len() * 2);
            out.extend_from_slice(&[0xFF, 0xFE]);
            for code_unit in text.encode_utf16() {
                out.extend_from_slice(&code_unit.to_le_bytes());
            }
            out
        }
        "UTF-16BE" => {
            let mut out = Vec::with_capacity(2 + text.len() * 2);
            out.extend_from_slice(&[0xFE, 0xFF]);
            for code_unit in text.encode_utf16() {
                out.extend_from_slice(&code_unit.to_be_bytes());
            }
            out
        }
        "GBK" => {
            let (cow, _, _) = GB18030.encode(text);
            cow.into_owned()
        }
        "SHIFT_JIS" => {
            let (cow, _, _) = SHIFT_JIS.encode(text);
            cow.into_owned()
        }
        "WINDOWS-1252" => {
            let (cow, _, _) = WINDOWS_1252.encode(text);
            cow.into_owned()
        }
        _ => text.as_bytes().to_vec(),
    }
}

pub fn detect_line_ending(text: &str) -> &'static str {
    let mut crlf_count = 0usize;
    let mut lf_count = 0usize;
    let bytes = text.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\r' && i + 1 < bytes.len() && bytes[i + 1] == b'\n' {
            crlf_count += 1;
            i += 2;
        } else if bytes[i] == b'\n' {
            lf_count += 1;
            i += 1;
        } else {
            i += 1;
        }
    }
    if crlf_count == 0 && lf_count == 0 {
        if cfg!(windows) {
            "CRLF"
        } else {
            "LF"
        }
    } else if crlf_count >= lf_count {
        "CRLF"
    } else {
        "LF"
    }
}

pub fn normalize_to_lf(text: &str) -> String {
    text.replace("\r\n", "\n").replace('\r', "\n")
}

pub fn apply_line_ending(text: &str, line_ending: &str) -> String {
    let lf = normalize_to_lf(text);
    if line_ending.eq_ignore_ascii_case("CRLF") {
        lf.replace('\n', "\r\n")
    } else {
        lf
    }
}

pub fn read_chunk_internal(
    path: &str,
    offset: u64,
    max_bytes: usize,
    encoding_label: &str,
) -> Result<ChunkData, String> {
    let mut file = File::open(path).map_err(|e| format!("无法打开文件: {e}"))?;
    let total_size = file
        .metadata()
        .map_err(|e| format!("无法读取文件信息: {e}"))?
        .len();

    let safe_offset = offset.min(total_size);
    file.seek(SeekFrom::Start(safe_offset))
        .map_err(|e| format!("文件定位失败: {e}"))?;

    let read_cap = max_bytes.max(1024).min((total_size - safe_offset) as usize);
    let mut buf = vec![0u8; read_cap];
    let mut filled = 0usize;
    while filled < read_cap {
        let n = file
            .read(&mut buf[filled..])
            .map_err(|e| format!("读取文件块失败: {e}"))?;
        if n == 0 {
            break;
        }
        filled += n;
    }
    buf.truncate(filled);

    let at_eof = safe_offset + filled as u64 >= total_size;
    let effective_len = if !at_eof && !buf.is_empty() {
        let norm = normalize_encoding_label(encoding_label);
        if norm == "UTF-16LE" || norm == "UTF-16BE" {
            // Keep 2-byte alignment for UTF-16
            let mut end = buf.len() & !1;
            let mut found = None;
            let mut i = end;
            while i >= 2 {
                let is_lf = if norm == "UTF-16LE" {
                    buf[i - 2] == b'\n' && buf[i - 1] == 0
                } else {
                    buf[i - 2] == 0 && buf[i - 1] == b'\n'
                };
                if is_lf {
                    found = Some(i);
                    break;
                }
                i -= 2;
            }
            if let Some(pos) = found {
                end = pos;
            }
            end
        } else if let Some(pos) = buf.iter().rposition(|&b| b == b'\n') {
            pos + 1
        } else {
            buf.len()
        }
    } else {
        buf.len()
    };

    let decoded = decode_bytes(&buf[..effective_len], encoding_label);
    let content = normalize_to_lf(&decoded);
    let next_offset = safe_offset + effective_len as u64;
    let has_more = next_offset < total_size;

    Ok(ChunkData {
        content,
        offset: safe_offset,
        byte_length: effective_len as u64,
        next_offset,
        total_size,
        has_more,
    })
}

pub fn search_large_file_internal(
    path: &str,
    query: &str,
    is_regex: bool,
    case_sensitive: bool,
    encoding_label: &str,
    max_results: usize,
) -> Result<Vec<LargeFileMatch>, String> {
    if query.is_empty() {
        return Ok(Vec::new());
    }

    let pattern = if is_regex {
        query.to_string()
    } else {
        regex::escape(query)
    };

    let re = RegexBuilder::new(&pattern)
        .case_insensitive(!case_sensitive)
        .build()
        .map_err(|e| format!("正则表达式无效: {e}"))?;

    let file = File::open(path).map_err(|e| format!("无法打开文件: {e}"))?;
    let mut reader = BufReader::with_capacity(256 * 1024, file);
    let mut results = Vec::new();
    let mut line_buf = Vec::with_capacity(1024);
    let mut line_number: u64 = 0;
    let mut byte_offset: u64 = 0;
    let limit = max_results.max(1).min(1000);

    loop {
        line_buf.clear();
        let n = reader
            .read_until(b'\n', &mut line_buf)
            .map_err(|e| format!("搜索读取失败: {e}"))?;
        if n == 0 {
            break;
        }
        line_number += 1;

        let line_text = decode_bytes(&line_buf, encoding_label);
        let trimmed = line_text.trim_end_matches(&['\r', '\n'][..]);
        if re.is_match(trimmed) {
            let preview = if trimmed.chars().count() > 160 {
                let s: String = trimmed.chars().take(160).collect();
                format!("{s}…")
            } else {
                trimmed.to_string()
            };
            results.push(LargeFileMatch {
                line_number,
                byte_offset,
                preview,
            });
            if results.len() >= limit {
                break;
            }
        }
        byte_offset += n as u64;
    }

    Ok(results)
}

#[tauri::command]
pub fn open_file(path: String, forced_encoding: Option<String>) -> Result<FileData, String> {
    let p = Path::new(&path);
    let meta = fs::metadata(p).map_err(|e| format!("无法读取文件信息: {e}"))?;
    if !meta.is_file() {
        return Err("所选路径不是文件".to_string());
    }

    let size_bytes = meta.len();
    let name = p
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Untitled")
        .to_string();

    if size_bytes > LARGE_FILE_THRESHOLD {
        let mut f = File::open(p).map_err(|e| format!("无法打开文件: {e}"))?;
        let sample_size = (64 * 1024).min(size_bytes as usize);
        let mut sample = vec![0u8; sample_size];
        let n = f
            .read(&mut sample)
            .map_err(|e| format!("读取文件样本失败: {e}"))?;
        sample.truncate(n);

        let encoding = forced_encoding
            .as_deref()
            .map(normalize_encoding_label)
            .unwrap_or_else(|| detect_encoding(&sample))
            .to_string();

        let sample_text = decode_bytes(&sample, &encoding);
        let line_ending = detect_line_ending(&sample_text).to_string();

        let chunk = read_chunk_internal(&path, 0, DEFAULT_CHUNK_SIZE, &encoding)?;

        let mtime_ms = file_mtime_ms(p);
        return Ok(FileData {
            path,
            name,
            content: chunk.content,
            encoding,
            line_ending,
            size_bytes,
            mtime_ms,
            is_large_file: true,
            chunk_offset: chunk.offset,
            chunk_length: chunk.byte_length,
            has_more: chunk.has_more,
        });
    }

    let bytes = fs::read(p).map_err(|e| format!("读取文件失败: {e}"))?;
    let encoding = forced_encoding
        .as_deref()
        .map(normalize_encoding_label)
        .unwrap_or_else(|| detect_encoding(&bytes))
        .to_string();

    let raw_text = decode_bytes(&bytes, &encoding);
    let line_ending = detect_line_ending(&raw_text).to_string();
    let content = normalize_to_lf(&raw_text);

    let mtime_ms = file_mtime_ms(p);
    Ok(FileData {
        path,
        name,
        content,
        encoding,
        line_ending,
        size_bytes,
        mtime_ms,
        is_large_file: false,
        chunk_offset: 0,
        chunk_length: size_bytes,
        has_more: false,
    })
}

#[tauri::command]
pub fn read_file_chunk(
    path: String,
    offset: u64,
    max_bytes: usize,
    encoding: String,
) -> Result<ChunkData, String> {
    read_chunk_internal(&path, offset, max_bytes, &encoding)
}

#[tauri::command]
pub fn search_large_file(
    path: String,
    query: String,
    is_regex: bool,
    case_sensitive: bool,
    encoding: String,
    max_results: Option<usize>,
) -> Result<Vec<LargeFileMatch>, String> {
    search_large_file_internal(
        &path,
        &query,
        is_regex,
        case_sensitive,
        &encoding,
        max_results.unwrap_or(200),
    )
}

#[tauri::command]
pub fn save_file(
    path: String,
    content: String,
    encoding: String,
    line_ending: String,
) -> Result<SaveResult, String> {
    let text_with_eol = apply_line_ending(&content, &line_ending);
    let bytes = encode_text(&text_with_eol, &encoding);

    if let Some(parent) = Path::new(&path).parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("无法创建目录: {e}"))?;
        }
    }

    let mut file = File::create(&path).map_err(|e| format!("无法写入文件: {e}"))?;
    file.write_all(&bytes)
        .map_err(|e| format!("保存文件失败: {e}"))?;
    file.flush().map_err(|e| format!("刷新文件失败: {e}"))?;

    Ok(SaveResult {
        size_bytes: bytes.len() as u64,
        mtime_ms: file_mtime_ms(Path::new(&path)),
    })
}

#[tauri::command]
pub fn read_dir_entries(path: String) -> Result<Vec<DirEntryInfo>, String> {
    let entries = fs::read_dir(&path).map_err(|e| format!("无法读取目录: {e}"))?;
    let mut result = Vec::new();

    for entry in entries.flatten() {
        let entry_path = entry.path();
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let name = match entry.file_name().into_string() {
            Ok(n) => n,
            Err(_) => continue,
        };
        result.push(DirEntryInfo {
            name,
            path: entry_path.to_string_lossy().into_owned(),
            is_dir: meta.is_dir(),
            size_bytes: meta.len(),
        });
    }

    result.sort_by(|a, b| match (a.is_dir, b.is_dir) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });

    Ok(result)
}

#[tauri::command]
pub fn get_startup_files() -> Vec<String> {
    std::env::args()
        .skip(1)
        .filter(|arg| !arg.starts_with('-'))
        .filter(|arg| Path::new(arg).is_file())
        .collect()
}

const SKIP_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "dist",
    "build",
    ".idea",
    ".vscode",
    "__pycache__",
    "objects",
    "listings",
    "markpad_data",
];

const MAX_SEARCH_FILE_SIZE: u64 = 5 * 1024 * 1024; // 5 MB

fn parse_filter_patterns(file_filter: &str) -> Vec<String> {
    file_filter
        .split(|c| c == ';' || c == ',')
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty() && s != "*" && s != "*.*")
        .collect()
}

fn matches_filter(file_name: &str, patterns: &[String]) -> bool {
    if patterns.is_empty() {
        return true;
    }
    let lower = file_name.to_lowercase();
    for pat in patterns {
        if let Some(ext) = pat.strip_prefix("*.") {
            if lower.ends_with(&format!(".{ext}")) {
                return true;
            }
        } else if let Some(ext) = pat.strip_prefix('.') {
            if lower.ends_with(&format!(".{ext}")) {
                return true;
            }
        } else if lower.ends_with(&format!(".{pat}")) || lower == *pat {
            return true;
        }
    }
    false
}

fn looks_binary(bytes: &[u8]) -> bool {
    if bytes.starts_with(&[0xFF, 0xFE]) || bytes.starts_with(&[0xFE, 0xFF]) {
        return false;
    }
    let check_len = bytes.len().min(4096);
    bytes[..check_len].contains(&0)
}

fn walk_and_search(
    root: &Path,
    dir: &Path,
    re: &regex::Regex,
    patterns: &[String],
    limit: usize,
    out: &mut SearchInFilesResult,
) {
    if out.truncated {
        return;
    }
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return,
    };

    let mut dirs = Vec::new();
    let mut files = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let name = entry.file_name().to_string_lossy().into_owned();
        if meta.is_dir() {
            if !SKIP_DIRS.contains(&name.to_lowercase().as_str()) {
                dirs.push(p);
            }
        } else if meta.is_file() && meta.len() <= MAX_SEARCH_FILE_SIZE {
            if matches_filter(&name, patterns) {
                files.push((p, name));
            }
        }
    }

    files.sort_by(|a, b| a.1.to_lowercase().cmp(&b.1.to_lowercase()));
    dirs.sort();

    for (path, file_name) in files {
        if out.truncated {
            return;
        }
        let bytes = match fs::read(&path) {
            Ok(b) => b,
            Err(_) => continue,
        };
        if looks_binary(&bytes) {
            continue;
        }
        out.scanned_files += 1;

        let encoding = detect_encoding(&bytes);
        let text = normalize_to_lf(&decode_bytes(&bytes, encoding));
        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .to_string_lossy()
            .into_owned();
        let full_str = path.to_string_lossy().into_owned();

        for (idx, line) in text.split('\n').enumerate() {
            if let Some(m) = re.find(line) {
                let col = line[..m.start()].chars().count() + 1;
                let preview = if line.chars().count() > 160 {
                    let s: String = line.chars().take(160).collect();
                    format!("{s}…")
                } else {
                    line.to_string()
                };
                out.matches.push(FileSearchMatch {
                    path: full_str.clone(),
                    relative_path: rel.clone(),
                    file_name: file_name.clone(),
                    line_number: (idx + 1) as u64,
                    col,
                    preview,
                });
                if out.matches.len() >= limit {
                    out.truncated = true;
                    return;
                }
            }
        }
    }

    for sub in dirs {
        walk_and_search(root, &sub, re, patterns, limit, out);
        if out.truncated {
            return;
        }
    }
}

pub fn search_in_files_internal(
    dir: &str,
    query: &str,
    file_filter: &str,
    is_regex: bool,
    case_sensitive: bool,
    max_results: usize,
) -> Result<SearchInFilesResult, String> {
    if query.is_empty() {
        return Ok(SearchInFilesResult {
            matches: Vec::new(),
            scanned_files: 0,
            truncated: false,
        });
    }
    let root = Path::new(dir);
    if !root.is_dir() {
        return Err("所选搜索目录不存在".to_string());
    }

    let pattern = if is_regex {
        query.to_string()
    } else {
        regex::escape(query)
    };
    let re = RegexBuilder::new(&pattern)
        .case_insensitive(!case_sensitive)
        .build()
        .map_err(|e| format!("正则表达式无效: {e}"))?;

    let patterns = parse_filter_patterns(file_filter);
    let limit = max_results.max(1).min(2000);
    let mut out = SearchInFilesResult {
        matches: Vec::new(),
        scanned_files: 0,
        truncated: false,
    };

    walk_and_search(root, root, &re, &patterns, limit, &mut out);
    Ok(out)
}

#[tauri::command]
pub fn search_in_files(
    dir: String,
    query: String,
    file_filter: String,
    is_regex: bool,
    case_sensitive: bool,
    max_results: Option<usize>,
) -> Result<SearchInFilesResult, String> {
    search_in_files_internal(
        &dir,
        &query,
        &file_filter,
        is_regex,
        case_sensitive,
        max_results.unwrap_or(500),
    )
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(format!("/select,{path}"))
            .spawn()
            .map_err(|e| format!("无法打开资源管理器: {e}"))?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("当前系统暂不支持在资源管理器中定位".to_string())
    }
}

#[tauri::command]
pub fn set_always_on_top(window: tauri::Window, always_on_top: bool) -> Result<(), String> {
    window
        .set_always_on_top(always_on_top)
        .map_err(|e| format!("设置窗口置顶失败: {e}"))
}

#[tauri::command]
pub fn get_file_mtime(path: String) -> Result<Option<u64>, String> {
    let p = Path::new(&path);
    if !p.exists() {
        return Ok(None);
    }
    Ok(file_mtime_ms(p))
}

fn walk_and_replace(
    dir: &Path,
    re: &regex::Regex,
    replace_text: &str,
    patterns: &[String],
    out: &mut ReplaceInFilesResult,
) {
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return,
    };

    let mut dirs = Vec::new();
    let mut files = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let name = entry.file_name().to_string_lossy().into_owned();
        if meta.is_dir() {
            if !SKIP_DIRS.contains(&name.to_lowercase().as_str()) {
                dirs.push(p);
            }
        } else if meta.is_file() && meta.len() <= MAX_SEARCH_FILE_SIZE {
            if matches_filter(&name, patterns) {
                files.push(p);
            }
        }
    }

    for path in files {
        let bytes = match fs::read(&path) {
            Ok(b) => b,
            Err(_) => continue,
        };
        if looks_binary(&bytes) {
            continue;
        }
        let encoding = detect_encoding(&bytes);
        let raw_text = decode_bytes(&bytes, encoding);
        let line_ending = detect_line_ending(&raw_text);
        let lf = normalize_to_lf(&raw_text);

        let count = re.find_iter(&lf).count();
        if count == 0 {
            continue;
        }
        let replaced = re.replace_all(&lf, replace_text);
        let with_eol = apply_line_ending(&replaced, line_ending);
        let out_bytes = encode_text(&with_eol, encoding);
        if fs::write(&path, &out_bytes).is_ok() {
            out.replaced_files += 1;
            out.replaced_count += count;
            out.modified_paths
                .push(path.to_string_lossy().into_owned());
        }
    }

    for sub in dirs {
        walk_and_replace(&sub, re, replace_text, patterns, out);
    }
}

pub fn replace_in_files_internal(
    dir: &str,
    query: &str,
    replace_text: &str,
    file_filter: &str,
    is_regex: bool,
    case_sensitive: bool,
) -> Result<ReplaceInFilesResult, String> {
    if query.is_empty() {
        return Ok(ReplaceInFilesResult {
            replaced_files: 0,
            replaced_count: 0,
            modified_paths: Vec::new(),
        });
    }
    let root = Path::new(dir);
    if !root.is_dir() {
        return Err("所选目录不存在".to_string());
    }
    let pattern = if is_regex {
        query.to_string()
    } else {
        regex::escape(query)
    };
    let re = RegexBuilder::new(&pattern)
        .case_insensitive(!case_sensitive)
        .build()
        .map_err(|e| format!("正则表达式无效: {e}"))?;

    let patterns = parse_filter_patterns(file_filter);
    let mut out = ReplaceInFilesResult {
        replaced_files: 0,
        replaced_count: 0,
        modified_paths: Vec::new(),
    };
    let repl = if is_regex {
        replace_text.to_string()
    } else {
        replace_text.replace('$', "$$")
    };
    walk_and_replace(root, &re, &repl, &patterns, &mut out);
    Ok(out)
}

#[tauri::command]
pub fn replace_in_files(
    dir: String,
    query: String,
    replace_text: String,
    file_filter: String,
    is_regex: bool,
    case_sensitive: bool,
) -> Result<ReplaceInFilesResult, String> {
    replace_in_files_internal(
        &dir,
        &query,
        &replace_text,
        &file_filter,
        is_regex,
        case_sensitive,
    )
}

pub fn save_pasted_image_internal(
    doc_path: Option<&str>,
    base64_data: &str,
    ext: &str,
) -> Result<PastedImageResult, String> {
    let clean_ext = match ext.trim().trim_start_matches('.').to_lowercase().as_str() {
        "jpg" | "jpeg" => "jpg",
        "gif" => "gif",
        "webp" => "webp",
        "bmp" => "bmp",
        _ => "png",
    };

    let b64 = match base64_data.split_once(";base64,") {
        Some((_, tail)) => tail,
        None => base64_data,
    }
    .trim();

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| format!("图片数据解码失败: {e}"))?;

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let filename = format!("img_{ts}.{clean_ext}");

    if let Some(dp) = doc_path.filter(|s| !s.trim().is_empty()) {
        if let Some(parent) = Path::new(dp).parent() {
            if !parent.as_os_str().is_empty() {
                let assets_dir = parent.join("assets");
                fs::create_dir_all(&assets_dir)
                    .map_err(|e| format!("无法创建 assets 目录: {e}"))?;
                let abs = assets_dir.join(&filename);
                fs::write(&abs, &bytes).map_err(|e| format!("保存图片失败: {e}"))?;
                return Ok(PastedImageResult {
                    relative_path: format!("assets/{filename}"),
                    absolute_path: abs.to_string_lossy().into_owned(),
                });
            }
        }
    }

    let fallback_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.join("markpad_data").join("pasted_images")))
        .unwrap_or_else(|| std::env::temp_dir().join("markpad_images"));
    fs::create_dir_all(&fallback_dir).map_err(|e| format!("无法创建图片缓存目录: {e}"))?;
    let abs = fallback_dir.join(&filename);
    fs::write(&abs, &bytes).map_err(|e| format!("保存图片失败: {e}"))?;
    let abs_str = abs.to_string_lossy().into_owned();
    Ok(PastedImageResult {
        relative_path: abs_str.clone(),
        absolute_path: abs_str,
    })
}

#[tauri::command]
pub fn save_pasted_image(
    doc_path: Option<String>,
    base64_data: String,
    ext: String,
) -> Result<PastedImageResult, String> {
    save_pasted_image_internal(doc_path.as_deref(), &base64_data, &ext)
}

#[tauri::command]
pub fn read_file_base64(path: String) -> Result<String, String> {
    let p = Path::new(&path);
    let meta = fs::metadata(p).map_err(|e| format!("无法读取文件信息: {e}"))?;
    if meta.len() > 10 * 1024 * 1024 {
        return Err("文件超过 10 MB，跳过内嵌".to_string());
    }
    let bytes = fs::read(p).map_err(|e| format!("读取文件失败: {e}"))?;
    Ok(base64::engine::general_purpose::STANDARD.encode(&bytes))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_path(name: &str) -> String {
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let p = std::env::temp_dir().join(format!("markpad_test_{ts}_{name}"));
        p.to_string_lossy().into_owned()
    }

    #[test]
    fn test_utf8_and_bom_roundtrip() {
        let sample = "Hello MarkPad!\n你好，世界！";
        let utf8_bytes = encode_text(sample, "UTF-8");
        assert_eq!(detect_encoding(&utf8_bytes), "UTF-8");
        assert_eq!(decode_bytes(&utf8_bytes, "UTF-8"), sample);

        let bom_bytes = encode_text(sample, "UTF-8 BOM");
        assert!(bom_bytes.starts_with(&[0xEF, 0xBB, 0xBF]));
        assert_eq!(detect_encoding(&bom_bytes), "UTF-8 BOM");
        assert_eq!(decode_bytes(&bom_bytes, "UTF-8 BOM"), sample);
    }

    #[test]
    fn test_gbk_chinese_roundtrip() {
        let sample = "你好，MarkPad！嵌入式笔记";
        let gbk_bytes = encode_text(sample, "GBK");
        assert_ne!(gbk_bytes, sample.as_bytes());
        assert_eq!(detect_encoding(&gbk_bytes), "GBK");
        assert_eq!(decode_bytes(&gbk_bytes, "GBK"), sample);
    }

    #[test]
    fn test_utf16le_roundtrip() {
        let sample = "MarkPad UTF-16LE 中文测试 🚀";
        let bytes = encode_text(sample, "UTF-16LE");
        assert!(bytes.starts_with(&[0xFF, 0xFE]));
        assert_eq!(bytes.len(), 2 + sample.encode_utf16().count() * 2);
        assert_eq!(detect_encoding(&bytes), "UTF-16LE");
        assert_eq!(decode_bytes(&bytes, "UTF-16LE"), sample);
    }

    #[test]
    fn test_line_ending_detection_and_preservation() {
        assert_eq!(detect_line_ending("a\r\nb\r\nc\r\n"), "CRLF");
        assert_eq!(detect_line_ending("a\nb\nc\n"), "LF");
        assert_eq!(apply_line_ending("a\nb\nc", "CRLF"), "a\r\nb\r\nc");
        assert_eq!(apply_line_ending("a\r\nb\r\nc", "LF"), "a\nb\nc");
    }

    #[test]
    fn test_chunk_read_snaps_to_newline() {
        let path = temp_path("chunk.txt");
        let mut content = String::new();
        for i in 0..500 {
            content.push_str(&format!("Line {i:04}: MarkPad chunk boundary test 嵌入式笔记\n"));
        }
        fs::write(&path, content.as_bytes()).unwrap();

        let c1 = read_chunk_internal(&path, 0, 2048, "UTF-8").unwrap();
        assert!(c1.content.ends_with('\n'));
        assert!(c1.has_more);
        assert_eq!(c1.next_offset, c1.byte_length);

        let c2 = read_chunk_internal(&path, c1.next_offset, 2048, "UTF-8").unwrap();
        assert!(c2.content.starts_with("Line "));
        assert!(c2.offset == c1.next_offset);

        let _ = fs::remove_file(&path);
    }

    #[test]
    fn test_search_large_file_regex_and_case() {
        let path = temp_path("search.log");
        let text = "INFO boot ok\nERROR code=42 timeout\nerror code=99 retry\nINFO done\n";
        fs::write(&path, text.as_bytes()).unwrap();

        let sensitive = search_large_file_internal(&path, r"ERROR code=\d+", true, true, "UTF-8", 10).unwrap();
        assert_eq!(sensitive.len(), 1);
        assert_eq!(sensitive[0].line_number, 2);

        let insensitive = search_large_file_internal(&path, r"error code=\d+", true, false, "UTF-8", 10).unwrap();
        assert_eq!(insensitive.len(), 2);
        assert_eq!(insensitive[0].line_number, 2);
        assert_eq!(insensitive[1].line_number, 3);

        let literal = search_large_file_internal(&path, "code=99", false, true, "UTF-8", 10).unwrap();
        assert_eq!(literal.len(), 1);
        assert_eq!(literal[0].line_number, 3);

        let _ = fs::remove_file(&path);
    }

    #[test]
    fn test_search_in_files_utf8_gbk_and_filter() {
        let dir = Path::new(&temp_path("fif")).to_path_buf();
        let nm = dir.join("node_modules");
        fs::create_dir_all(&nm).unwrap();

        let md_file = dir.join("note.md");
        fs::write(&md_file, "# FreeRTOS 笔记\nHAL_GPIO_TogglePin example\n".as_bytes()).unwrap();

        let c_file = dir.join("main.c");
        let gbk_bytes = encode_text("// 中文注释：定时器初始化\nHAL_GPIO_TogglePin(LED);\n", "GBK");
        fs::write(&c_file, &gbk_bytes).unwrap();

        let ignored = nm.join("ignored.c");
        fs::write(&ignored, "HAL_GPIO_TogglePin(IGNORED);\n".as_bytes()).unwrap();

        let all = search_in_files_internal(
            &dir.to_string_lossy(),
            "HAL_GPIO_TogglePin",
            "",
            false,
            true,
            50,
        )
        .unwrap();
        assert_eq!(all.scanned_files, 2);
        assert_eq!(all.matches.len(), 2);

        let c_only = search_in_files_internal(
            &dir.to_string_lossy(),
            "定时器初始化",
            "*.c;*.h",
            false,
            false,
            50,
        )
        .unwrap();
        assert_eq!(c_only.scanned_files, 1);
        assert_eq!(c_only.matches.len(), 1);
        assert_eq!(c_only.matches[0].file_name, "main.c");
        assert_eq!(c_only.matches[0].line_number, 1);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_replace_in_files_preserves_gbk_and_crlf() {
        let dir = Path::new(&temp_path("rif")).to_path_buf();
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("demo.c");
        let original = "// 中文日志\r\nOLD_TOKEN();\r\nOLD_TOKEN();\r\n";
        let bytes = encode_text(original, "GBK");
        fs::write(&file, &bytes).unwrap();

        let res = replace_in_files_internal(
            &dir.to_string_lossy(),
            "OLD_TOKEN",
            "NEW_TOKEN",
            "*.c",
            false,
            true,
        )
        .unwrap();
        assert_eq!(res.replaced_files, 1);
        assert_eq!(res.replaced_count, 2);

        let after_bytes = fs::read(&file).unwrap();
        assert_eq!(detect_encoding(&after_bytes), "GBK");
        let after_text = decode_bytes(&after_bytes, "GBK");
        assert_eq!(after_text, "// 中文日志\r\nNEW_TOKEN();\r\nNEW_TOKEN();\r\n");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_save_pasted_image_creates_assets_file() {
        let dir = Path::new(&temp_path("img")).to_path_buf();
        fs::create_dir_all(&dir).unwrap();
        let doc = dir.join("note.md");
        fs::write(&doc, b"# test").unwrap();

        // 1x1 transparent PNG
        let png_b64 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
        let res = save_pasted_image_internal(Some(&doc.to_string_lossy()), png_b64, "png").unwrap();
        assert!(res.relative_path.starts_with("assets/img_"));
        assert!(res.relative_path.ends_with(".png"));
        assert!(Path::new(&res.absolute_path).is_file());

        let _ = fs::remove_dir_all(&dir);
    }
}
