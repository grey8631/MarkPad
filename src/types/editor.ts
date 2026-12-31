export type ViewMode = 'wysiwyg' | 'source' | 'split';

export type EncodingType =
  | 'UTF-8'
  | 'UTF-8 BOM'
  | 'GBK'
  | 'UTF-16LE'
  | 'UTF-16BE'
  | 'WINDOWS-1252'
  | 'SHIFT_JIS';

export const SUPPORTED_ENCODINGS: EncodingType[] = [
  'UTF-8',
  'UTF-8 BOM',
  'GBK',
  'UTF-16LE',
  'UTF-16BE',
  'WINDOWS-1252',
  'SHIFT_JIS',
];

export type LineEnding = 'CRLF' | 'LF';

export type LanguageId =
  | 'markdown'
  | 'plaintext'
  | 'c'
  | 'cpp'
  | 'javascript'
  | 'typescript'
  | 'python'
  | 'rust'
  | 'json'
  | 'html'
  | 'css'
  | 'xml'
  | 'sql'
  | 'yaml'
  | 'toml'
  | 'shell'
  | 'powershell'
  | 'ini'
  | 'cmake'
  | 'diff';

export type ThemeMode = 'light' | 'dark' | 'sepia' | 'solarized' | 'onedark';

export const THEME_OPTIONS: { id: ThemeMode; label: string; bg: string; fg: string; accent: string; isDark: boolean }[] = [
  { id: 'light', label: '浅色纸张', bg: '#ffffff', fg: '#1f2937', accent: '#2563eb', isDark: false },
  { id: 'sepia', label: '暖黄护眼', bg: '#fbf3e4', fg: '#3b2f24', accent: '#b45309', isDark: false },
  { id: 'solarized', label: 'Solarized 浅', bg: '#fdf6e3', fg: '#586e75', accent: '#268bd2', isDark: false },
  { id: 'dark', label: '深空暗色', bg: '#14171d', fg: '#e5e9f0', accent: '#60a5fa', isDark: true },
  { id: 'onedark', label: 'One Dark', bg: '#282c34', fg: '#abb2bf', accent: '#61afef', isDark: true },
];

export function isDarkTheme(mode: ThemeMode): boolean {
  return mode === 'dark' || mode === 'onedark';
}

export interface TabDocument {
  id: string;
  title: string;
  path: string | null;
  content: string;
  savedContent: string;
  isDirty: boolean;
  encoding: EncodingType;
  lineEnding: LineEnding;
  language: LanguageId;
  viewMode: ViewMode;
  sizeBytes: number;
  diskMtimeMs: number | null;
  externalChangeDetected?: boolean;
  isLargeFile: boolean;
  chunkOffset: number;
  chunkLength: number;
  hasMore: boolean;
  cursorLine: number;
  cursorCol: number;
  selectionLen: number;
  bookmarks: number[];
  reloadVersion: number;
  isWelcome?: boolean;
}

export interface OutlineItem {
  level: number;
  text: string;
  line: number;
  slug: string;
  index: number;
}

export interface DirEntryInfo {
  name: string;
  path: string;
  isDir: boolean;
  sizeBytes: number;
}

export interface FileData {
  path: string;
  name: string;
  content: string;
  encoding: EncodingType;
  lineEnding: LineEnding;
  sizeBytes: number;
  mtimeMs: number | null;
  isLargeFile: boolean;
  chunkOffset: number;
  chunkLength: number;
  hasMore: boolean;
}

export interface ChunkData {
  content: string;
  offset: number;
  byteLength: number;
  nextOffset: number;
  totalSize: number;
  hasMore: boolean;
}

export interface LargeFileMatch {
  lineNumber: number;
  byteOffset: number;
  preview: string;
}

export interface FileSearchMatch {
  path: string;
  relativePath: string;
  fileName: string;
  lineNumber: number;
  col: number;
  preview: string;
}

export interface SearchInFilesResult {
  matches: FileSearchMatch[];
  scannedFiles: number;
  truncated: boolean;
}

export interface ReplaceInFilesResult {
  replacedFiles: number;
  replacedCount: number;
  modifiedPaths: string[];
}

export interface PastedImageResult {
  relativePath: string;
  absolutePath: string;
}

export interface IntegrationStatus {
  contextMenu: boolean;
  assocMd: boolean;
  assocTxt: boolean;
}

export interface SaveResult {
  sizeBytes: number;
  mtimeMs: number | null;
}

export interface SearchState {
  query: string;
  replaceText: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  isRegex: boolean;
}

export type MarkdownFormatKind =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'codeblock'
  | 'quote'
  | 'ul'
  | 'task'
  | 'table'
  | 'link'
  | 'hr';

export type MacroStep =
  | { type: 'duplicateLine' }
  | { type: 'deleteLine' }
  | { type: 'moveLineUp' }
  | { type: 'moveLineDown' }
  | { type: 'toggleComment' }
  | { type: 'sortAsc' }
  | { type: 'sortDesc' }
  | { type: 'deduplicate' }
  | { type: 'removeEmptyLines' }
  | { type: 'trimTrailing' }
  | { type: 'caseUpper' }
  | { type: 'caseLower' }
  | { type: 'caseTitle' }
  | { type: 'insertText'; text: string }
  | { type: 'mdFormat'; kind: MarkdownFormatKind };

export interface EditorSettings {
  theme: ThemeMode;
  fontSize: number;
  tabSize: number;
  insertSpaces: boolean;
  lineHeight: number;
  contentMaxWidth: number;
  editorFontFamily: string;
  proseFontFamily: string;
  wordWrap: boolean;
  showWhitespace: boolean;
  focusMode: boolean;
  typewriterMode: boolean;
  autoSaveSession: boolean;
  toolbarVisible: boolean;
}

export const DEFAULT_EDITOR_SETTINGS: EditorSettings = {
  theme: 'light',
  fontSize: 14,
  tabSize: 4,
  insertSpaces: true,
  lineHeight: 1.65,
  contentMaxWidth: 840,
  editorFontFamily: "'Cascadia Code', 'JetBrains Mono', 'Consolas', monospace",
  proseFontFamily: "'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', system-ui, sans-serif",
  wordWrap: true,
  showWhitespace: false,
  focusMode: false,
  typewriterMode: false,
  autoSaveSession: true,
  toolbarVisible: true,
};

export interface SessionTab {
  id: string;
  title: string;
  path: string | null;
  content: string | null;
  isDirty: boolean;
  encoding: string;
  lineEnding: string;
  language: string;
  viewMode: string;
  cursorLine: number;
  cursorCol: number;
  bookmarks: number[];
}

export interface SessionData {
  activeTabId: string | null;
  tabs: SessionTab[];
  recentFiles: string[];
  rootFolder: string | null;
  theme: string | null;
  fontSize: number | null;
  wordWrap: boolean | null;
  showWhitespace: boolean | null;
  tabSize?: number | null;
  insertSpaces?: boolean | null;
  lineHeight?: number | null;
  contentMaxWidth?: number | null;
  editorFontFamily?: string | null;
  proseFontFamily?: string | null;
  focusMode?: boolean | null;
  typewriterMode?: boolean | null;
  autoSaveSession?: boolean | null;
  toolbarVisible?: boolean | null;
}
