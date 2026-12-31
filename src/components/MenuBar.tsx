import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import {
  SUPPORTED_ENCODINGS,
  THEME_OPTIONS,
  type EncodingType,
  type LineEnding,
  type TabDocument,
  type ThemeMode,
  type ViewMode,
} from '../types/editor';

export interface MenuActions {
  // File
  onNew: () => void;
  onNewMarkdown: () => void;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  onOpenRecent: (path: string) => void;
  onClearRecent: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onSaveAll: () => void;
  onReloadFromDisk: () => void;
  onExportHtml: () => void;
  onPrintPdf: () => void;
  onShowStats: () => void;
  onOpenSettings: () => void;
  onCloseTab: () => void;
  onCloseOthers: () => void;
  onCloseAll: () => void;
  // Edit
  onUndo: () => void;
  onRedo: () => void;
  onDuplicateLine: () => void;
  onDeleteLine: () => void;
  onMoveLineUp: () => void;
  onMoveLineDown: () => void;
  onSortAsc: () => void;
  onSortDesc: () => void;
  onDeduplicate: () => void;
  onRemoveEmptyLines: () => void;
  onTrimTrailing: () => void;
  onCaseUpper: () => void;
  onCaseLower: () => void;
  onCaseTitle: () => void;
  onSelectNextWord: () => void;
  onSelectAllOccurrences: () => void;
  onToggleComment: () => void;
  onSelectAll: () => void;
  // Macro
  onToggleRecordMacro: () => void;
  onPlayMacro: (times: number) => void;
  // Search
  onFind: () => void;
  onReplace: () => void;
  onFindInFiles: () => void;
  onGoToLine: () => void;
  onToggleBookmark: () => void;
  onNextBookmark: () => void;
  onPrevBookmark: () => void;
  onClearBookmarks: () => void;
  // View
  onChangeViewMode: (mode: ViewMode) => void;
  onToggleToolbar: () => void;
  onToggleSidebar: () => void;
  onToggleWordWrap: () => void;
  onToggleWhitespace: () => void;
  onToggleFocusMode: () => void;
  onToggleTypewriterMode: () => void;
  onToggleAlwaysOnTop: () => void;
  onOpenDiff: () => void;
  onToggleDualPane: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  onChangeTheme: (theme: ThemeMode) => void;
  // Encoding
  onReopenWithEncoding: (enc: EncodingType) => void;
  onConvertEncoding: (enc: EncodingType) => void;
  onChangeLineEnding: (eol: LineEnding) => void;
}

interface MenuBarProps {
  activeTab: TabDocument;
  isMarkdown: boolean;
  recentFiles: string[];
  toolbarVisible: boolean;
  sidebarVisible: boolean;
  wordWrap: boolean;
  showWhitespace: boolean;
  focusMode: boolean;
  typewriterMode: boolean;
  alwaysOnTop: boolean;
  dualPaneActive: boolean;
  isRecordingMacro: boolean;
  macroStepCount: number;
  theme: ThemeMode;
  actions: MenuActions;
}

type MenuKey = 'file' | 'edit' | 'search' | 'view' | 'encoding' | null;

function Item({
  label,
  shortcut,
  disabled,
  checked,
  onClick,
}: {
  label: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={`menu-dropdown-item${checked ? ' checked' : ''}`}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="menu-check">{checked ? '✓' : ''}</span>
      <span className="menu-label">{label}</span>
      {shortcut && <span className="menu-shortcut">{shortcut}</span>}
    </button>
  );
}

function Sep() {
  return <div className="menu-dropdown-sep" />;
}

