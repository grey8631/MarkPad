import { useEffect, useRef } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Search,
  X,
} from 'lucide-react';
import type { LargeFileMatch, SearchState } from '../types/editor';

interface FindReplaceBarProps {
  open: boolean;
  showReplace: boolean;
  searchState: SearchState;
  matchCurrent: number;
  matchTotal: number;
  error: string | null;
  isLargeFile: boolean;
  largeMatches: LargeFileMatch[];
  isSearchingLarge: boolean;
  onChangeState: (patch: Partial<SearchState>) => void;
  onToggleReplace: () => void;
  onFindNext: () => void;
  onFindPrev: () => void;
  onReplace: () => void;
  onReplaceAll: () => void;
  onSearchLargeFile: () => void;
  onJumpLargeMatch: (match: LargeFileMatch) => void;
  onClose: () => void;
}

export function FindReplaceBar({
  open,
  showReplace,
  searchState,
  matchCurrent,
  matchTotal,
  error,
  isLargeFile,
  largeMatches,
  isSearchingLarge,
  onChangeState,
  onToggleReplace,
  onFindNext,
  onFindPrev,
  onReplace,
  onReplaceAll,
  onSearchLargeFile,
  onJumpLargeMatch,
  onClose,
}: FindReplaceBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [open]);

  if (!open) return null;

  const countLabel = error
    ? '无效'
    : !searchState.query
      ? ''
      : isLargeFile
        ? isSearchingLarge
          ? '搜索中…'
          : `${largeMatches.length} 处`
        : matchTotal === 0
          ? '无匹配'
          : matchCurrent > 0
            ? `${matchCurrent} / ${matchTotal}`
            : `${matchTotal} 处`;

  return (
    <div
      className="find-bar"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="find-row">
        <button
          className="toggle-chip"
          onClick={onToggleReplace}
          title={showReplace ? '隐藏替换' : '展开替换 (Ctrl+H)'}
        >
          {showReplace ? '▾' : '▸'}
        </button>
        <input
          ref={inputRef}
          className="find-input"
          placeholder={isLargeFile ? '全文搜索（回车启动 Rust 流式搜索）…' : '查找内容…'}
          value={searchState.query}
          onChange={(e) => onChangeState({ query: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (isLargeFile) {
                onSearchLargeFile();
              } else if (e.shiftKey) {
                onFindPrev();
              } else {
                onFindNext();
              }
            }
          }}
        />
        <button
          className={`toggle-chip${searchState.caseSensitive ? ' active' : ''}`}
          onClick={() => onChangeState({ caseSensitive: !searchState.caseSensitive })}
          title="区分大小写"
        >
          Aa
        </button>
        {!isLargeFile && (
          <button
            className={`toggle-chip${searchState.wholeWord ? ' active' : ''}`}
            onClick={() => onChangeState({ wholeWord: !searchState.wholeWord })}
            title="全词匹配"
          >
            W
          </button>
        )}
        <button
          className={`toggle-chip${searchState.isRegex ? ' active' : ''}`}
          onClick={() => onChangeState({ isRegex: !searchState.isRegex })}
          title="正则表达式"
        >
          .*
        </button>
        <span className="find-count">{countLabel}</span>
        {isLargeFile ? (
          <button
            className="find-action-btn"
            onClick={onSearchLargeFile}
            disabled={!searchState.query || isSearchingLarge}
            title="执行大文件全文搜索"
          >
            <Search size={13} />
          </button>
        ) : (
          <>
            <button className="icon-btn" onClick={onFindPrev} title="上一个 (Shift+Enter)">
              <ChevronUp size={15} />
            </button>
            <button className="icon-btn" onClick={onFindNext} title="下一个 (Enter)">
              <ChevronDown size={15} />
            </button>
          </>
        )}
        <button className="icon-btn" onClick={onClose} title="关闭 (Esc)">
          <X size={15} />
        </button>
      </div>

      {showReplace && !isLargeFile && (
        <div className="find-row">
          <div style={{ width: 27, flexShrink: 0 }} />
          <input
            className="find-input"
            placeholder="替换为…"
            value={searchState.replaceText}
            onChange={(e) => onChangeState({ replaceText: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onReplace();
              }
            }}
          />
          <button
            className="find-action-btn"
            onClick={onReplace}
            disabled={!searchState.query || !!error}
          >
            替换
          </button>
          <button
            className="find-action-btn"
            onClick={onReplaceAll}
            disabled={!searchState.query || !!error}
          >
            全部替换
          </button>
        </div>
      )}

      {error && <div className="find-error">正则错误：{error}</div>}

      {isLargeFile && largeMatches.length > 0 && (
        <div className="large-search-results">
          {largeMatches.map((m, idx) => (
            <div
              key={`${m.byteOffset}-${idx}`}
              className="large-search-item"
              onClick={() => onJumpLargeMatch(m)}
              title={`点击加载第 ${m.lineNumber} 行附近内容`}
            >
              <span className="large-search-line">Ln {m.lineNumber}</span>
              <span className="large-search-preview">{m.preview}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
