import { useEffect, useRef, useState } from 'react';
import {
  SUPPORTED_ENCODINGS,
  type EncodingType,
  type LanguageId,
  type LineEnding,
  type TabDocument,
} from '../types/editor';
import { LANGUAGE_OPTIONS, formatBytes, getLanguageLabel } from '../utils/language';

interface StatusBarProps {
  tab: TabDocument;
  isMarkdown: boolean;
  fontSize: number;
  tabSize: number;
  insertSpaces: boolean;
  onResetZoom: () => void;
  onNextBookmark: () => void;
  onChangeTabSize: (size: number) => void;
  onToggleInsertSpaces: (insertSpaces: boolean) => void;
  onConvertIndent: (target: 'spaces' | 'tabs') => void;
  onChangeLanguage: (lang: LanguageId) => void;
  onToggleLineEnding: (eol: LineEnding) => void;
  onReopenWithEncoding: (enc: EncodingType) => void;
  onConvertEncoding: (enc: EncodingType) => void;
}

export function StatusBar({
  tab,
  isMarkdown,
  fontSize,
  tabSize,
  insertSpaces,
  onResetZoom,
  onNextBookmark,
  onChangeTabSize,
  onToggleInsertSpaces,
  onConvertIndent,
  onChangeLanguage,
  onToggleLineEnding,
  onReopenWithEncoding,
  onConvertEncoding,
}: StatusBarProps) {
  const [openMenu, setOpenMenu] = useState<'indent' | 'lang' | 'eol' | 'enc' | null>(null);
  const barRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', onClickOutside);
    return () => window.removeEventListener('mousedown', onClickOutside);
  }, []);

  const lineCount = tab.content ? tab.content.split('\n').length : 1;
  const nonEmptyLines = tab.content
    ? tab.content.split('\n').filter((l) => l.trim().length > 0).length
    : 0;
  const charCount = tab.content.length;
  const zoomPct = Math.round((fontSize / 14) * 100);
  const isWysiwyg = isMarkdown && !tab.isLargeFile && tab.viewMode === 'wysiwyg';

  return (
    <footer ref={barRef} className="status-bar">
      <div className="status-group">
        {isWysiwyg ? (
          <>
            <span className="status-item" style={{ color: 'var(--accent)', fontWeight: 600 }}>
              即时渲染
            </span>
            <span className="status-sep" />
            <span className="status-item">
              {nonEmptyLines} 段 · {charCount} 字
            </span>
          </>
        ) : (
          <>
            <span className="status-item">
              Ln {tab.cursorLine}, Col {tab.cursorCol}
            </span>
            {tab.selectionLen > 0 && (
              <>
                <span className="status-sep" />
                <span className="status-item">已选 {tab.selectionLen}</span>
              </>
            )}
            <span className="status-sep" />
            <span className="status-item">
              {lineCount} 行 · {charCount} 字符
            </span>
            {tab.bookmarks.length > 0 && (
              <>
                <span className="status-sep" />
                <button
                  className="status-item clickable"
                  style={{ color: 'var(--accent)', fontWeight: 600 }}
                  onClick={onNextBookmark}
                  title="点击跳转到下一个书签 (F2)"
                >
                  ● 书签 {tab.bookmarks.length}
                </button>
              </>
            )}
          </>
        )}
        {tab.isLargeFile && (
          <>
            <span className="status-sep" />
            <span className="status-item" style={{ color: 'var(--dirty-dot)', fontWeight: 600 }}>
              大文件 {formatBytes(tab.sizeBytes)}
            </span>
          </>
        )}
      </div>

      <div className="status-group">
        {!isWysiwyg && (
          <>
            <div className="status-menu-anchor">
              <button
                className="status-item clickable"
                onClick={() => setOpenMenu((m) => (m === 'indent' ? null : 'indent'))}
                title="缩进设置与空格/Tab 转换"
              >
                {insertSpaces ? `空格: ${tabSize}` : `Tab: ${tabSize}`}
              </button>
              {openMenu === 'indent' && (
                <div className="status-popover" style={{ minWidth: 195 }}>
                  <div className="status-popover-section">缩进模式</div>
                  <button
                    className={`status-popover-item${insertSpaces ? ' active' : ''}`}
                    onClick={() => {
                      onToggleInsertSpaces(true);
                      setOpenMenu(null);
                    }}
                  >
                    <span>使用空格缩进</span>
                  </button>
                  <button
                    className={`status-popover-item${!insertSpaces ? ' active' : ''}`}
                    onClick={() => {
                      onToggleInsertSpaces(false);
                      setOpenMenu(null);
                    }}
                  >
                    <span>使用制表符 (Tab)</span>
                  </button>
                  <div className="status-popover-divider" />
                  <div className="status-popover-section">Tab 宽度</div>
                  {[2, 4, 8].map((sz) => (
                    <button
                      key={sz}
                      className={`status-popover-item${tabSize === sz ? ' active' : ''}`}
                      onClick={() => {
                        onChangeTabSize(sz);
                        setOpenMenu(null);
                      }}
                    >
                      <span>{sz} 个空格</span>
                    </button>
                  ))}
                  <div className="status-popover-divider" />
                  <button
                    className="status-popover-item"
                    disabled={tab.isLargeFile}
                    onClick={() => {
                      onConvertIndent('spaces');
                      setOpenMenu(null);
                    }}
                  >
                    <span>将缩进转换为空格</span>
                  </button>
                  <button
                    className="status-popover-item"
                    disabled={tab.isLargeFile}
                    onClick={() => {
                      onConvertIndent('tabs');
                      setOpenMenu(null);
                    }}
                  >
                    <span>将缩进转换为 Tab</span>
                  </button>
                </div>
              )}
            </div>
            <span className="status-sep" />
          </>
        )}

        <button
          className="status-item clickable"
          onClick={onResetZoom}
          title="字体缩放比例（Ctrl+滚轮 / Ctrl+± 调整，点击重置为 100%）"
        >
          {zoomPct}%
        </button>

        <span className="status-sep" />

        {/* Encoding menu */}
        <div className="status-menu-anchor">
          <button
            className="status-item clickable"
            onClick={() => setOpenMenu((m) => (m === 'enc' ? null : 'enc'))}
            title="切换或转换文件编码"
          >
            {tab.encoding}
          </button>
          {openMenu === 'enc' && (
            <div className="status-popover" style={{ minWidth: 220 }}>
              <div className="status-popover-section">以该编码重新打开</div>
              {SUPPORTED_ENCODINGS.map((enc) => (
                <button
                  key={`reopen-${enc}`}
                  className={`status-popover-item${tab.encoding === enc ? ' active' : ''}`}
                  disabled={!tab.path}
                  onClick={() => {
                    onReopenWithEncoding(enc);
                    setOpenMenu(null);
                  }}
                >
                  <span>{enc}</span>
                  {tab.encoding === enc && <span style={{ fontSize: 10 }}>当前</span>}
                </button>
              ))}
              <div className="status-popover-divider" />
              <div className="status-popover-section">转换为该编码保存</div>
              {SUPPORTED_ENCODINGS.map((enc) => (
                <button
                  key={`conv-${enc}`}
                  className="status-popover-item"
                  disabled={tab.isLargeFile}
                  onClick={() => {
                    onConvertEncoding(enc);
                    setOpenMenu(null);
                  }}
                >
                  <span>转为 {enc}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="status-sep" />

        {/* Line ending menu */}
        <div className="status-menu-anchor">
          <button
            className="status-item clickable"
            onClick={() => setOpenMenu((m) => (m === 'eol' ? null : 'eol'))}
            title="换行符格式"
          >
            {tab.lineEnding}
          </button>
          {openMenu === 'eol' && (
            <div className="status-popover" style={{ minWidth: 150 }}>
              {(['CRLF', 'LF'] as LineEnding[]).map((eol) => (
                <button
                  key={eol}
                  className={`status-popover-item${tab.lineEnding === eol ? ' active' : ''}`}
                  disabled={tab.isLargeFile}
                  onClick={() => {
                    onToggleLineEnding(eol);
                    setOpenMenu(null);
                  }}
                >
                  <span>{eol === 'CRLF' ? 'CRLF (Windows)' : 'LF (Unix/macOS)'}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="status-sep" />

        {/* Language menu */}
        <div className="status-menu-anchor">
          <button
            className="status-item clickable"
            onClick={() => setOpenMenu((m) => (m === 'lang' ? null : 'lang'))}
            title="选择语法高亮语言"
          >
            {getLanguageLabel(tab.language)}
          </button>
          {openMenu === 'lang' && (
            <div className="status-popover" style={{ minWidth: 175, maxHeight: 340, overflowY: 'auto' }}>
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  className={`status-popover-item${tab.language === opt.id ? ' active' : ''}`}
                  onClick={() => {
                    onChangeLanguage(opt.id);
                    setOpenMenu(null);
                  }}
                >
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
