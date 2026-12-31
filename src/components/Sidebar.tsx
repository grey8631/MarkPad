import { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ask, open as openDialog } from '@tauri-apps/plugin-dialog';
import {
  ChevronDown,
  ChevronRight,
  FileCode,
  FileText,
  Folder,
  FolderOpen,
  ListTree,
  RefreshCw,
  Search,
} from 'lucide-react';
import type {
  DirEntryInfo,
  FileSearchMatch,
  OutlineItem,
  ReplaceInFilesResult,
  SearchInFilesResult,
} from '../types/editor';
import { isMarkdownFile } from '../utils/language';

export type SidebarTabKey = 'explorer' | 'search' | 'outline';

interface SidebarProps {
  visible: boolean;
  width: number;
  activeTab: SidebarTabKey;
  isMarkdown: boolean;
  isLargeFile: boolean;
  onChangeTab: (tab: SidebarTabKey) => void;
  rootFolder: string | null;
  activeFilePath: string | null;
  outline: OutlineItem[];
  onOpenFolder: () => void;
  onOpenFile: (path: string) => void;
  onOpenFileAtLine: (path: string, line: number) => void;
  onFilesModified: (paths: string[], summary: string) => void;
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

function parentDirOf(path: string | null): string | null {
  if (!path) return null;
  const idx = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
  return idx > 0 ? path.slice(0, idx) : null;
}

export function Sidebar({
  visible,
  width,
  activeTab,
  isMarkdown,
  isLargeFile,
  onChangeTab,
  rootFolder,
  activeFilePath,
  outline,
  onOpenFolder,
  onOpenFile,
  onOpenFileAtLine,
  onFilesModified,
  onSelectOutline,
}: SidebarProps) {
  const [entries, setEntries] = useState<DirEntryInfo[]>([]);
  const [loading, setLoading] = useState(false);

  // Find / Replace in Files state
  const [searchDir, setSearchDir] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [replaceText, setReplaceText] = useState<string>('');
  const [showReplaceInFiles, setShowReplaceInFiles] = useState<boolean>(false);
  const [fileFilter, setFileFilter] = useState<string>('');
  const [isRegex, setIsRegex] = useState<boolean>(false);
  const [caseSensitive, setCaseSensitive] = useState<boolean>(false);
  const [searching, setSearching] = useState<boolean>(false);
  const [replacing, setReplacing] = useState<boolean>(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<SearchInFilesResult | null>(null);

  useEffect(() => {
    if (!searchDir) {
      const def = rootFolder ?? parentDirOf(activeFilePath) ?? '';
      if (def) setSearchDir(def);
    }
  }, [rootFolder, activeFilePath, searchDir]);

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

  const pickSearchDir = useCallback(async () => {
    const selected = await openDialog({
      multiple: false,
      directory: true,
      title: '选择跨文件搜索目录',
    });
    if (typeof selected === 'string') {
      setSearchDir(selected);
    }
  }, []);

  const runSearch = useCallback(async () => {
    const targetDir = searchDir || rootFolder || parentDirOf(activeFilePath) || '';
    if (!targetDir) {
      setSearchErr('请先选择一个搜索目录');
      return;
    }
    if (!searchQuery.trim()) {
      setSearchResult(null);
      setSearchErr(null);
      return;
    }
    setSearching(true);
    setSearchErr(null);
    try {
      const res = await invoke<SearchInFilesResult>('search_in_files', {
        dir: targetDir,
        query: searchQuery,
        fileFilter,
        isRegex,
        caseSensitive,
        maxResults: 500,
      });
      setSearchResult(res);
    } catch (err) {
      setSearchErr(String(err));
      setSearchResult(null);
    } finally {
      setSearching(false);
    }
  }, [activeFilePath, caseSensitive, fileFilter, isRegex, rootFolder, searchDir, searchQuery]);

  const runReplaceAll = useCallback(async () => {
    const targetDir = searchDir || rootFolder || parentDirOf(activeFilePath) || '';
    if (!targetDir || !searchQuery) return;
    const confirmed = await ask(
      `确定在目录“${targetDir}”下将所有匹配“${searchQuery}”的内容替换为“${replaceText}”吗？此操作将直接修改磁盘文件（保留原编码与换行符）。`,
      {
        title: '跨文件批量替换',
        kind: 'warning',
        okLabel: '执行替换',
        cancelLabel: '取消',
      },
    );
    if (!confirmed) return;

    setReplacing(true);
    setSearchErr(null);
    try {
      const res = await invoke<ReplaceInFilesResult>('replace_in_files', {
        dir: targetDir,
        query: searchQuery,
        replaceText,
        fileFilter,
        isRegex,
        caseSensitive,
      });
      onFilesModified(
        res.modifiedPaths,
        `已在 ${res.replacedFiles} 个文件中替换 ${res.replacedCount} 处匹配`,
      );
      if (res.replacedFiles > 0) {
        void runSearch();
      }
    } catch (err) {
      setSearchErr(String(err));
    } finally {
      setReplacing(false);
    }
  }, [activeFilePath, caseSensitive, fileFilter, isRegex, onFilesModified, replaceText, rootFolder, runSearch, searchDir, searchQuery]);

  const groupedMatches = useMemo(() => {
    if (!searchResult) return [];
    const map = new Map<string, { path: string; relativePath: string; items: FileSearchMatch[] }>();
    for (const m of searchResult.matches) {
      let bucket = map.get(m.path);
      if (!bucket) {
        bucket = { path: m.path, relativePath: m.relativePath, items: [] };
        map.set(m.path, bucket);
      }
      bucket.items.push(m);
    }
    return Array.from(map.values());
  }, [searchResult]);

  if (!visible) return null;

  const showOutlineTab = isMarkdown && !isLargeFile;
  const folderName = rootFolder ? rootFolder.split(/[/\\]/).filter(Boolean).pop() ?? rootFolder : '';

  return (
    <aside className="sidebar" style={{ width }}>
      <div className="sidebar-tabs">
        <button
          className={`sidebar-tab${activeTab === 'explorer' ? ' active' : ''}`}
          onClick={() => onChangeTab('explorer')}
        >
          <FolderOpen size={13} />
          <span>文件</span>
        </button>
        <button
          className={`sidebar-tab${activeTab === 'search' ? ' active' : ''}`}
          onClick={() => onChangeTab('search')}
        >
          <Search size={13} />
          <span>搜索</span>
        </button>
        {showOutlineTab && (
          <button
            className={`sidebar-tab${activeTab === 'outline' ? ' active' : ''}`}
            onClick={() => onChangeTab('outline')}
          >
            <ListTree size={13} />
            <span>大纲</span>
          </button>
        )}
      </div>

      {activeTab === 'explorer' && (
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
      )}

      {activeTab === 'search' && (
        <div className="fif-panel">
          <div className="fif-form">
            <div className="fif-row">
              <button
                className="toggle-chip"
                style={{ width: 22, minWidth: 22, padding: 0 }}
                onClick={() => setShowReplaceInFiles((v) => !v)}
                title={showReplaceInFiles ? '隐藏跨文件替换' : '展开跨文件替换'}
              >
                {showReplaceInFiles ? '▾' : '▸'}
              </button>
              <input
                className="find-input"
                placeholder="搜索关键词…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void runSearch();
                  }
                }}
              />
              <button
                className={`toggle-chip${caseSensitive ? ' active' : ''}`}
                onClick={() => setCaseSensitive((v) => !v)}
                title="区分大小写"
              >
                Aa
              </button>
              <button
                className={`toggle-chip${isRegex ? ' active' : ''}`}
                onClick={() => setIsRegex((v) => !v)}
                title="正则表达式"
              >
                .*
              </button>
            </div>
            {showReplaceInFiles && (
              <div className="fif-row">
                <input
                  className="find-input"
                  placeholder="替换为…"
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                />
                <button
                  className="find-action-btn"
                  disabled={replacing || !searchQuery}
                  onClick={() => void runReplaceAll()}
                >
                  {replacing ? '替换中' : '全部替换'}
                </button>
              </div>
            )}
            <input
              className="find-input"
              placeholder="文件过滤（如 *.c;*.h;*.md）"
              value={fileFilter}
              onChange={(e) => setFileFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void runSearch();
                }
              }}
            />
            <div className="fif-row">
              <input
                className="find-input"
                placeholder="搜索目录…"
                value={searchDir}
                onChange={(e) => setSearchDir(e.target.value)}
                title={searchDir}
              />
              <button className="find-action-btn" onClick={() => void pickSearchDir()} title="选择目录">
                浏览
              </button>
            </div>
            <button
              className="primary-btn"
              style={{ width: '100%', justifyContent: 'center' }}
              disabled={searching || !searchQuery.trim()}
              onClick={() => void runSearch()}
            >
              <Search size={13} />
              <span>{searching ? '正在搜索…' : '开始搜索'}</span>
            </button>
            {searchErr && <div className="find-error">{searchErr}</div>}
            {searchResult && (
              <div className="fif-summary">
                找到 <strong>{searchResult.matches.length}</strong> 处匹配 · 已扫描{' '}
                {searchResult.scannedFiles} 个文件
                {searchResult.truncated && '（已截断）'}
              </div>
            )}
          </div>
          <div className="sidebar-content">
            {groupedMatches.map((group) => (
              <div key={group.path} className="fif-group">
                <div className="fif-group-title" title={group.path}>
                  <span className="fif-group-name">{group.relativePath}</span>
                  <span className="fif-group-count">{group.items.length}</span>
                </div>
                {group.items.map((m, idx) => (
                  <div
                    key={`${m.lineNumber}-${m.col}-${idx}`}
                    className="fif-match"
                    onClick={() => onOpenFileAtLine(m.path, m.lineNumber)}
                    title={`跳转到 ${m.relativePath} 第 ${m.lineNumber} 行`}
                  >
                    <span className="fif-match-line">{m.lineNumber}</span>
                    <span className="fif-match-text">{m.preview}</span>
                  </div>
                ))}
              </div>
            ))}
            {searchResult && searchResult.matches.length === 0 && (
              <div className="sidebar-empty">未找到匹配结果</div>
            )}
          </div>
        </div>
      )}

      {showOutlineTab && activeTab === 'outline' && (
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
