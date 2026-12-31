export function sortLines(text: string, direction: 'asc' | 'desc'): string {
  const lines = text.split('\n');
  lines.sort((a, b) => {
    const cmp = a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
    return direction === 'asc' ? cmp : -cmp;
  });
  return lines.join('\n');
}

export function deduplicateLines(text: string): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of text.split('\n')) {
    if (!seen.has(line)) {
      seen.add(line);
      out.push(line);
    }
  }
  return out.join('\n');
}

export function removeEmptyLines(text: string): string {
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .join('\n');
}

export function trimTrailingWhitespace(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n');
}

export function transformCase(text: string, mode: 'upper' | 'lower' | 'title'): string {
  if (mode === 'upper') return text.toUpperCase();
  if (mode === 'lower') return text.toLowerCase();
  return text.replace(/\b([a-zA-Z])/g, (ch) => ch.toUpperCase());
}

export function convertIndentToSpaces(text: string, tabSize: number): string {
  const spaces = ' '.repeat(Math.max(1, tabSize));
  return text
    .split('\n')
    .map((line) => line.replace(/^[ \t]+/, (lead) => lead.replace(/\t/g, spaces)))
    .join('\n');
}

export function convertIndentToTabs(text: string, tabSize: number): string {
  const n = Math.max(1, tabSize);
  const re = new RegExp(` {${n}}`, 'g');
  return text
    .split('\n')
    .map((line) => line.replace(/^[ \t]+/, (lead) => lead.replace(re, '\t')))
    .join('\n');
}

export interface DocumentStats {
  lines: number;
  nonEmptyLines: number;
  chars: number;
  charsNoSpaces: number;
  cjkChars: number;
  latinWords: number;
  readMinutes: number;
}

export function computeDocumentStats(text: string): DocumentStats {
  const linesArr = text ? text.split('\n') : [''];
  const lines = linesArr.length;
  const nonEmptyLines = linesArr.filter((l) => l.trim().length > 0).length;
  const chars = text.length;
  const charsNoSpaces = text.replace(/\s+/g, '').length;
  const cjkMatches = text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g);
  const cjkChars = cjkMatches ? cjkMatches.length : 0;
  const latinMatches = text.match(/[A-Za-z0-9_]+/g);
  const latinWords = latinMatches ? latinMatches.length : 0;
  const totalWords = cjkChars + latinWords;
  const readMinutes = Math.max(1, Math.ceil(totalWords / 300));
  return {
    lines,
    nonEmptyLines,
    chars,
    charsNoSpaces,
    cjkChars,
    latinWords,
    readMinutes,
  };
}
