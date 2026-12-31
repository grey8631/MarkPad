import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import {
  ChevronDown,
  ChevronRight,
  FileCode,
  FileText,
  Folder,
  FolderOpen,
  ListTree,
  RefreshCw,
} from 'lucide-react';
import type { DirEntryInfo, OutlineItem } from '../types/editor';
import { isMarkdownFile } from '../utils/language';

interface SidebarProps {
  visible: boolean;
  width: number;
  activeTab: 'explorer' | 'outline';
  onChangeTab: (tab: 'explorer' | 'outline') => void;
  rootFolder: string | null;
  activeFilePath: string | null;
  outline: OutlineItem[];
  onOpenFolder: () => void;
  onOpenFile: (path: string) => void;
  onSelectOutline: (item: OutlineItem) => void;
}

interface TreeNodeProps {
  entry: DirEntryInfo;
  depth: number;
  activeFilePath: string | null;
  onOpenFile: (path: string) => void;
}

function TreeNode({ entry, depth, activeFilePath, onOpenFile }: TreeNodeProps) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<DirEntryInfo[] | null>(null);
  const [loading, setLoading] = useState(false);

  const toggleDir = useCallback(async () => {
    if (!entry.isDir) {
      onOpenFile(entry.path);
      return;
    }
    if (!expanded && children === null) {
      setLoading(true);
      try {
        const list = await invoke<DirEntryInfo[]>('read_dir_entries', { path: entry.path });
        setChildren(list);
      } catch {
        setChildren([]);
      } finally {
        setLoading(false);
      }
    }
    setExpanded((prev) => !prev);
  }, [entry, expanded, children, onOpenFile]);

  const isSelected = !entry.isDir && activeFilePath === entry.path;
  const isMd = !entry.isDir && isMarkdownFile(entry.name);

  return (
    <>
      <div
        className={`tree-row${isSelected ? ' active' : ''}`}
        style={{ paddingLeft: 10 + depth * 14 }}
        onClick={toggleDir}
        title={entry.path}
      >
        {entry.isDir ? (
          <>
            {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            {expanded ? (
              <FolderOpen size={14} style={{ color: '#eab308', flexShrink: 0 }} />
            ) : (
              <Folder size={14} style={{ color: '#eab308', flexShrink: 0 }} />
            )}
          </>
        ) : (
          <>
            <span style={{ width: 13, flexShrink: 0 }} />
            {isMd ? (
              <FileText size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            ) : (
              <FileCode size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            )}
          </>
        )}
        <span className="tree-name">{entry.name}</span>
      </div>
      {expanded && loading && (
        <div
          className="tree-row"
          style={{ paddingLeft: 26 + depth * 14, color: 'var(--text-muted)', fontSize: 11.5 }}
        >
          加载中…
        </div>
      )}
      {expanded &&
        children &&
        children.map((child) => (
          <TreeNode
            key={child.path}
            entry={child}
            depth={depth + 1}
            activeFilePath={activeFilePath}
            onOpenFile={onOpenFile}
          />
        ))}
    </>
  );
}

export function Sidebar({
  visible,
  width,
  activeTab,
  onChangeTab,
  rootFolder,
  activeFilePath,
  outline,
  onOpenFolder,
  onOpenFile,
  onSelectOutline,
}: SidebarProps) {
  const [entries, setEntries] = useState<DirEntryInfo[]>([]);
  const [loading, setLoading] = useState(false);

  const loadRoot = useCallback(async (folder: string) => {
    setLoading(true);
    try {
      const list = await invoke<DirEntryInfo[]>('read_dir_entries', { path: folder });
      setEntries(list);
    } catch {
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (rootFolder) {
      void loadRoot(rootFolder);
    } else {
      setEntries([]);
    }
  }, [rootFolder, loadRoot]);

  if (!visible) return null;

  const folderName = rootFolder ? rootFolder.split(/[/\\]/).filter(Boolean).pop() ?? rootFolder : '';

  return (
    <aside className="sidebar" style={{ width }}>
      <div className="sidebar-tabs">
        <button
          className={`sidebar-tab${activeTab === 'explorer' ? ' active' : ''}`}
          onClick={() => onChangeTab('explorer')}
        >
          <FolderOpen size={14} />
          <span>文件</span>
        </button>
        <button
          className={`sidebar-tab${activeTab === 'outline' ? ' active' : ''}`}
          onClick={() => onChangeTab('outline')}
        >
          <ListTree size={14} />
          <span>大纲</span>
        </button>
      </div>

      {activeTab === 'explorer' ? (
        <>
          {rootFolder ? (
            <>
              <div className="sidebar-header">
                <span className="sidebar-root-path" title={rootFolder}>
                  {folderName}
                </span>
                <div style={{ display: 'flex', gap: 2 }}>
                  <button
                    className="icon-btn"
                    style={{ height: 22, minWidth: 22, padding: 0 }}
                    onClick={() => void loadRoot(rootFolder)}
                    title="刷新目录"
                  >
                    <RefreshCw size={12} />
                  </button>
                  <button
                    className="icon-btn"
                    style={{ height: 22, minWidth: 22, padding: 0 }}
                    onClick={onOpenFolder}
                    title="切换文件夹"
                  >
                    <FolderOpen size={12} />
                  </button>
                </div>
              </div>
              <div className="sidebar-content">
                {loading ? (
                  <div className="sidebar-empty">正在读取目录…</div>
                ) : entries.length === 0 ? (
                  <div className="sidebar-empty">目录为空</div>
                ) : (
                  entries.map((entry) => (
                    <TreeNode
                      key={entry.path}
                      entry={entry}
                      depth={0}
                      activeFilePath={activeFilePath}
                      onOpenFile={onOpenFile}
                    />
                  ))
                )}
              </div>
            </>
          ) : (
            <div className="sidebar-empty">
              <FolderOpen size={28} style={{ opacity: 0.45 }} />
              <div>打开一个文件夹以浏览代码与 Markdown 笔记</div>
              <button className="primary-btn" onClick={onOpenFolder}>
                打开文件夹
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="sidebar-content">
          {outline.length === 0 ? (
            <div className="sidebar-empty">
              <ListTree size={26} style={{ opacity: 0.4 }} />
              <div>当前文档暂无 Markdown 标题大纲</div>
            </div>
          ) : (
            outline.map((item) => (
              <div
                key={`${item.index}-${item.line}`}
                className={`outline-item outline-level-${item.level}`}
                style={{ paddingLeft: 10 + (item.level - 1) * 14 }}
                onClick={() => onSelectOutline(item)}
                title={`跳转到第 ${item.line} 行`}
              >
                <span className="outline-text">{item.text}</span>
                <span className="outline-line">{item.line}</span>
              </div>
            ))
          )}
        </div>
      )}
    </aside>
  );
}
