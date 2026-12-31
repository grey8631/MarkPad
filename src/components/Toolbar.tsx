import {
  Code2,
  Columns2,
  Eye,
  FilePlus2,
  FolderOpen,
  Moon,
  PanelLeft,
  Save,
  Search,
  Sun,
  WrapText,
} from 'lucide-react';
import type { ThemeMode, ViewMode } from '../types/editor';

interface ToolbarProps {
  sidebarVisible: boolean;
  viewMode: ViewMode;
  isMarkdown: boolean;
  isLargeFile: boolean;
  wordWrap: boolean;
  theme: ThemeMode;
  canSave: boolean;
  onToggleSidebar: () => void;
  onNew: () => void;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  onSave: () => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onToggleFind: () => void;
  onToggleWordWrap: () => void;
  onToggleTheme: () => void;
}

export function Toolbar({
  sidebarVisible,
  viewMode,
  isMarkdown,
  isLargeFile,
  wordWrap,
  theme,
  canSave,
  onToggleSidebar,
  onNew,
  onOpenFile,
  onOpenFolder,
  onSave,
  onChangeViewMode,
  onToggleFind,
  onToggleWordWrap,
  onToggleTheme,
}: ToolbarProps) {
  const mdDisabled = !isMarkdown || isLargeFile;

  return (
    <header className="toolbar">
      <div className="toolbar-group">
        <div className="toolbar-brand">
          <span className="toolbar-brand-dot" />
          <span>MarkPad</span>
        </div>
        <button
          className={`icon-btn${sidebarVisible ? ' active' : ''}`}
          onClick={onToggleSidebar}
          title="切换侧边栏 (Ctrl+B)"
        >
          <PanelLeft size={16} />
        </button>
        <div className="toolbar-sep" />
        <button className="icon-btn" onClick={onNew} title="新建 (Ctrl+N)">
          <FilePlus2 size={16} />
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
          className="icon-btn"
          onClick={onOpenFolder}
          title="打开文件夹 (Ctrl+Shift+O)"
          style={{ fontSize: 11.5 }}
        >
          工作区
        </button>
      </div>

      <div className="mode-switcher" title="切换编辑模式 (Ctrl+/)">
        <button
          className={`mode-btn${viewMode === 'wysiwyg' ? ' active' : ''}`}
          onClick={() => onChangeViewMode('wysiwyg')}
          disabled={mdDisabled}
          title={mdDisabled ? '仅普通大小的 Markdown 文件支持即时渲染' : 'Typora 即时渲染'}
        >
          <Eye size={13} />
          <span>即时渲染</span>
        </button>
        <button
          className={`mode-btn${viewMode === 'split' ? ' active' : ''}`}
          onClick={() => onChangeViewMode('split')}
          disabled={mdDisabled}
          title={mdDisabled ? '仅普通大小的 Markdown 文件支持分栏预览' : '源码 + 实时分栏预览'}
        >
          <Columns2 size={13} />
          <span>分栏</span>
        </button>
        <button
          className={`mode-btn${viewMode === 'source' ? ' active' : ''}`}
          onClick={() => onChangeViewMode('source')}
          title="Notepad++ 源码编辑"
        >
          <Code2 size={13} />
          <span>源码</span>
        </button>
      </div>

      <div className="toolbar-group">
        <button className="icon-btn" onClick={onToggleFind} title="查找 / 替换 (Ctrl+F / Ctrl+H)">
          <Search size={15} />
        </button>
        <button
          className={`icon-btn${wordWrap ? ' active' : ''}`}
          onClick={onToggleWordWrap}
          title="自动换行 (Alt+Z)"
        >
          <WrapText size={15} />
        </button>
        <button
          className="icon-btn"
          onClick={onToggleTheme}
          title={theme === 'light' ? '切换到暗色主题' : '切换到亮色主题'}
        >
          {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
        </button>
      </div>
    </header>
  );
}
