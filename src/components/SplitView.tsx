import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CodeEditor, type CodeEditorHandle } from './CodeEditor';
import type { LanguageId, MacroStep, SearchState, ThemeMode } from '../types/editor';
import { renderMarkdown } from '../utils/markdown';

export interface SplitViewHandle {
  code: () => CodeEditorHandle | null;
  scrollToHeadingIndex: (index: number, line: number) => void;
}

interface SplitViewProps {
  value: string;
  docPath: string | null;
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
  onToggleTaskLine: (lineNumber: number, checked: boolean) => void;
}

export const SplitView = forwardRef<SplitViewHandle, SplitViewProps>(
  (
    {
      value,
      docPath,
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
      onToggleTaskLine,
    },
    ref,
  ) => {
    const [ratio, setRatio] = useState(50);
    const [dragging, setDragging] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const codeRef = useRef<CodeEditorHandle>(null);
    const previewRef = useRef<HTMLDivElement>(null);
    const syncingFromRef = useRef<'code' | 'preview' | null>(null);
    const syncTimerRef = useRef<number | null>(null);

    const renderedHtml = useMemo(() => renderMarkdown(value, docPath), [value, docPath]);

    const releaseSyncSoon = () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        syncingFromRef.current = null;
      }, 70);
    };

    // Line-anchored scroll sync from CodeMirror -> Preview
    const handleCodeScroll = useCallback((scrollRatio: number) => {
      if (syncingFromRef.current === 'preview') return;
      const preview = previewRef.current;
      const code = codeRef.current;
      if (!preview || !code) return;
      syncingFromRef.current = 'code';

      const topLine = code.getTopVisibleLine();
      const blocks = preview.querySelectorAll<HTMLElement>('[data-line]');
      let best: HTMLElement | null = null;
      for (const el of Array.from(blocks)) {
        const ln = Number(el.dataset.line || '0');
        if (ln <= topLine) {
          best = el;
        } else {
          break;
        }
      }
      if (best) {
        const previewRect = preview.getBoundingClientRect();
        const elRect = best.getBoundingClientRect();
        preview.scrollTop += elRect.top - previewRect.top - 16;
      } else {
        const max = preview.scrollHeight - preview.clientHeight;
        if (max > 0) preview.scrollTop = scrollRatio * max;
      }
      releaseSyncSoon();
    }, []);

    // Line-anchored scroll sync from Preview -> CodeMirror
    const handlePreviewScroll = useCallback(() => {
      if (syncingFromRef.current === 'code') return;
      const preview = previewRef.current;
      const code = codeRef.current;
      if (!preview || !code) return;
      syncingFromRef.current = 'preview';

      const previewRect = preview.getBoundingClientRect();
      const blocks = preview.querySelectorAll<HTMLElement>('[data-line]');
      let targetLine = 0;
      for (const el of Array.from(blocks)) {
        const rect = el.getBoundingClientRect();
        if (rect.bottom >= previewRect.top + 12) {
          targetLine = Number(el.dataset.line || '0');
          break;
        }
      }
      if (targetLine > 0) {
        code.scrollToLineTop(targetLine);
      } else {
        const max = preview.scrollHeight - preview.clientHeight;
        code.setScrollRatio(max > 0 ? preview.scrollTop / max : 0);
      }
      releaseSyncSoon();
    }, []);

    const handlePreviewClick = useCallback(
      (e: React.MouseEvent<HTMLElement>) => {
        const target = e.target as HTMLElement;
        if (target.tagName === 'INPUT' && target.classList.contains('task-checkbox')) {
          const lineAttr = target.dataset.taskLine;
          const lineNum = lineAttr ? parseInt(lineAttr, 10) : 0;
          if (lineNum > 0) {
            onToggleTaskLine(lineNum, (target as HTMLInputElement).checked);
          }
        }
      },
      [onToggleTaskLine],
    );

    const startDrag = useCallback((e: React.MouseEvent) => {
      e.preventDefault();
      setDragging(true);
      const container = containerRef.current;
      if (!container) return;

      const onMove = (ev: MouseEvent) => {
        const rect = container.getBoundingClientRect();
        const pct = ((ev.clientX - rect.left) / rect.width) * 100;
        setRatio(Math.max(20, Math.min(80, pct)));
      };

      const onUp = () => {
        setDragging(false);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    }, []);

    useImperativeHandle(ref, () => ({
      code: () => codeRef.current,
      scrollToHeadingIndex(index: number, line: number) {
        codeRef.current?.scrollToLine(line);
        const target = previewRef.current?.querySelector(
          `[data-heading-index="${index}"]`,
        ) as HTMLElement | null;
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    }));

    return (
      <div ref={containerRef} className="split-view">
        <div className="split-pane" style={{ width: `${ratio}%` }}>
          <CodeEditor
            ref={codeRef}
            value={value}
            language={language}
            theme={theme}
            fontSize={fontSize}
            tabSize={tabSize}
            insertSpaces={insertSpaces}
            lineHeight={lineHeight}
            fontFamily={fontFamily}
            wordWrap={wordWrap}
            showWhitespace={showWhitespace}
            focusMode={focusMode}
            typewriterMode={typewriterMode}
            readOnly={readOnly}
            bookmarks={bookmarks}
            onChange={onChange}
            onCursorChange={onCursorChange}
            onBookmarksChange={onBookmarksChange}
            onPasteImage={onPasteImage}
            onRecordMacro={onRecordMacro}
            onScroll={handleCodeScroll}
          />
        </div>
        <div
          className={`split-divider${dragging ? ' dragging' : ''}`}
          onMouseDown={startDrag}
          title="拖动调整分栏比例"
        />
        <div
          ref={previewRef}
          className="split-pane split-preview-scroll"
          onScroll={handlePreviewScroll}
          onClick={handlePreviewClick}
        >
          <article
            className="markdown-preview"
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />
        </div>
      </div>
    );
  },
);

SplitView.displayName = 'SplitView';
export type { SearchState };
