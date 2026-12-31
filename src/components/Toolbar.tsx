import {
  Code2,
  Columns2,
  Eye,
  FilePlus2,
  FileText,
  FolderOpen,
  FolderSearch,
  GitCompare,
  Moon,
  PanelLeft,
  Pin,
  Save,
  SaveAll,
  Search,
  Settings,
  Space,
  Sun,
  WrapText,
} from 'lucide-react';
import { isDarkTheme, type ThemeMode, type ViewMode } from '../types/editor';

interface ToolbarProps {
  sidebarVisible: boolean;
  viewMode: ViewMode;
  isMarkdown: boolean;
  isLargeFile: boolean;
  wordWrap: boolean;
  showWhitespace: boolean;
  alwaysOnTop: boolean;
  theme: ThemeMode;
  canSave: boolean;
  hasDirtyTabs: boolean;
  onToggleSidebar: () => void;
  onNew: () => void;
  onNewMarkdown: () => void;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  onSave: () => void;
  onSaveAll: () => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onToggleFind: () => void;
  onOpenFindInFiles: () => void;
  onOpenDiff: () => void;
  onOpenSettings: () => void;
  onToggleWordWrap: () => void;
  onToggleWhitespace: () => void;
  onToggleAlwaysOnTop: () => void;
  onToggleTheme: () => void;
}

export function Toolbar({
  sidebarVisible,
  viewMode,
  isMarkdown,
  isLargeFile,
  wordWrap,
  showWhitespace,
  alwaysOnTop,
  theme,
  canSave,
  hasDirtyTabs,
  onToggleSidebar,
  onNew,
  onNewMarkdown,
  onOpenFile,
  onOpenFolder,
  onSave,
  onSaveAll,
  onChangeViewMode,
  onToggleFind,
  onOpenFindInFiles,
  onOpenDiff,
  onOpenSettings,
  onToggleWordWrap,
  onToggleWhitespace,
  onToggleAlwaysOnTop,
  onToggleTheme,
}: ToolbarProps) {
  const showMdSwitcher = isMarkdown && !isLargeFile;
  const isWysiwyg = viewMode === 'wysiwyg' && showMdSwitcher;

  return (
    <header className="toolbar">
      <div className="toolbar-group">
        <button
          className={`icon-btn${sidebarVisible ? ' active' : ''}`}
          onClick={onToggleSidebar}
          title="切换侧边栏 (Ctrl+B)"
        >
          <PanelLeft size={16} />
        </button>
        <div className="toolbar-sep" />
        <button className="icon-btn" onClick={onNew} title="新建文本文件 (Ctrl+N)">
          <FilePlus2 size={16} />
        </button>
        <button className="icon-btn" onClick={onNewMarkdown} title="新建 Markdown 文档 (Ctrl+Shift+N)">
          <FileText size={15} />
        </button>
        <button className="icon-btn" onClick={onOpenFile} title="打开文件 (Ctrl+O)">
          <FolderOpen size={16} />
        </button>
        <button
          className="icon-btn"
          onClick={onSave}
          disabled={!canSave}
          title="保存 (Ctrl+S)"
        >
          <Save size={16} />
        </button>
        <button
          className={`icon-btn${hasDirtyTabs ? ' active' : ''}`}
          onClick={onSaveAll}
          disabled={!hasDirtyTabs}
          title="全部保存 (Ctrl+Shift+Alt+S)"
        >
          <SaveAll size={16} />
        </button>
        <button
          className="icon-btn"
          onClick={onOpenFolder}
          title="打开文件夹 (Ctrl+Shift+O)"
          style={{ fontSize: 11.5 }}
        >
          工作区
        </button>
      </div>

      {showMdSwitcher ? (
        <div className="mode-switcher" title="切换编辑模式 (Ctrl+/)">
          <button
            className={`mode-btn${viewMode === 'wysiwyg' ? ' active' : ''}`}
            onClick={() => onChangeViewMode('wysiwyg')}
            title="所见即所得即时渲染"
          >
            <Eye size={13} />
            <span>即时渲染</span>
          </button>
          <button
            className={`mode-btn${viewMode === 'split' ? ' active' : ''}`}
            onClick={() => onChangeViewMode('split')}
            title="源码 + 实时分栏预览"
          >
            <Columns2 size={13} />
            <span>分栏</span>
          </button>
          <button
            className={`mode-btn${viewMode === 'source' ? ' active' : ''}`}
            onClick={() => onChangeViewMode('source')}
            title="纯源码 / 代码编辑"
          >
            <Code2 size={13} />
            <span>源码</span>
          </button>
        </div>
      ) : (
        <div />
      )}

      <div className="toolbar-group">
        <button className="icon-btn" onClick={onToggleFind} title="查找 / 替换 (Ctrl+F / Ctrl+H)">
          <Search size={15} />
        </button>
        <button className="icon-btn" onClick={onOpenFindInFiles} title="跨文件全文搜索 (Ctrl+Shift+F)">
          <FolderSearch size={15} />
        </button>
        <button className="icon-btn" onClick={onOpenDiff} title="双文件差异对比 (Diff)">
          <GitCompare size={15} />
        </button>
        <div className="toolbar-sep" />
        <button
          className={`icon-btn${wordWrap ? ' active' : ''}`}
          onClick={onToggleWordWrap}
          title="自动换行 (Alt+Z)"
        >
          <WrapText size={15} />
        </button>
        {!isWysiwyg && (
          <button
            className={`icon-btn${showWhitespace ? ' active' : ''}`}
            onClick={onToggleWhitespace}
            title="显示空白字符（空格 / Tab）"
          >
            <Space size={15} />
          </button>
        )}
        <button
          className={`icon-btn${alwaysOnTop ? ' active' : ''}`}
          onClick={onToggleAlwaysOnTop}
          title={alwaysOnTop ? '取消窗口置顶' : '窗口始终置顶'}
        >
          <Pin size={14} />
        </button>
        <button
          className="icon-btn"
          onClick={onToggleTheme}
          title={isDarkTheme(theme) ? '切换到浅色主题' : '切换到暗色主题'}
        >
          {isDarkTheme(theme) ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button className="icon-btn" onClick={onOpenSettings} title="设置 (Ctrl+,)">
          <Settings size={15} />
        </button>
      </div>
    </header>
  );
}
