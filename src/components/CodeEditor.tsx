import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import {
  Compartment,
  EditorState,
  RangeSet,
  RangeSetBuilder,
  StateEffect,
  StateField,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  GutterMarker,
  drawSelection,
  gutter,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightWhitespace,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';
import {
  defaultKeymap,
  deleteLine,
  history,
  historyKeymap,
  indentWithTab,
  moveLineDown,
  moveLineUp,
  redo,
  selectAll,
  toggleComment,
  undo,
} from '@codemirror/commands';
import {
  HighlightStyle,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import {
  SearchQuery,
  findNext,
  findPrevious,
  getSearchQuery,
  highlightSelectionMatches,
  replaceAll,
  replaceNext,
  search,
  selectNextOccurrence,
  selectSelectionMatches,
  setSearchQuery,
} from '@codemirror/search';
import { tags as t } from '@lezer/highlight';
import {
  isDarkTheme,
  type LanguageId,
  type MacroStep,
  type MarkdownFormatKind,
  type SearchState,
  type ThemeMode,
} from '../types/editor';
import { getCodeMirrorLanguageExtension } from '../utils/language';

export interface CodeEditorHandle {
  scrollToLine: (line: number) => void;
  scrollToLineTop: (line: number) => void;
  getTopVisibleLine: () => number;
  applySearch: (state: SearchState) => { current: number; total: number; error: string | null };
  findNextMatch: () => { current: number; total: number };
  findPrevMatch: () => { current: number; total: number };
  replaceCurrentMatch: (state: SearchState) => { current: number; total: number };
  replaceAllMatches: (state: SearchState) => { replaced: number; error: string | null };
  clearSearch: () => void;
  getScrollRatio: () => number;
  setScrollRatio: (ratio: number) => void;
  getLineCount: () => number;
  focus: () => void;
  undoEdit: () => void;
  redoEdit: () => void;
  selectAllText: () => void;
  duplicateSelectionOrLine: () => void;
  deleteCurrentLine: () => void;
  moveCurrentLineUp: () => void;
  moveCurrentLineDown: () => void;
  toggleLineComment: () => void;
  toggleBookmarkAtCursor: () => void;
  jumpNextBookmark: () => number | null;
  jumpPrevBookmark: () => number | null;
  clearBookmarks: () => void;
  transformText: (fn: (text: string) => string, lineMode?: boolean) => void;
  selectNextWord: () => void;
  selectAllOccurrences: () => void;
  insertMarkdownFormat: (kind: MarkdownFormatKind) => void;
  insertRawText: (text: string) => void;
  replayMacroSteps: (steps: MacroStep[], transformFns: Record<string, (s: string) => string>) => void;
}

interface CodeEditorProps {
  value: string;
  language: LanguageId;
  theme: ThemeMode;
  fontSize: number;
  tabSize: number;
  insertSpaces: boolean;
  lineHeight: number;
  fontFamily: string;
  wordWrap: boolean;
  showWhitespace: boolean;
  focusMode: boolean;
  typewriterMode: boolean;
  readOnly: boolean;
  bookmarks: number[];
  onChange: (value: string) => void;
  onCursorChange: (line: number, col: number, selectionLen: number) => void;
  onBookmarksChange: (lines: number[]) => void;
  onPasteImage?: (base64: string, ext: string) => Promise<string | null>;
  onRecordMacro?: (step: MacroStep) => void;
  onScroll?: (ratio: number) => void;
}

const lightHighlight = HighlightStyle.define([
  { tag: t.keyword, color: '#b42318', fontWeight: '600' },
  { tag: [t.name, t.deleted, t.character, t.propertyName, t.macroName], color: '#1f2937' },
  { tag: [t.function(t.variableName), t.labelName], color: '#6941c6' },
  { tag: [t.color, t.constant(t.name), t.standard(t.name)], color: '#175cd3' },
  { tag: [t.definition(t.name), t.separator], color: '#1f2937' },
  { tag: [t.typeName, t.className, t.number, t.changed, t.annotation, t.modifier, t.self, t.namespace], color: '#b54708' },
  { tag: [t.operator, t.operatorKeyword, t.url, t.escape, t.regexp, t.link, t.special(t.string)], color: '#0e7490' },
  { tag: [t.meta, t.comment], color: '#6b7280', fontStyle: 'italic' },
  { tag: t.strong, fontWeight: 'bold' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.link, color: '#2563eb', textDecoration: 'underline' },
  { tag: t.heading, fontWeight: 'bold', color: '#1e40af' },
  { tag: [t.atom, t.bool, t.special(t.variableName)], color: '#175cd3' },
  { tag: [t.processingInstruction, t.string, t.inserted], color: '#067647' },
  { tag: t.invalid, color: '#dc2626' },
]);

const darkHighlight = HighlightStyle.define([
  { tag: t.keyword, color: '#ff7b72', fontWeight: '600' },
  { tag: [t.name, t.deleted, t.character, t.propertyName, t.macroName], color: '#e5e9f0' },
  { tag: [t.function(t.variableName), t.labelName], color: '#d2a8ff' },
  { tag: [t.color, t.constant(t.name), t.standard(t.name)], color: '#79c0ff' },
  { tag: [t.definition(t.name), t.separator], color: '#e5e9f0' },
  { tag: [t.typeName, t.className, t.number, t.changed, t.annotation, t.modifier, t.self, t.namespace], color: '#ffa657' },
  { tag: [t.operator, t.operatorKeyword, t.url, t.escape, t.regexp, t.link, t.special(t.string)], color: '#79c0ff' },
  { tag: [t.meta, t.comment], color: '#7f8ca3', fontStyle: 'italic' },
  { tag: t.strong, fontWeight: 'bold' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.link, color: '#60a5fa', textDecoration: 'underline' },
  { tag: t.heading, fontWeight: 'bold', color: '#93c5fd' },
  { tag: [t.atom, t.bool, t.special(t.variableName)], color: '#79c0ff' },
  { tag: [t.processingInstruction, t.string, t.inserted], color: '#a5d6ff' },
  { tag: t.invalid, color: '#f87171' },
]);

class BookmarkMarker extends GutterMarker {
  toDOM() {
    const el = document.createElement('span');
    el.className = 'cm-bookmark-dot';
    el.title = '书签（点击移除）';
    return el;
  }
}

const bookmarkMarker = new BookmarkMarker();
const bookmarkedLineDeco = Decoration.line({ class: 'cm-bookmarked-line' });
const setBookmarksEffect = StateEffect.define<number[]>();

function buildBookmarkSets(doc: EditorState['doc'], lines: number[]) {
  const uniqueSorted = Array.from(new Set(lines))
    .filter((l) => l >= 1 && l <= doc.lines)
    .sort((a, b) => a - b);
  const markerBuilder = new RangeSetBuilder<GutterMarker>();
  const decoBuilder = new RangeSetBuilder<Decoration>();
  for (const lineNum of uniqueSorted) {
    const line = doc.line(lineNum);
    markerBuilder.add(line.from, line.from, bookmarkMarker);
    decoBuilder.add(line.from, line.from, bookmarkedLineDeco);
  }
  return {
    lines: uniqueSorted,
    markers: markerBuilder.finish(),
    decorations: decoBuilder.finish(),
  };
}

const bookmarkField = StateField.define<{
  lines: number[];
  markers: RangeSet<GutterMarker>;
  decorations: RangeSet<Decoration>;
}>({
  create() {
    return {
      lines: [],
      markers: RangeSet.empty,
      decorations: Decoration.none,
    };
  },
  update(value, tr) {
    let changed = false;
    let nextLines = value.lines;
    for (const e of tr.effects) {
      if (e.is(setBookmarksEffect)) {
        nextLines = e.value;
        changed = true;
      }
    }
    if (changed || tr.docChanged) {
      if (changed) {
        return buildBookmarkSets(tr.state.doc, nextLines);
      }
      const mapped = value.markers.map(tr.changes);
      const updatedLines: number[] = [];
      const iter = mapped.iter();
      while (iter.value) {
        updatedLines.push(tr.state.doc.lineAt(iter.from).number);
        iter.next();
      }
      return buildBookmarkSets(tr.state.doc, updatedLines);
    }
    return value;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.decorations),
});

function createCmTheme(mode: ThemeMode) {
  const isDark = isDarkTheme(mode);
  return [
    EditorView.theme(
      {
        '&': {
          backgroundColor: 'var(--bg-editor)',
          color: 'var(--text-primary)',
          height: '100%',
        },
        '.cm-content': {
          caretColor: 'var(--accent)',
          padding: '10px 0 80px',
        },
        '.cm-cursor, .cm-dropCursor': {
          borderLeftColor: 'var(--accent)',
          borderLeftWidth: '2px',
        },
        '.cm-gutters': {
          backgroundColor: 'var(--bg-sidebar)',
          color: 'var(--text-muted)',
          borderRight: '1px solid var(--border-subtle)',
          minWidth: '58px',
        },
        '.cm-activeLineGutter': {
          backgroundColor: 'var(--accent-soft)',
          color: 'var(--text-primary)',
        },
        '.cm-activeLine': {
          backgroundColor: isDark ? 'rgba(96, 165, 250, 0.08)' : 'rgba(37, 99, 235, 0.055)',
        },
        '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
          backgroundColor: isDark ? 'rgba(96, 165, 250, 0.28)' : 'rgba(37, 99, 235, 0.18)',
        },
        '.cm-searchMatch': {
          backgroundColor: isDark ? 'rgba(251, 191, 36, 0.28)' : 'rgba(250, 204, 21, 0.38)',
          borderRadius: '2px',
        },
        '.cm-searchMatch.cm-searchMatch-selected': {
          backgroundColor: isDark ? 'rgba(249, 115, 22, 0.55)' : 'rgba(249, 115, 22, 0.42)',
          outline: `1px solid ${isDark ? '#fb923c' : '#ea580c'}`,
        },
        '.cm-matchingBracket, .cm-nonmatchingBracket': {
          backgroundColor: isDark ? 'rgba(96, 165, 250, 0.26)' : 'rgba(37, 99, 235, 0.16)',
          outline: '1px solid var(--accent)',
        },
        '.cm-highlightSpace': {
          backgroundImage: isDark
            ? 'radial-gradient(circle at 50% 50%, rgba(163, 175, 192, 0.42) 1px, transparent 1.5px)'
            : 'radial-gradient(circle at 50% 50%, rgba(100, 116, 139, 0.38) 1px, transparent 1.5px)',
        },
        '.cm-highlightTab': {
          opacity: '0.55',
        },
      },
      { dark: isDark },
    ),
    syntaxHighlighting(isDark ? darkHighlight : lightHighlight),
  ];
}

function buildSearchQuery(s: SearchState): { query: SearchQuery | null; error: string | null } {
  if (!s.query) {
    return { query: new SearchQuery({ search: '' }), error: null };
  }
  if (s.isRegex) {
    try {
      new RegExp(s.query, s.caseSensitive ? 'g' : 'gi');
    } catch (e) {
      return { query: null, error: (e as Error).message };
    }
  }
  const query = new SearchQuery({
    search: s.query,
    replace: s.replaceText,
    caseSensitive: s.caseSensitive,
    regexp: s.isRegex,
    wholeWord: s.wholeWord,
  });
  return { query, error: null };
}

function countMatches(view: EditorView): { current: number; total: number } {
  const q = getSearchQuery(view.state);
  if (!q.valid || !q.search) return { current: 0, total: 0 };

  const selFrom = view.state.selection.main.from;
  const selTo = view.state.selection.main.to;
  let total = 0;
  let current = 0;
  const maxScan = 5000;

  try {
    const cursor = q.getCursor(view.state.doc);
    let step = cursor.next();
    while (!step.done && total < maxScan) {
      total++;
      if (current === 0 && step.value.from >= selFrom && (step.value.to <= selTo || step.value.from === selFrom)) {
        current = total;
      }
      step = cursor.next();
    }
  } catch {
    return { current: 0, total: 0 };
  }
  return { current, total };
}

function duplicateLineOrSelection(view: EditorView): boolean {
  if (view.state.readOnly) return false;
  const sel = view.state.selection.main;
  if (sel.empty) {
    const line = view.state.doc.lineAt(sel.head);
    const insertText = `\n${line.text}`;
    view.dispatch({
      changes: { from: line.to, insert: insertText },
      selection: { anchor: line.to + 1 + (sel.head - line.from) },
    });
  } else {
    const text = view.state.doc.sliceString(sel.from, sel.to);
    view.dispatch({
      changes: { from: sel.to, insert: text },
      selection: { anchor: sel.to, head: sel.to + text.length },
    });
  }
  return true;
}

function applyMarkdownFormatToView(view: EditorView, kind: MarkdownFormatKind) {
  if (view.state.readOnly) return;
  const sel = view.state.selection.main;
  const selected = view.state.doc.sliceString(sel.from, sel.to);

  const wrap = (prefix: string, suffix: string, placeholder: string) => {
    const body = selected || placeholder;
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: `${prefix}${body}${suffix}` },
      selection: { anchor: sel.from + prefix.length, head: sel.from + prefix.length + body.length },
    });
  };

  const prefixLine = (prefix: string) => {
    const line = view.state.doc.lineAt(sel.from);
    if (line.text.startsWith(prefix)) {
      view.dispatch({ changes: { from: line.from, to: line.from + prefix.length, insert: '' } });
    } else {
      view.dispatch({ changes: { from: line.from, insert: prefix } });
    }
  };

  switch (kind) {
    case 'h1':
      prefixLine('# ');
      break;
    case 'h2':
      prefixLine('## ');
      break;
    case 'h3':
      prefixLine('### ');
      break;
    case 'bold':
      wrap('**', '**', '加粗文本');
      break;
    case 'italic':
      wrap('*', '*', '斜体文本');
      break;
    case 'strike':
      wrap('~~', '~~', '删除线文本');
      break;
    case 'code':
      wrap('`', '`', 'code');
      break;
    case 'codeblock':
      wrap('```\n', '\n```', '// 在此输入代码');
      break;
    case 'quote':
      prefixLine('> ');
      break;
    case 'ul':
      prefixLine('- ');
      break;
    case 'task':
      prefixLine('- [ ] ');
      break;
    case 'link':
      wrap('[', '](https://)', selected || '链接标题');
      break;
    case 'table': {
      const tpl = '\n| 列 1 | 列 2 | 列 3 |\n| :--- | :--- | :--- |\n| 内容 | 内容 | 内容 |\n';
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: tpl },
        selection: { anchor: sel.from + tpl.length },
      });
      break;
    }
    case 'hr': {
      const tpl = '\n---\n';
      view.dispatch({
        changes: { from: sel.from, to: sel.to, insert: tpl },
        selection: { anchor: sel.from + tpl.length },
      });
      break;
    }
  }
  view.focus();
}

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(
  (
    {
      value,
      language,
      theme,
      fontSize,
      tabSize,
      insertSpaces,
      lineHeight,
      fontFamily,
      wordWrap,
      showWhitespace,
      focusMode,
      typewriterMode,
      readOnly,
      bookmarks,
      onChange,
      onCursorChange,
      onBookmarksChange,
      onPasteImage,
      onRecordMacro,
      onScroll,
    },
    ref,
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const langComp = useRef(new Compartment());
    const themeComp = useRef(new Compartment());
    const typoComp = useRef(new Compartment());
    const indentComp = useRef(new Compartment());
    const wrapComp = useRef(new Compartment());
    const whitespaceComp = useRef(new Compartment());
    const readOnlyComp = useRef(new Compartment());

    const onChangeRef = useRef(onChange);
    const onCursorRef = useRef(onCursorChange);
    const onBookmarksRef = useRef(onBookmarksChange);
    const onPasteImageRef = useRef(onPasteImage);
    const onRecordMacroRef = useRef(onRecordMacro);
    const onScrollRef = useRef(onScroll);
    const typewriterRef = useRef(typewriterMode);
    const suppressExternalSyncRef = useRef(false);

    onChangeRef.current = onChange;
    onCursorRef.current = onCursorChange;
    onBookmarksRef.current = onBookmarksChange;
    onPasteImageRef.current = onPasteImage;
    onRecordMacroRef.current = onRecordMacro;
    onScrollRef.current = onScroll;
    typewriterRef.current = typewriterMode;

    const toggleBookmarkLine = (view: EditorView, lineNum: number) => {
      const cur = view.state.field(bookmarkField).lines;
      const exists = cur.includes(lineNum);
      const next = exists ? cur.filter((l) => l !== lineNum) : [...cur, lineNum].sort((a, b) => a - b);
      view.dispatch({ effects: setBookmarksEffect.of(next) });
      onBookmarksRef.current(next);
    };

    const typoTheme = (fs: number, lh: number, ff: string) =>
      EditorView.theme({
        '&': { fontSize: `${fs}px`, fontFamily: ff },
        '.cm-content, .cm-scroller': { fontFamily: ff, lineHeight: String(lh) },
      });

    useEffect(() => {
      const parent = containerRef.current;
      if (!parent) return;

      const bookmarkGutterExt = gutter({
        class: 'cm-bookmark-gutter',
        markers: (v) => v.state.field(bookmarkField).markers,
        initialSpacer: () => bookmarkMarker,
        domEventHandlers: {
          mousedown(view, line) {
            const lineNum = view.state.doc.lineAt(line.from).number;
            toggleBookmarkLine(view, lineNum);
            return true;
          },
        },
      });

      const state = EditorState.create({
        doc: value,
        extensions: [
          bookmarkField,
          bookmarkGutterExt,
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightActiveLine(),
          foldGutter(),
          bracketMatching(),
          closeBrackets(),
          indentOnInput(),
          history(),
          drawSelection(),
          rectangularSelection(),
          highlightSelectionMatches(),
          search({ top: true }),
          keymap.of([
            {
              key: 'Mod-d',
              run: (v) => {
                const ok = duplicateLineOrSelection(v);
                if (ok) onRecordMacroRef.current?.({ type: 'duplicateLine' });
                return ok;
              },
              preventDefault: true,
            },
            {
              key: 'Mod-Shift-k',
              run: (v) => {
                if (v.state.readOnly) return false;
                const ok = deleteLine(v);
                if (ok) onRecordMacroRef.current?.({ type: 'deleteLine' });
                return ok;
              },
              preventDefault: true,
            },
            {
              key: 'Mod-q',
              run: (v) => {
                if (v.state.readOnly) return false;
                const ok = toggleComment(v);
                if (ok) onRecordMacroRef.current?.({ type: 'toggleComment' });
                return ok;
              },
              preventDefault: true,
            },
            {
              key: 'Mod-F2',
              run: (v) => {
                const ln = v.state.doc.lineAt(v.state.selection.main.head).number;
                toggleBookmarkLine(v, ln);
                return true;
              },
              preventDefault: true,
            },
            {
              key: 'Alt-j',
              run: selectNextOccurrence,
              preventDefault: true,
            },
            {
              key: 'Mod-Shift-l',
              run: selectSelectionMatches,
              preventDefault: true,
            },
            {
              key: 'Alt-ArrowUp',
              run: (v) => {
                if (v.state.readOnly) return false;
                const ok = moveLineUp(v);
                if (ok) onRecordMacroRef.current?.({ type: 'moveLineUp' });
                return ok;
              },
            },
            {
              key: 'Alt-ArrowDown',
              run: (v) => {
                if (v.state.readOnly) return false;
                const ok = moveLineDown(v);
                if (ok) onRecordMacroRef.current?.({ type: 'moveLineDown' });
                return ok;
              },
            },
            indentWithTab,
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...historyKeymap,
            ...foldKeymap,
          ]),
          langComp.current.of(getCodeMirrorLanguageExtension(language)),
          themeComp.current.of(createCmTheme(theme)),
          typoComp.current.of(typoTheme(fontSize, lineHeight, fontFamily)),
          indentComp.current.of([
            EditorState.tabSize.of(tabSize),
            indentUnit.of(insertSpaces ? ' '.repeat(tabSize) : '\t'),
          ]),
          wrapComp.current.of(wordWrap ? EditorView.lineWrapping : []),
          whitespaceComp.current.of(showWhitespace ? highlightWhitespace() : []),
          readOnlyComp.current.of(EditorState.readOnly.of(readOnly)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !suppressExternalSyncRef.current) {
              onChangeRef.current(update.state.doc.toString());
              const prevBm = update.startState.field(bookmarkField).lines;
              const nextBm = update.state.field(bookmarkField).lines;
              if (prevBm.join(',') !== nextBm.join(',')) {
                onBookmarksRef.current(nextBm);
              }
            }
            if (update.selectionSet || update.docChanged) {
              const sel = update.state.selection.main;
              const line = update.state.doc.lineAt(sel.head);
              onCursorRef.current(line.number, sel.head - line.from + 1, sel.to - sel.from);
              if (typewriterRef.current && update.view.hasFocus) {
                update.view.dispatch({
                  effects: EditorView.scrollIntoView(sel.head, { y: 'center' }),
                });
              }
            }
          }),
          EditorView.domEventHandlers({
            scroll: (_event, view) => {
              if (!onScrollRef.current) return;
              const el = view.scrollDOM;
              const maxScroll = el.scrollHeight - el.clientHeight;
              if (maxScroll > 0) {
                onScrollRef.current(el.scrollTop / maxScroll);
              }
            },
            paste: (event, view) => {
              if (!onPasteImageRef.current || view.state.readOnly) return false;
              const items = event.clipboardData?.items;
              if (!items) return false;
              for (const item of Array.from(items)) {
                if (item.type.startsWith('image/')) {
                  const file = item.getAsFile();
                  if (!file) continue;
                  event.preventDefault();
                  const ext = item.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
                  const reader = new FileReader();
                  reader.onload = async () => {
                    const dataUrl = String(reader.result || '');
                    const relPath = await onPasteImageRef.current?.(dataUrl, ext);
                    if (relPath) {
                      const mdImg = `![](${relPath})`;
                      const sel = view.state.selection.main;
                      view.dispatch({
                        changes: { from: sel.from, to: sel.to, insert: mdImg },
                        selection: { anchor: sel.from + mdImg.length },
                      });
                    }
                  };
                  reader.readAsDataURL(file);
                  return true;
                }
              }
              return false;
            },
          }),
        ],
      });

      const view = new EditorView({ state, parent });
      viewRef.current = view;

      if (bookmarks.length > 0) {
        view.dispatch({ effects: setBookmarksEffect.of(bookmarks) });
      }

      const line = view.state.doc.lineAt(0);
      onCursorRef.current(line.number, 1, 0);

      return () => {
        view.destroy();
        viewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const current = view.state.doc.toString();
      if (current !== value) {
        suppressExternalSyncRef.current = true;
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
        });
        suppressExternalSyncRef.current = false;
      }
    }, [value]);

    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const cur = view.state.field(bookmarkField).lines;
      if (cur.join(',') !== bookmarks.join(',')) {
        view.dispatch({ effects: setBookmarksEffect.of(bookmarks) });
      }
    }, [bookmarks]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: langComp.current.reconfigure(getCodeMirrorLanguageExtension(language)),
      });
    }, [language]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: themeComp.current.reconfigure(createCmTheme(theme)),
      });
    }, [theme]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: typoComp.current.reconfigure(typoTheme(fontSize, lineHeight, fontFamily)),
      });
    }, [fontSize, lineHeight, fontFamily]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: indentComp.current.reconfigure([
          EditorState.tabSize.of(tabSize),
          indentUnit.of(insertSpaces ? ' '.repeat(tabSize) : '\t'),
        ]),
      });
    }, [tabSize, insertSpaces]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: wrapComp.current.reconfigure(wordWrap ? EditorView.lineWrapping : []),
      });
    }, [wordWrap]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: whitespaceComp.current.reconfigure(showWhitespace ? highlightWhitespace() : []),
      });
    }, [showWhitespace]);

    useEffect(() => {
      viewRef.current?.dispatch({
        effects: readOnlyComp.current.reconfigure(EditorState.readOnly.of(readOnly)),
      });
    }, [readOnly]);

    useImperativeHandle(ref, () => ({
      scrollToLine(line: number) {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(line, view.state.doc.lines));
        const info = view.state.doc.line(clamped);
        view.dispatch({
          selection: { anchor: info.from },
          effects: EditorView.scrollIntoView(info.from, { y: 'center' }),
        });
        view.focus();
      },
      scrollToLineTop(line: number) {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(line, view.state.doc.lines));
        const info = view.state.doc.line(clamped);
        const block = view.lineBlockAt(info.from);
        view.scrollDOM.scrollTop = block.top;
      },
      getTopVisibleLine() {
        const view = viewRef.current;
        if (!view) return 1;
        const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop + 4);
        return view.state.doc.lineAt(block.from).number;
      },
      applySearch(s: SearchState) {
        const view = viewRef.current;
        if (!view) return { current: 0, total: 0, error: null };
        const { query, error } = buildSearchQuery(s);
        if (error || !query) return { current: 0, total: 0, error };
        view.dispatch({ effects: setSearchQuery.of(query) });
        const stats = countMatches(view);
        return { ...stats, error: null };
      },
      findNextMatch() {
        const view = viewRef.current;
        if (!view) return { current: 0, total: 0 };
        findNext(view);
        return countMatches(view);
      },
      findPrevMatch() {
        const view = viewRef.current;
        if (!view) return { current: 0, total: 0 };
        findPrevious(view);
        return countMatches(view);
      },
      replaceCurrentMatch(s: SearchState) {
        const view = viewRef.current;
        if (!view) return { current: 0, total: 0 };
        const { query } = buildSearchQuery(s);
        if (query) {
          view.dispatch({ effects: setSearchQuery.of(query) });
          replaceNext(view);
        }
        return countMatches(view);
      },
      replaceAllMatches(s: SearchState) {
        const view = viewRef.current;
        if (!view) return { replaced: 0, error: null };
        const { query, error } = buildSearchQuery(s);
        if (error || !query) return { replaced: 0, error };
        view.dispatch({ effects: setSearchQuery.of(query) });
        const before = countMatches(view).total;
        replaceAll(view);
        return { replaced: before, error: null };
      },
      clearSearch() {
        viewRef.current?.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: '' })) });
      },
      getScrollRatio() {
        const view = viewRef.current;
        if (!view) return 0;
        const el = view.scrollDOM;
        const max = el.scrollHeight - el.clientHeight;
        return max > 0 ? el.scrollTop / max : 0;
      },
      setScrollRatio(ratio: number) {
        const view = viewRef.current;
        if (!view) return;
        const el = view.scrollDOM;
        const max = el.scrollHeight - el.clientHeight;
        if (max > 0) {
          el.scrollTop = Math.max(0, Math.min(1, ratio)) * max;
        }
      },
      getLineCount() {
        return viewRef.current?.state.doc.lines ?? 1;
      },
      focus() {
        viewRef.current?.focus();
      },
      undoEdit() {
        const view = viewRef.current;
        if (view) undo(view);
      },
      redoEdit() {
        const view = viewRef.current;
        if (view) redo(view);
      },
      selectAllText() {
        const view = viewRef.current;
        if (view) {
          selectAll(view);
          view.focus();
        }
      },
      duplicateSelectionOrLine() {
        const view = viewRef.current;
        if (view) duplicateLineOrSelection(view);
      },
      deleteCurrentLine() {
        const view = viewRef.current;
        if (view && !view.state.readOnly) deleteLine(view);
      },
      moveCurrentLineUp() {
        const view = viewRef.current;
        if (view && !view.state.readOnly) moveLineUp(view);
      },
      moveCurrentLineDown() {
        const view = viewRef.current;
        if (view && !view.state.readOnly) moveLineDown(view);
      },
      toggleLineComment() {
        const view = viewRef.current;
        if (view && !view.state.readOnly) toggleComment(view);
      },
      toggleBookmarkAtCursor() {
        const view = viewRef.current;
        if (!view) return;
        const ln = view.state.doc.lineAt(view.state.selection.main.head).number;
        toggleBookmarkLine(view, ln);
      },
      jumpNextBookmark() {
        const view = viewRef.current;
        if (!view) return null;
        const lines = view.state.field(bookmarkField).lines;
        if (lines.length === 0) return null;
        const cur = view.state.doc.lineAt(view.state.selection.main.head).number;
        const target = lines.find((l) => l > cur) ?? lines[0];
        const info = view.state.doc.line(Math.min(target, view.state.doc.lines));
        view.dispatch({
          selection: { anchor: info.from },
          effects: EditorView.scrollIntoView(info.from, { y: 'center' }),
        });
        view.focus();
        return target;
      },
      jumpPrevBookmark() {
        const view = viewRef.current;
        if (!view) return null;
        const lines = view.state.field(bookmarkField).lines;
        if (lines.length === 0) return null;
        const cur = view.state.doc.lineAt(view.state.selection.main.head).number;
        const reversed = [...lines].reverse();
        const target = reversed.find((l) => l < cur) ?? lines[lines.length - 1];
        const info = view.state.doc.line(Math.min(target, view.state.doc.lines));
        view.dispatch({
          selection: { anchor: info.from },
          effects: EditorView.scrollIntoView(info.from, { y: 'center' }),
        });
        view.focus();
        return target;
      },
      clearBookmarks() {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({ effects: setBookmarksEffect.of([]) });
        onBookmarksRef.current([]);
      },
      transformText(fn: (text: string) => string, lineMode = false) {
        const view = viewRef.current;
        if (!view || view.state.readOnly) return;
        const sel = view.state.selection.main;
        let from = 0;
        let to = view.state.doc.length;
        if (!sel.empty) {
          if (lineMode) {
            from = view.state.doc.lineAt(sel.from).from;
            to = view.state.doc.lineAt(sel.to).to;
          } else {
            from = sel.from;
            to = sel.to;
          }
        }
        const original = view.state.doc.sliceString(from, to);
        const transformed = fn(original);
        if (transformed !== original) {
          view.dispatch({
            changes: { from, to, insert: transformed },
            selection: sel.empty
              ? { anchor: Math.min(sel.head, transformed.length) }
              : { anchor: from, head: from + transformed.length },
          });
        }
        view.focus();
      },
      selectNextWord() {
        const view = viewRef.current;
        if (view) {
          selectNextOccurrence(view);
          view.focus();
        }
      },
      selectAllOccurrences() {
        const view = viewRef.current;
        if (view) {
          selectSelectionMatches(view);
          view.focus();
        }
      },
      insertMarkdownFormat(kind: MarkdownFormatKind) {
        const view = viewRef.current;
        if (view) applyMarkdownFormatToView(view, kind);
      },
      insertRawText(text: string) {
        const view = viewRef.current;
        if (!view || view.state.readOnly) return;
        const sel = view.state.selection.main;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: text },
          selection: { anchor: sel.from + text.length },
        });
        view.focus();
      },
      replayMacroSteps(steps: MacroStep[], transformFns: Record<string, (s: string) => string>) {
        const view = viewRef.current;
        if (!view || view.state.readOnly) return;
        for (const step of steps) {
          switch (step.type) {
            case 'duplicateLine':
              duplicateLineOrSelection(view);
              break;
            case 'deleteLine':
              deleteLine(view);
              break;
            case 'moveLineUp':
              moveLineUp(view);
              break;
            case 'moveLineDown':
              moveLineDown(view);
              break;
            case 'toggleComment':
              toggleComment(view);
              break;
            case 'insertText': {
              const sel = view.state.selection.main;
              view.dispatch({
                changes: { from: sel.from, to: sel.to, insert: step.text },
                selection: { anchor: sel.from + step.text.length },
              });
              break;
            }
            case 'mdFormat':
              applyMarkdownFormatToView(view, step.kind);
              break;
            default: {
              const fn = transformFns[step.type];
              if (fn) {
                const sel = view.state.selection.main;
                const from = sel.empty ? 0 : view.state.doc.lineAt(sel.from).from;
                const to = sel.empty ? view.state.doc.length : view.state.doc.lineAt(sel.to).to;
                const orig = view.state.doc.sliceString(from, to);
                const next = fn(orig);
                if (next !== orig) {
                  view.dispatch({ changes: { from, to, insert: next } });
                }
              }
            }
          }
        }
      },
    }));

    return (
      <div
        ref={containerRef}
        className={`code-editor-wrapper${focusMode ? ' focus-mode' : ''}`}
      />
    );
  },
);

CodeEditor.displayName = 'CodeEditor';
