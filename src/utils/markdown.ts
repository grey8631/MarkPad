import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js';
import { convertFileSrc } from '@tauri-apps/api/core';
import type { OutlineItem, ThemeMode } from '../types/editor';
import { isDarkTheme } from '../types/editor';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\u4e00-\u9fa5\s-]/g, '')
    .replace(/\s+/g, '-');
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function resolveLocalAbsPath(src: string, docPath: string | null): string | null {
  const trimmed = src.trim();
  if (!trimmed) return null;
  if (/^(https?:|data:|asset:|blob:|file:)/i.test(trimmed)) return null;
  // Already Windows absolute path
  if (/^[a-zA-Z]:[/\\]/.test(trimmed)) {
    return trimmed.replace(/\//g, '\\');
  }
  if (!docPath) return null;
  const sepIdx = Math.max(docPath.lastIndexOf('\\'), docPath.lastIndexOf('/'));
  if (sepIdx <= 0) return null;
  const baseDir = docPath.slice(0, sepIdx).replace(/\//g, '\\');
  const rel = decodeURIComponent(trimmed).replace(/\//g, '\\');
  const parts = `${baseDir}\\${rel}`.split('\\');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (resolved.length > 1) resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('\\');
}

export function resolveLocalImageSrc(src: string, docPath: string | null): string {
  const abs = resolveLocalAbsPath(src, docPath);
  if (!abs) return src;
  try {
    return convertFileSrc(abs);
  } catch {
    return src;
  }
}

export interface FrontMatterResult {
  entries: { key: string; value: string }[];
  body: string;
  lineOffset: number;
}

export function extractFrontMatter(source: string): FrontMatterResult {
  const match = source.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!match) {
    return { entries: [], body: source, lineOffset: 0 };
  }
  const yamlBlock = match[1];
  const entries: { key: string; value: string }[] = [];
  for (const line of yamlBlock.split('\n')) {
    const kv = line.match(/^\s*([^:#\s][^:]*?)\s*:\s*(.*)$/);
    if (kv) {
      entries.push({ key: kv[1].trim(), value: kv[2].trim() });
    }
  }
  if (entries.length === 0) {
    return { entries: [], body: source, lineOffset: 0 };
  }
  const lineOffset = match[0].split('\n').length - 1;
  return {
    entries,
    body: source.slice(match[0].length),
    lineOffset,
  };
}

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  highlight(str: string, lang: string): string {
    const cleanLang = (lang || '').trim().split(/\s+/)[0];
    if (cleanLang && hljs.getLanguage(cleanLang)) {
      try {
        const highlighted = hljs.highlight(str, { language: cleanLang, ignoreIllegals: true }).value;
        return `<pre class="hljs"><code class="language-${escapeHtml(cleanLang)}">${highlighted}</code></pre>`;
      } catch {
        // fall through
      }
    }
    return `<pre class="hljs"><code>${escapeHtml(str)}</code></pre>`;
  },
});

// Interactive GFM task list checkboxes with 1-based data-task-line
const defaultListItemOpen =
  md.renderer.rules.list_item_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.list_item_open = (tokens, idx, options, env: { lineOffset?: number }, self) => {
  const inlineToken = tokens[idx + 2];
  if (
    inlineToken &&
    inlineToken.type === 'inline' &&
    inlineToken.children &&
    inlineToken.children.length > 0
  ) {
    const first = inlineToken.children[0];
    if (first.type === 'text') {
      const m = first.content.match(/^\[([ xX])\]\s+/);
      if (m) {
        const checked = m[1].toLowerCase() === 'x';
        first.content = first.content.slice(m[0].length);
        const token = tokens[idx];
        const lineNum = token.map ? token.map[0] + 1 + (env.lineOffset ?? 0) : 0;
        const checkbox = `<input type="checkbox" class="task-checkbox" data-task-line="${lineNum}" ${checked ? 'checked' : ''} /> `;
        token.attrJoin('class', 'task-list-item');
        return defaultListItemOpen(tokens, idx, options, env, self) + checkbox;
      }
    }
  }
  return defaultListItemOpen(tokens, idx, options, env, self);
};

// Headings with data-line and data-heading-index
const defaultHeadingOpen =
  md.renderer.rules.heading_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.heading_open = (
  tokens,
  idx,
  options,
  env: { headingIndex?: number; lineOffset?: number },
  self,
) => {
  const token = tokens[idx];
  const headingIdx = env.headingIndex ?? 0;
  env.headingIndex = headingIdx + 1;
  token.attrSet('data-heading-index', String(headingIdx));
  if (token.map && token.map.length > 0) {
    token.attrSet('data-line', String(token.map[0] + 1 + (env.lineOffset ?? 0)));
  }
  return defaultHeadingOpen(tokens, idx, options, env, self);
};

// Block elements with data-line for line-anchored split scroll sync
for (const rule of ['paragraph_open', 'blockquote_open', 'table_open', 'bullet_list_open', 'ordered_list_open']) {
  const orig =
    md.renderer.rules[rule] ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules[rule] = (tokens, idx, options, env: { lineOffset?: number }, self) => {
    const token = tokens[idx];
    if (token.map && token.map.length > 0) {
      token.attrSet('data-line', String(token.map[0] + 1 + (env.lineOffset ?? 0)));
    }
    return orig(tokens, idx, options, env, self);
  };
}

// Local image src rewriting
const defaultImage =
  md.renderer.rules.image ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.image = (tokens, idx, options, env: { docPath?: string | null }, self) => {
  const token = tokens[idx];
  const src = token.attrGet('src');
  if (src) {
    token.attrSet('src', resolveLocalImageSrc(src, env.docPath ?? null));
  }
  return defaultImage(tokens, idx, options, env, self);
};

export function renderMarkdown(source: string, docPath: string | null = null): string {
  const { entries, body, lineOffset } = extractFrontMatter(source);
  const env = { headingIndex: 0, lineOffset, docPath };
  let fmHtml = '';
  if (entries.length > 0) {
    const rows = entries
      .map(
        (e) =>
          `<div class="md-fm-row"><span class="md-fm-key">${escapeHtml(e.key)}</span><span class="md-fm-val">${escapeHtml(e.value)}</span></div>`,
      )
      .join('');
    fmHtml = `<div class="md-frontmatter">${rows}</div>`;
  }
  return fmHtml + md.render(body, env);
}

export function extractOutline(source: string): OutlineItem[] {
  const { body, lineOffset } = extractFrontMatter(source);
  const lines = body.split('\n');
  const items: OutlineItem[] = [];
  let inFence = false;
  let fenceChar = '';
  let headingIndex = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const fenceMatch = raw.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
      } else if (marker === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      continue;
    }
    if (inFence) continue;

    const headingMatch = raw.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2]
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/[`*_~]/g, '')
        .trim();
      if (text) {
        items.push({
          level,
          text,
          line: i + 1 + lineOffset,
          slug: slugify(text) || `heading-${headingIndex}`,
          index: headingIndex,
        });
        headingIndex++;
      }
    }
  }

  return items;
}

function guessMime(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? 'png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'bmp') return 'image/bmp';
  return 'image/png';
}

export async function buildStandaloneHtml(
  title: string,
  source: string,
  docPath: string | null,
  theme: ThemeMode,
  readBase64: (absPath: string) => Promise<string | null>,
): Promise<string> {
  // Replace local markdown image references with base64 data URIs for offline sharing
  const imgRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
  const matches = Array.from(source.matchAll(imgRegex));
  let rewritten = source;
  for (const m of matches) {
    const rawUrl = m[2].trim().split(/\s+/)[0];
    const abs = resolveLocalAbsPath(rawUrl, docPath);
    if (abs) {
      const b64 = await readBase64(abs);
      if (b64) {
        const mime = guessMime(abs);
        rewritten = rewritten.replace(m[0], `![${m[1]}](data:${mime};base64,${b64})`);
      }
    }
  }

  const bodyHtml = renderMarkdown(rewritten, docPath);
  const dark = isDarkTheme(theme);
  const bg = dark ? '#14171d' : theme === 'sepia' ? '#fbf3e4' : '#ffffff';
  const fg = dark ? '#e5e9f0' : theme === 'sepia' ? '#3b2f24' : '#1f2937';
  const muted = dark ? '#9ca3af' : '#6b7280';
  const border = dark ? '#2b3240' : '#dde2ea';
  const codeBg = dark ? '#1e232d' : '#f3f5f8';
  const accent = dark ? '#60a5fa' : '#2563eb';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)}</title>
<style>
  body { margin: 0; padding: 40px 24px 80px; background: ${bg}; color: ${fg}; font-family: 'Segoe UI', 'Microsoft YaHei', system-ui, sans-serif; line-height: 1.78; font-size: 15px; }
  article { max-width: 840px; margin: 0 auto; }
  h1, h2, h3, h4 { font-weight: 700; line-height: 1.35; margin: 1.5em 0 0.65em; }
  h1 { font-size: 2em; padding-bottom: 0.3em; border-bottom: 1px solid ${border}; margin-top: 0; }
  h2 { font-size: 1.48em; padding-bottom: 0.24em; border-bottom: 1px solid ${border}; }
  a { color: ${accent}; text-decoration: none; }
  blockquote { margin: 1em 0; padding: 0.5em 1em; border-left: 4px solid ${accent}; background: ${codeBg}; color: ${muted}; border-radius: 0 6px 6px 0; }
  code { font-family: 'Cascadia Code', 'Consolas', monospace; font-size: 0.9em; background: ${codeBg}; border: 1px solid ${border}; border-radius: 4px; padding: 0.1em 0.35em; }
  pre.hljs { background: ${codeBg}; border: 1px solid ${border}; border-radius: 7px; padding: 14px 16px; overflow-x: auto; }
  pre.hljs code { background: transparent; border: none; padding: 0; }
  table { border-collapse: collapse; width: 100%; margin: 1em 0; }
  th, td { border: 1px solid ${border}; padding: 7px 12px; text-align: left; }
  th { background: ${codeBg}; }
  img { max-width: 100%; border-radius: 6px; }
  .md-frontmatter { border: 1px solid ${border}; background: ${codeBg}; border-radius: 7px; padding: 10px 14px; margin-bottom: 20px; font-size: 13px; }
  .md-fm-row { display: flex; gap: 10px; padding: 2px 0; }
  .md-fm-key { font-weight: 600; color: ${accent}; min-width: 90px; }
  li.task-list-item { list-style: none; margin-left: -1.3em; }
  .hljs-comment { color: #6b7280; font-style: italic; }
  .hljs-keyword { color: ${dark ? '#ff7b72' : '#b42318'}; font-weight: 600; }
  .hljs-string { color: ${dark ? '#a5d6ff' : '#067647'}; }
  .hljs-number { color: ${dark ? '#79c0ff' : '#175cd3'}; }
  .hljs-title { color: ${dark ? '#d2a8ff' : '#6941c6'}; }
  .hljs-type { color: ${dark ? '#ffa657' : '#b54708'}; }
</style>
</head>
<body>
<article>
${bodyHtml}
</article>
</body>
</html>`;
}
