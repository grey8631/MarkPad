import type { Extension } from '@codemirror/state';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { cpp } from '@codemirror/lang-cpp';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { rust } from '@codemirror/lang-rust';
import { json } from '@codemirror/lang-json';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { xml } from '@codemirror/lang-xml';
import { sql } from '@codemirror/lang-sql';
import { languages } from '@codemirror/language-data';
import type { LanguageId } from '../types/editor';

export const WYSIWYG_SOFT_LIMIT = 512 * 1024; // 512 KB

export interface LanguageOption {
  id: LanguageId;
  label: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { id: 'markdown', label: 'Markdown' },
  { id: 'plaintext', label: 'Plain Text' },
  { id: 'c', label: 'C' },
  { id: 'cpp', label: 'C++' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'python', label: 'Python' },
  { id: 'rust', label: 'Rust' },
  { id: 'json', label: 'JSON' },
  { id: 'html', label: 'HTML' },
  { id: 'css', label: 'CSS' },
  { id: 'xml', label: 'XML' },
  { id: 'sql', label: 'SQL' },
];

export function getExtension(pathOrName: string): string {
  const base = pathOrName.split(/[/\\]/).pop() ?? pathOrName;
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase();
}

export function isMarkdownFile(pathOrName: string): boolean {
  const ext = getExtension(pathOrName);
  return ext === 'md' || ext === 'markdown' || ext === 'mdown' || ext === 'mkd' || ext === 'mdx';
}

export function detectLanguage(pathOrName: string): LanguageId {
  const ext = getExtension(pathOrName);
  switch (ext) {
    case 'md':
    case 'markdown':
    case 'mdown':
    case 'mkd':
    case 'mdx':
      return 'markdown';
    case 'c':
    case 'h':
      return 'c';
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'hpp':
    case 'hxx':
    case 'hh':
      return 'cpp';
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
      return 'javascript';
    case 'ts':
    case 'mts':
    case 'cts':
    case 'tsx':
      return 'typescript';
    case 'py':
    case 'pyw':
      return 'python';
    case 'rs':
      return 'rust';
    case 'json':
    case 'jsonc':
      return 'json';
    case 'html':
    case 'htm':
      return 'html';
    case 'css':
    case 'scss':
    case 'less':
      return 'css';
    case 'xml':
    case 'svg':
    case 'uvprojx':
    case 'uvoptx':
    case 'csproj':
      return 'xml';
    case 'sql':
      return 'sql';
    default:
      return 'plaintext';
  }
}

export function getLanguageLabel(lang: LanguageId): string {
  return LANGUAGE_OPTIONS.find((item) => item.id === lang)?.label ?? 'Plain Text';
}

export function getCodeMirrorLanguageExtension(lang: LanguageId): Extension {
  switch (lang) {
    case 'markdown':
      return markdown({ base: markdownLanguage, codeLanguages: languages });
    case 'c':
    case 'cpp':
      return cpp();
    case 'javascript':
      return javascript({ jsx: true });
    case 'typescript':
      return javascript({ jsx: true, typescript: true });
    case 'python':
      return python();
    case 'rust':
      return rust();
    case 'json':
      return json();
    case 'html':
      return html();
    case 'css':
      return css();
    case 'xml':
      return xml();
    case 'sql':
      return sql();
    case 'plaintext':
    default:
      return [];
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
