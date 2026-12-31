import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import {
  HighlightStyle,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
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
  setSearchQuery,
} from '@codemirror/search';
import { tags as t } from '@lezer/highlight';
import type { LanguageId, SearchState, ThemeMode } from '../types/editor';
import { getCodeMirrorLanguageExtension } from '../utils/language';

export interface CodeEditorHandle {
  scrollToLine: (line: number) => void;
  applySearch: (state: SearchState) => { current: number; total: number; error: string | null };
  findNextMatch: () => { current: number; total: number };
  findPrevMatch: () => { current: number; total: number };
  replaceCurrentMatch: (state: SearchState) => { current: number; total: number };
  replaceAllMatches: (state: SearchState) => { replaced: number; error: string | null };
  clearSearch: () => void;
  getScrollRatio: () => number;
  setScrollRatio: (ratio: number) => void;
  focus: () => void;
}

interface CodeEditorProps {
  value: string;
  language: LanguageId;
  theme: ThemeMode;
  wordWrap: boolean;
  readOnly: boolean;
  onChange: (value: string) => void;
  onCursorChange: (line: number, col: number, selectionLen: number) => void;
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

function createCmTheme(mode: ThemeMode) {
  const isDark = mode === 'dark';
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
          padding: '10px 0 40px',
        },
        '.cm-cursor, .cm-dropCursor': {
          borderLeftColor: 'var(--accent)',
          borderLeftWidth: '2px',
        },
        '.cm-gutters': {
          backgroundColor: 'var(--bg-sidebar)',
          color: 'var(--text-muted)',
          borderRight: '1px solid var(--border-subtle)',
          minWidth: '46px',
        },
        '.cm-activeLineGutter': {
          backgroundColor: 'var(--accent-soft)',
          color: 'var(--text-primary)',
        },
        '.cm-activeLine': {
          backgroundColor: isDark ? 'rgba(96, 165, 250, 0.06)' : 'rgba(37, 99, 235, 0.045)',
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

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(
  ({ value, language, theme, wordWrap, readOnly, onChange, onCursorChange, onScroll }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const langComp = useRef(new Compartment());
    const themeComp = useRef(new Compartment());
    const wrapComp = useRef(new Compartment());
    const readOnlyComp = useRef(new Compartment());
    const onChangeRef = useRef(onChange);
    const onCursorRef = useRef(onCursorChange);
    const onScrollRef = useRef(onScroll);
    const suppressExternalSyncRef = useRef(false);

    onChangeRef.current = onChange;
    onCursorRef.current = onCursorChange;
    onScrollRef.current = onScroll;

    useEffect(() => {
      const parent = containerRef.current;
      if (!parent) return;

      const state = EditorState.create({
        doc: value,
        extensions: [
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
            indentWithTab,
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...historyKeymap,
            ...foldKeymap,
          ]),
          langComp.current.of(getCodeMirrorLanguageExtension(language)),
          themeComp.current.of(createCmTheme(theme)),
          wrapComp.current.of(wordWrap ? EditorView.lineWrapping : []),
          readOnlyComp.current.of(EditorState.readOnly.of(readOnly)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !suppressExternalSyncRef.current) {
              onChangeRef.current(update.state.doc.toString());
            }
            if (update.selectionSet || update.docChanged) {
              const sel = update.state.selection.main;
              const line = update.state.doc.lineAt(sel.head);
              onCursorRef.current(line.number, sel.head - line.from + 1, sel.to - sel.from);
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
          }),
        ],
      });

      const view = new EditorView({ state, parent });
      viewRef.current = view;

      // Initial cursor telemetry
      const line = view.state.doc.lineAt(0);
      onCursorRef.current(line.number, 1, 0);

      return () => {
        view.destroy();
        viewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sync external content changes (e.g. tab switch, encoding reload, WYSIWYG edits)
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

    // Reconfigure language
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: langComp.current.reconfigure(getCodeMirrorLanguageExtension(language)),
      });
    }, [language]);

    // Reconfigure theme
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: themeComp.current.reconfigure(createCmTheme(theme)),
      });
    }, [theme]);

    // Reconfigure word wrap
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: wrapComp.current.reconfigure(wordWrap ? EditorView.lineWrapping : []),
      });
    }, [wordWrap]);

    // Reconfigure readOnly
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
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
          effects: EditorView.scrollIntoView(info.from, { y: 'start', yMargin: 40 }),
        });
        view.focus();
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
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: '' })) });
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
      focus() {
        viewRef.current?.focus();
      },
    }));

    return <div ref={containerRef} className="code-editor-wrapper" />;
  },
);

CodeEditor.displayName = 'CodeEditor';
