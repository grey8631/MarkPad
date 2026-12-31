import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CodeEditor, type CodeEditorHandle } from './CodeEditor';
import type { LanguageId, SearchState, ThemeMode } from '../types/editor';
import { renderMarkdown } from '../utils/markdown';

export interface SplitViewHandle {
  code: () => CodeEditorHandle | null;
  scrollToHeadingIndex: (index: number, line: number) => void;
}

interface SplitViewProps {
  value: string;
  language: LanguageId;
  theme: ThemeMode;
  wordWrap: boolean;
  readOnly: boolean;
  onChange: (value: string) => void;
  onCursorChange: (line: number, col: number, selectionLen: number) => void;
}

export const SplitView = forwardRef<SplitViewHandle, SplitViewProps>(
  ({ value, language, theme, wordWrap, readOnly, onChange, onCursorChange }, ref) => {
    const [ratio, setRatio] = useState(50);
    const [dragging, setDragging] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);
    const codeRef = useRef<CodeEditorHandle>(null);
    const previewRef = useRef<HTMLDivElement>(null);
    const syncingFromRef = useRef<'code' | 'preview' | null>(null);
    const syncTimerRef = useRef<number | null>(null);

    const renderedHtml = useMemo(() => renderMarkdown(value), [value]);

    const releaseSyncSoon = () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        syncingFromRef.current = null;
      }, 60);
    };

    const handleCodeScroll = useCallback((scrollRatio: number) => {
      if (syncingFromRef.current === 'preview') return;
      const preview = previewRef.current;
      if (!preview) return;
      syncingFromRef.current = 'code';
      const max = preview.scrollHeight - preview.clientHeight;
      if (max > 0) {
        preview.scrollTop = scrollRatio * max;
      }
      releaseSyncSoon();
    }, []);

    const handlePreviewScroll = useCallback(() => {
      if (syncingFromRef.current === 'code') return;
      const preview = previewRef.current;
      if (!preview || !codeRef.current) return;
      syncingFromRef.current = 'preview';
      const max = preview.scrollHeight - preview.clientHeight;
      const scrollRatio = max > 0 ? preview.scrollTop / max : 0;
      codeRef.current.setScrollRatio(scrollRatio);
      releaseSyncSoon();
    }, []);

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
            wordWrap={wordWrap}
            readOnly={readOnly}
            onChange={onChange}
            onCursorChange={onCursorChange}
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