export function MenuBar({
  activeTab,
  isMarkdown,
  recentFiles,
  toolbarVisible,
  sidebarVisible,
  wordWrap,
  showWhitespace,
  focusMode,
  typewriterMode,
  alwaysOnTop,
  dualPaneActive,
  isRecordingMacro,
  macroStepCount,
  theme,
  actions,
}: MenuBarProps) {
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const [recentOpen, setRecentOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setRecentOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setRecentOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, []);

  const run = (fn: () => void) => {
    setOpenMenu(null);
    setRecentOpen(false);
    fn();
  };

  const showMdModes = isMarkdown && !activeTab.isLargeFile;
  const isWysiwyg = activeTab.viewMode === 'wysiwyg' && showMdModes;
  const isCodeLang = activeTab.language !== 'plaintext';
  const readOnly = activeTab.isLargeFile;

  const menus: { key: Exclude<MenuKey, null>; label: string }[] = [
    { key: 'file', label: '文件' },
    { key: 'edit', label: '编辑' },
    { key: 'search', label: '搜索' },
    { key: 'view', label: '视图' },
    { key: 'encoding', label: '编码' },
  ];

  return (
    <div ref={barRef} className="menu-bar">
      {menus.map((m) => (
        <div
          key={m.key}
          className="menu-root"
          onMouseEnter={() => {
            if (openMenu && openMenu !== m.key) {
              setOpenMenu(m.key);
              setRecentOpen(false);
            }
          }}
        >
          <button
            className={`menu-trigger${openMenu === m.key ? ' open' : ''}`}
            onClick={() => {
              setOpenMenu((prev) => (prev === m.key ? null : m.key));
              setRecentOpen(false);
            }}
          >
            {m.label}
          </button>

          {openMenu === m.key && (
            <div className="menu-dropdown">
              {m.key === 'file' && (
                <>
                  <Item label="新建文本文件" shortcut="Ctrl+N" onClick={() => run(actions.onNew)} />
                  <Item label="新建 Markdown 文档" shortcut="Ctrl+Shift+N" onClick={() => run(actions.onNewMarkdown)} />
                  <Item label="打开文件…" shortcut="Ctrl+O" onClick={() => run(actions.onOpenFile)} />
                  <Item label="打开文件夹…" shortcut="Ctrl+Shift+O" onClick={() => run(actions.onOpenFolder)} />
                  <div
                    className="menu-submenu-anchor"
                    onMouseEnter={() => setRecentOpen(true)}
                    onMouseLeave={() => setRecentOpen(false)}
                  >
                    <button
                      className="menu-dropdown-item"
                      onClick={() => setRecentOpen((v) => !v)}
                    >
                      <span className="menu-check" />
                      <span className="menu-label">最近打开</span>
                      <span className="menu-shortcut">▸</span>
                    </button>
                    {recentOpen && (
                      <div className="menu-dropdown menu-submenu">
                        {recentFiles.length === 0 ? (
                          <div className="menu-empty">暂无最近文件</div>
                        ) : (
                          <>
                            {recentFiles.map((fp) => {
                              const name = fp.split(/[/\\]/).pop() ?? fp;
                              return (
                                <button
                                  key={fp}
                                  className="menu-dropdown-item"
                                  title={fp}
                                  onClick={() => run(() => actions.onOpenRecent(fp))}
                                >
                                  <span className="menu-label" style={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {name}
                                  </span>
                                </button>
                              );
                            })}
                            <Sep />
                            <Item label="清空最近记录" onClick={() => run(actions.onClearRecent)} />
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <Sep />
                  <Item label="保存" shortcut="Ctrl+S" disabled={readOnly} onClick={() => run(actions.onSave)} />
                  <Item label="另存为…" shortcut="Ctrl+Shift+S" disabled={readOnly} onClick={() => run(actions.onSaveAs)} />
                  <Item label="全部保存" shortcut="Ctrl+Shift+Alt+S" onClick={() => run(actions.onSaveAll)} />
                  <Item label="从磁盘重新加载" disabled={!activeTab.path} onClick={() => run(actions.onReloadFromDisk)} />
                  <Sep />
                  {isMarkdown && (
                    <Item label="导出为独立 HTML…" onClick={() => run(actions.onExportHtml)} />
                  )}
                  <Item label="导出 PDF / 打印…" shortcut="Ctrl+P" onClick={() => run(actions.onPrintPdf)} />
                  <Item label="文档统计信息…" onClick={() => run(actions.onShowStats)} />
                  <Item label="设置…" shortcut="Ctrl+," onClick={() => run(actions.onOpenSettings)} />
                  <Sep />
                  <Item label="关闭当前标签" shortcut="Ctrl+W" onClick={() => run(actions.onCloseTab)} />
                  <Item label="关闭其他标签" onClick={() => run(actions.onCloseOthers)} />
                  <Item label="关闭全部标签" onClick={() => run(actions.onCloseAll)} />
                </>
              )}

              {m.key === 'edit' && (
                <>
                  {!isWysiwyg && (
                    <>
                      <Item label="撤销" shortcut="Ctrl+Z" disabled={readOnly} onClick={() => run(actions.onUndo)} />
                      <Item label="重做" shortcut="Ctrl+Y" disabled={readOnly} onClick={() => run(actions.onRedo)} />
                      <Sep />
                      <Item label="复制当前行 / 选区" shortcut="Ctrl+D" disabled={readOnly} onClick={() => run(actions.onDuplicateLine)} />
                      <Item label="删除当前行" shortcut="Ctrl+Shift+K" disabled={readOnly} onClick={() => run(actions.onDeleteLine)} />
                      <Item label="上移当前行" shortcut="Alt+↑" disabled={readOnly} onClick={() => run(actions.onMoveLineUp)} />
                      <Item label="下移当前行" shortcut="Alt+↓" disabled={readOnly} onClick={() => run(actions.onMoveLineDown)} />
                      <Sep />
                      <Item label="多光标：选中下一个相同词" shortcut="Alt+J" onClick={() => run(actions.onSelectNextWord)} />
                      <Item label="多光标：选中所有相同词" shortcut="Ctrl+Shift+L" onClick={() => run(actions.onSelectAllOccurrences)} />
                      <Sep />
                    </>
                  )}
                  <Item label="行升序排列" disabled={readOnly} onClick={() => run(actions.onSortAsc)} />
                  <Item label="行降序排列" disabled={readOnly} onClick={() => run(actions.onSortDesc)} />
                  <Item label="去除重复行" disabled={readOnly} onClick={() => run(actions.onDeduplicate)} />
                  <Item label="去除空行" disabled={readOnly} onClick={() => run(actions.onRemoveEmptyLines)} />
                  <Item label="去除行尾空格" disabled={readOnly} onClick={() => run(actions.onTrimTrailing)} />
                  <Sep />
                  <Item label="转为全大写" shortcut="Ctrl+Shift+U" disabled={readOnly} onClick={() => run(actions.onCaseUpper)} />
                  <Item label="转为全小写" shortcut="Ctrl+U" disabled={readOnly} onClick={() => run(actions.onCaseLower)} />
                  <Item label="首字母大写" disabled={readOnly} onClick={() => run(actions.onCaseTitle)} />
                  {!isWysiwyg && (
                    <>
                      <Sep />
                      {isCodeLang && (
                        <Item label="切换行注释" shortcut="Ctrl+Q" disabled={readOnly} onClick={() => run(actions.onToggleComment)} />
                      )}
                      <Item label="全选" shortcut="Ctrl+A" onClick={() => run(actions.onSelectAll)} />
                      <Sep />
                      <Item
                        label={isRecordingMacro ? `停止录制宏（已记录 ${macroStepCount} 步）` : '开始录制宏'}
                        checked={isRecordingMacro}
                        onClick={() => run(actions.onToggleRecordMacro)}
                      />
                      <Item
                        label={`回放宏（${macroStepCount} 步）`}
                        disabled={isRecordingMacro || macroStepCount === 0}
                        onClick={() => run(() => actions.onPlayMacro(1))}
                      />
                      <Item
                        label="回放宏 5 次"
                        disabled={isRecordingMacro || macroStepCount === 0}
                        onClick={() => run(() => actions.onPlayMacro(5))}
                      />
                    </>
                  )}
                </>
              )}

              {m.key === 'search' && (
                <>
                  <Item label="查找…" shortcut="Ctrl+F" onClick={() => run(actions.onFind)} />
                  <Item label="替换…" shortcut="Ctrl+H" disabled={readOnly} onClick={() => run(actions.onReplace)} />
                  <Item label="跨文件全文搜索 / 替换…" shortcut="Ctrl+Shift+F" onClick={() => run(actions.onFindInFiles)} />
                  <Sep />
                  <Item label="跳转到行…" shortcut="Ctrl+G" onClick={() => run(actions.onGoToLine)} />
                  {!isWysiwyg && (
                    <>
                      <Sep />
                      <Item label="切换当前行书签" shortcut="Ctrl+F2" onClick={() => run(actions.onToggleBookmark)} />
                      <Item label="下一个书签" shortcut="F2" onClick={() => run(actions.onNextBookmark)} />
                      <Item label="上一个书签" shortcut="Shift+F2" onClick={() => run(actions.onPrevBookmark)} />
                      <Item label="清除所有书签" disabled={activeTab.bookmarks.length === 0} onClick={() => run(actions.onClearBookmarks)} />
                    </>
                  )}
                </>
              )}

              {m.key === 'view' && (
                <>
                  {showMdModes && (
                    <>
                      <Item label="即时渲染模式" shortcut="Ctrl+/" checked={activeTab.viewMode === 'wysiwyg'} onClick={() => run(() => actions.onChangeViewMode('wysiwyg'))} />
                      <Item label="左右分栏预览" checked={activeTab.viewMode === 'split'} onClick={() => run(() => actions.onChangeViewMode('split'))} />
                      <Item label="纯源码编辑模式" checked={activeTab.viewMode === 'source'} onClick={() => run(() => actions.onChangeViewMode('source'))} />
                      <Sep />
                    </>
                  )}
                  <Item label="双文件差异对比 (Diff)" onClick={() => run(actions.onOpenDiff)} />
                  <Item label="双文档左右对照" checked={dualPaneActive} onClick={() => run(actions.onToggleDualPane)} />
                  <Sep />
                  <Item label="显示工具栏" checked={toolbarVisible} onClick={() => run(actions.onToggleToolbar)} />
                  <Item label="显示侧边栏" shortcut="Ctrl+\" checked={sidebarVisible} onClick={() => run(actions.onToggleSidebar)} />
                  <Item label="自动换行" shortcut="Alt+Z" checked={wordWrap} onClick={() => run(actions.onToggleWordWrap)} />
                  {!isWysiwyg && (
                    <Item label="显示空白字符" checked={showWhitespace} onClick={() => run(actions.onToggleWhitespace)} />
                  )}
                  <Item label="专注模式（淡化非当前行）" checked={focusMode} onClick={() => run(actions.onToggleFocusMode)} />
                  <Item label="打字机模式（居中滚动）" checked={typewriterMode} onClick={() => run(actions.onToggleTypewriterMode)} />
                  <Item label="窗口始终置顶" checked={alwaysOnTop} onClick={() => run(actions.onToggleAlwaysOnTop)} />
                  <Sep />
                  <Item label="放大字体" shortcut="Ctrl+=" onClick={() => run(actions.onZoomIn)} />
                  <Item label="缩小字体" shortcut="Ctrl+-" onClick={() => run(actions.onZoomOut)} />
                  <Item label="重置缩放 (100%)" shortcut="Ctrl+0" onClick={() => run(actions.onZoomReset)} />
                  <Item label="字体与外观设置…" shortcut="Ctrl+," onClick={() => run(actions.onOpenSettings)} />
                  <Sep />
                  <div className="menu-section-title">切换主题</div>
                  {THEME_OPTIONS.map((opt) => (
                    <Item
                      key={opt.id}
                      label={opt.label}
                      checked={theme === opt.id}
                      onClick={() => run(() => actions.onChangeTheme(opt.id))}
                    />
                  ))}
                </>
              )}

              {m.key === 'encoding' && (
                <>
                  <div className="menu-section-title">以该编码重新打开</div>
                  {SUPPORTED_ENCODINGS.map((enc) => (
                    <Item
                      key={`re-${enc}`}
                      label={enc}
                      checked={activeTab.encoding === enc}
                      disabled={!activeTab.path}
                      onClick={() => run(() => actions.onReopenWithEncoding(enc))}
                    />
                  ))}
                  <Sep />
                  <div className="menu-section-title">转换为该编码保存</div>
                  {SUPPORTED_ENCODINGS.map((enc) => (
                    <Item
                      key={`cv-${enc}`}
                      label={`转为 ${enc}`}
                      disabled={readOnly}
                      onClick={() => run(() => actions.onConvertEncoding(enc))}
                    />
                  ))}
                  <Sep />
                  <div className="menu-section-title">换行符格式</div>
                  <Item label="CRLF (Windows)" checked={activeTab.lineEnding === 'CRLF'} disabled={readOnly} onClick={() => run(() => actions.onChangeLineEnding('CRLF'))} />
                  <Item label="LF (Unix / macOS)" checked={activeTab.lineEnding === 'LF'} disabled={readOnly} onClick={() => run(() => actions.onChangeLineEnding('LF'))} />
                </>
              )}
            </div>
          )}
        </div>
      ))}
      <div className="menu-bar-right">
        {isRecordingMacro && (
          <span className="macro-rec-badge" title="正在录制宏…">
            <span className="macro-rec-dot" />
            录制宏 ({macroStepCount})
          </span>
        )}
        <button
          className="menu-collapse-btn"
          onClick={actions.onToggleToolbar}
          title={toolbarVisible ? '向上隐藏工具栏' : '展开工具栏'}
        >
          {toolbarVisible ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>
    </div>
  );
}
