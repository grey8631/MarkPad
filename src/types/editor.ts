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
  | 'plaintext';

export type ThemeMode = 'light' | 'dark';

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
  isLargeFile: boolean;
  chunkOffset: number;
  chunkLength: number;
  hasMore: boolean;
  cursorLine: number;
  cursorCol: number;
  selectionLen: number;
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

export interface SaveResult {
  sizeBytes: number;
}

export interface SearchState {
  query: string;
  replaceText: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  isRegex: boolean;
}
