import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { TabDocument } from '../types/editor';

interface TabBarProps {
  tabs: TabDocument[];
  activeTabId: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onCloseOthers: (id: string) => void;
  onCloseRight: (id: string) => void;
  onCloseAll: () => void;
  onSaveTab: (id: string) => void;
  onReloadTab: (id: string) => void;
  onCopyPath: (path: string) => void;
  onCopyName: (name: string) => void;
  onRevealInExplorer: (path: string) => void;
  onOpenInSecondPane: (id: string) => void;
  onStartDiff: (id: string) => void;
  onReorderTabs: (fromId: string, toId: string) => void;
  onNew: () => void;
}

function badgeForLang(lang: TabDocument['language']): string {
  switch (lang) {
    case 'markdown':
      return 'MD';
    case 'c':
      return 'C';
    case 'cpp':
      return 'C++';
    case 'javascript':
      return 'JS';
    case 'typescript':
      return 'TS';
    case 'python':
      return 'PY';
    case 'rust':
      return 'RS';
    case 'json':
      return '{}';
    case 'yaml':
      return 'YML';
    case 'toml':
      return 'TOML';
    case 'ini':
      return 'INI';
    case 'html':
      return 'HTML';
    case 'css':
      return 'CSS';
    case 'xml':
      return 'XML';
    case 'sql':
      return 'SQL';
    case 'shell':
      return 'SH';
    case 'powershell':
      return 'PS1';
    case 'cmake':
      return 'MK';
    case 'diff':
      return 'DIFF';
    default:
      return 'TXT';
  }
}

export function TabBar({
  tabs,
  activeTabId,
  onSelect,
  onClose,
  onCloseOthers,
  onCloseRight,
  onCloseAll,
  onSaveTab,
  onReloadTab,
  onCopyPath,
  onCopyName,
  onRevealInExplorer,
  onOpenInSecondPane,
  onStartDiff,
  onReorderTabs,
  onNew,
}: TabBarProps) {
  const [ctx, setCtx] = useState<{ x: number; y: number; tabId: string } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  useEffect(() => {
    if (!ctx) return;
    const close = () => setCtx(null);
    window.addEventListener('mousedown', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('blur', close);
    };
  }, [ctx]);

  const ctxTab = ctx ? tabs.find((t) => t.id === ctx.tabId) ?? null : null;
  const ctxIdx = ctxTab ? tabs.findIndex((t) => t.id === ctxTab.id) : -1;
  const hasRight = ctxIdx >= 0 && ctxIdx < tabs.length - 1;

  return (
    <div className="tab-bar">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        const isDrop = dropTargetId === tab.id && dragId !== tab.id;
        return (
          <div
            key={tab.id}
            draggable
            onDragStart={() => setDragId(tab.id)}
            onDragOver={(e) => {
              if (!dragId || dragId === tab.id) return;
              e.preventDefault();
              setDropTargetId(tab.id);
            }}
            onDragLeave={() => {
              if (dropTargetId === tab.id) setDropTargetId(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId && dragId !== tab.id) {
                onReorderTabs(dragId, tab.id);
              }
              setDragId(null);
              setDropTargetId(null);
            }}
            onDragEnd={() => {
              setDragId(null);
              setDropTargetId(null);
            }}
            className={`tab-item${isActive ? ' active' : ''}${isDrop ? ' drag-over' : ''}`}
            onClick={() => onSelect(tab.id)}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                onClose(tab.id);
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              const x = Math.min(e.clientX, window.innerWidth - 210);
              const y = Math.min(e.clientY, window.innerHeight - 330);
              setCtx({ x, y, tabId: tab.id });
            }}
            title={tab.path ?? tab.title}
          >
            <span className="tab-badge">{badgeForLang(tab.language)}</span>
            <span className="tab-title">{tab.title}</span>
            {tab.isDirty && <span className="tab-dirty" title="有未保存更改" />}
            <button
              className="tab-close"
              onClick={(e) => {
                e.stopPropagation();
                onClose(tab.id);
              }}
              title="关闭标签页 (Ctrl+W)"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
      <button className="tab-add-btn" onClick={onNew} title="新建文本标签页 (Ctrl+N)">
        <Plus size={15} />
      </button>

      {ctx && ctxTab && (
        <div
          className="context-menu"
          style={{ left: ctx.x, top: ctx.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            className="menu-dropdown-item"
            onClick={() => {
              setCtx(null);
              onClose(ctxTab.id);
            }}
          >
            <span className="menu-label">关闭当前标签</span>
            <span className="menu-shortcut">Ctrl+W</span>
          </button>
          <button
            className="menu-dropdown-item"
            disabled={tabs.length <= 1}
            onClick={() => {
              setCtx(null);
              onCloseOthers(ctxTab.id);
            }}
          >
            <span className="menu-label">关闭其他标签</span>
          </button>
          <button
            className="menu-dropdown-item"
            disabled={!hasRight}
            onClick={() => {
              setCtx(null);
              onCloseRight(ctxTab.id);
            }}
          >
            <span className="menu-label">关闭右侧标签</span>
          </button>
          <button
            className="menu-dropdown-item"
            onClick={() => {
              setCtx(null);
              onCloseAll();
            }}
          >
            <span className="menu-label">关闭全部标签</span>
          </button>
          <div className="menu-dropdown-sep" />
          <button
            className="menu-dropdown-item"
            onClick={() => {
              setCtx(null);
              onOpenInSecondPane(ctxTab.id);
            }}
          >
            <span className="menu-label">在右侧分屏对照打开</span>
          </button>
          <button
            className="menu-dropdown-item"
            onClick={() => {
              setCtx(null);
              onStartDiff(ctxTab.id);
            }}
          >
            <span className="menu-label">差异对比 (Diff)…</span>
          </button>
          <div className="menu-dropdown-sep" />
          <button
            className="menu-dropdown-item"
            disabled={ctxTab.isLargeFile}
            onClick={() => {
              setCtx(null);
              onSaveTab(ctxTab.id);
            }}
          >
            <span className="menu-label">保存</span>
            <span className="menu-shortcut">Ctrl+S</span>
          </button>
          <button
            className="menu-dropdown-item"
            disabled={!ctxTab.path}
            onClick={() => {
              setCtx(null);
              onReloadTab(ctxTab.id);
            }}
          >
            <span className="menu-label">从磁盘重新加载</span>
          </button>
          <div className="menu-dropdown-sep" />
          <button
            className="menu-dropdown-item"
            disabled={!ctxTab.path}
            onClick={() => {
              setCtx(null);
              if (ctxTab.path) onCopyPath(ctxTab.path);
            }}
          >
            <span className="menu-label">复制完整路径</span>
          </button>
          <button
            className="menu-dropdown-item"
            onClick={() => {
              setCtx(null);
              onCopyName(ctxTab.title);
            }}
          >
            <span className="menu-label">复制文件名</span>
          </button>
          <button
            className="menu-dropdown-item"
            disabled={!ctxTab.path}
            onClick={() => {
              setCtx(null);
              if (ctxTab.path) onRevealInExplorer(ctxTab.path);
            }}
          >
            <span className="menu-label">在资源管理器中显示</span>
          </button>
        </div>
      )}
    </div>
  );
}
