use chardetng::EncodingDetector;
use encoding_rs::{Encoding, GB18030, GBK, SHIFT_JIS, UTF_16BE, UTF_16LE, WINDOWS_1252};
use regex::RegexBuilder;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::Path;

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
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntryInfo {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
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

        return Ok(FileData {
            path,
            name,
            content: chunk.content,
            encoding,
            line_ending,
            size_bytes,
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

    Ok(FileData {
        path,
        name,
        content,
        encoding,
        line_ending,
        size_bytes,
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
}
