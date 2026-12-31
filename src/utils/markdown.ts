import MarkdownIt from 'markdown-it';
import hljs from 'highlight.js';
import type { OutlineItem } from '../types/editor';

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

// Add GFM-style task list checkboxes cleanly inside list items
const defaultListItemOpen =
  md.renderer.rules.list_item_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.list_item_open = (tokens, idx, options, env, self) => {
  const inlineToken = tokens[idx + 2];
  if (inlineToken && inlineToken.type === 'inline' && inlineToken.children && inlineToken.children.length > 0) {
    const first = inlineToken.children[0];
    if (first.type === 'text') {
      const m = first.content.match(/^\[([ xX])\]\s+/);
      if (m) {
        const checked = m[1].toLowerCase() === 'x';
        first.content = first.content.slice(m[0].length);
        const checkbox = `<input type="checkbox" class="task-checkbox" disabled ${checked ? 'checked' : ''} /> `;
        const token = tokens[idx];
        token.attrJoin('class', 'task-list-item');
        return defaultListItemOpen(tokens, idx, options, env, self) + checkbox;
      }
    }
  }
  return defaultListItemOpen(tokens, idx, options, env, self);
};

// Annotate headings with line numbers and sequential heading index for Outline sync
const defaultHeadingOpen =
  md.renderer.rules.heading_open ||
  ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));

md.renderer.rules.heading_open = (tokens, idx, options, env: { headingIndex?: number }, self) => {
  const token = tokens[idx];
  const headingIdx = env.headingIndex ?? 0;
  env.headingIndex = headingIdx + 1;
  token.attrSet('data-heading-index', String(headingIdx));
  if (token.map && token.map.length > 0) {
    token.attrSet('data-line', String(token.map[0] + 1));
  }
  return defaultHeadingOpen(tokens, idx, options, env, self);
};

// Also attach data-line on common block elements for source-preview sync
for (const rule of ['paragraph_open', 'blockquote_open', 'table_open', 'bullet_list_open', 'ordered_list_open']) {
  const orig =
    md.renderer.rules[rule] ||
    ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules[rule] = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (token.map && token.map.length > 0) {
      token.attrSet('data-line', String(token.map[0] + 1));
    }
    return orig(tokens, idx, options, env, self);
  };
}

export function renderMarkdown(source: string): string {
  const env = { headingIndex: 0 };
  return md.render(source, env);
}

export function extractOutline(source: string): OutlineItem[] {
  const lines = source.split('\n');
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
          line: i + 1,
          slug: slugify(text) || `heading-${headingIndex}`,
          index: headingIndex,
        });
        headingIndex++;
      }
    }
  }

  return items;
}
