import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { ask, open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
import { Info } from 'lucide-react';
import { CodeEditor, type CodeEditorHandle } from './components/CodeEditor';
import { WysiwygEditor, type WysiwygEditorHandle } from './components/WysiwygEditor';
import { SplitView, type SplitViewHandle } from './components/SplitView';
import { FindReplaceBar } from './components/FindReplaceBar';
import { Sidebar } from './components/Sidebar';
import { TabBar } from './components/TabBar';
import { Toolbar } from './components/Toolbar';
import { LargeFileBanner } from './components/LargeFileBanner';
import { StatusBar } from './components/StatusBar';
import type {
  ChunkData,
  EncodingType,
  FileData,
  LanguageId,
  LargeFileMatch,
  LineEnding,
  OutlineItem,
  SaveResult,
  SearchState,
  TabDocument,
  ThemeMode,
  ViewMode,
} from './types/editor';
import {
  WYSIWYG_SOFT_LIMIT,
  detectLanguage,
  formatBytes,
  isMarkdownFile,
} from './utils/language';
import { extractOutline } from './utils/markdown';

const DEFAULT_CHUNK_SIZE = 512 * 1024;

const WELCOME_MARKDOWN = `# 欢迎使用 MarkPad

> **轻量级代码记事本** × **所见即所得 Markdown 编辑器**

MarkPad 是一款基于 **Tauri 2 + WebView2** 构建的轻量级桌面编辑器，专为写代码、看日志和记 Markdown 笔记而设计。

## 核心特性

- **三模式一键切换（\`Ctrl+/\`）**：
  - **即时渲染**：所见即所得的 Markdown 写作体验（试试输入 \`/\` 呼出快捷菜单）
  - **分栏预览**：左侧 CodeMirror 6 源码编辑，右侧实时渲染且滚动同步
  - **源码模式**：行号、代码折叠、括号匹配、多语言语法高亮
- **编码识别与转换**：自动识别 \`UTF-8\`、\`UTF-8 BOM\`、\`GBK/GB2312\`、\`UTF-16LE/BE\`，点击右下角状态栏即可重新打开或转换保存。
- **正则查找替换（\`Ctrl+F\` / \`Ctrl+H\`）**：支持区分大小写、全词匹配与正则表达式。
- **大文件优化**：超过 10 MB 自动切换分块只读模式，支持 Rust 原生流式正则搜索。

## 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| \`Ctrl+N\` / \`Ctrl+O\` | 新建 / 打开文件 |
| \`Ctrl+Shift+O\` | 打开工作区文件夹 |
| \`Ctrl+S\` / \`Ctrl+Shift+S\` | 保存 / 另存为 |
| \`Ctrl+/\` | 循环切换编辑模式 |
| \`Ctrl+F\` / \`Ctrl+H\` | 查找 / 替换 |
| \`Ctrl+B\` | 显示或隐藏侧边栏 |
| \`Alt+Z\` | 自动换行开关 |

## 代码示例（STM32 FreeRTOS）

\`\`\`c
void vTaskLED(void *pvParameters) {
    for (;;) {
        HAL_GPIO_TogglePin(LED_GPIO_Port, LED_Pin);
        vTaskDelay(pdMS_TO_TICKS(500));
    }
}
\`\`\`

## 待办清单

- [x] 支持 Markdown 即时渲染、分栏与源码模式
- [x] 支持 C/C++、Python、Rust、JSON 等语法高亮
- [x] 支持 GBK 中文文件自动识别（兼容 Keil / STM32 工程文件）
- [ ] 把你的笔记或代码文件拖入窗口试试吧！
`;

let nextTabSeq = 1;
function makeTabId(): string {
  return `tab-${nextTabSeq++}`;
}

function createWelcomeTab(): TabDocument {
  return {
    id: makeTabId(),
    title: '欢迎使用.md',
    path: null,
    content: WELCOME_MARKDOWN,
    savedContent: WELCOME_MARKDOWN,
    isDirty: false,
    encoding: 'UTF-8',
    lineEnding: 'CRLF',
    language: 'markdown',
    viewMode: 'wysiwyg',
    sizeBytes: WELCOME_MARKDOWN.length,
    isLargeFile: false,
    chunkOffset: 0,
    chunkLength: WELCOME_MARKDOWN.length,
    hasMore: false,
    cursorLine: 1,
    cursorCol: 1,
    selectionLen: 0,
    reloadVersion: 0,
    isWelcome: true,
  };
}

function createBlankTab(index: number): TabDocument {
  return {
    id: makeTabId(),
    title: `未命名-${index}.md`,
    path: null,
    content: '',
    savedContent: '',
    isDirty: false,
    encoding: 'UTF-8',
    lineEnding: 'CRLF',
    language: 'markdown',
    viewMode: 'wysiwyg',
    sizeBytes: 0,
    isLargeFile: false,
    chunkOffset: 0,
    chunkLength: 0,
    hasMore: false,
    cursorLine: 1,
    cursorCol: 1,
    selectionLen: 0,
    reloadVersion: 0,
  };
}

function compileRegex(s: SearchState): { regex: RegExp | null; error: string | null } {
  if (!s.query) return { regex: null, error: null };
  try {
    const escaped = s.isRegex ? s.query : s.query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const source = s.wholeWord ? `\\b(?:${escaped})\\b` : escaped;
    return { regex: new RegExp(source, s.caseSensitive ? 'g' : 'gi'), error: null };
  } catch (e) {
    return { regex: null, error: (e as Error).message };
  }
}

export default function App() {
  const [tabs, setTabs] = useState<TabDocument[]>(() => [createWelcomeTab()]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0].id);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('markpad-theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [wordWrap, setWordWrap] = useState<boolean>(true);
  const [sidebarVisible, setSidebarVisible] = useState<boolean>(true);
  const [sidebarTab, setSidebarTab] = useState<'explorer' | 'outline'>('outline');
  const [sidebarWidth, setSidebarWidth] = useState<number>(240);
  const [rootFolder, setRootFolder] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  // Find / Replace state
  const [findOpen, setFindOpen] = useState<boolean>(false);
  const [showReplace, setShowReplace] = useState<boolean>(false);
  const [searchState, setSearchState] = useState<SearchState>({
    query: '',
    replaceText: '',
    caseSensitive: false,
    wholeWord: false,
    isRegex: false,
  });
  const [matchCurrent, setMatchCurrent] = useState<number>(0);
  const [matchTotal, setMatchTotal] = useState<number>(0);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [largeMatches, setLargeMatches] = useState<LargeFileMatch[]>([]);
  const [isSearchingLarge, setIsSearchingLarge] = useState<boolean>(false);

  const codeEditorRef = useRef<CodeEditorHandle>(null);
  const splitViewRef = useRef<SplitViewHandle>(null);
  const wysiwygRef = useRef<WysiwygEditorHandle>(null);
  const untitledCountRef = useRef<number>(1);
  const toastTimerRef = useRef<number | null>(null);
  const tabsRef = useRef(tabs);
  const activeTabIdRef = useRef(activeTabId);

  tabsRef.current = tabs;
  activeTabIdRef.current = activeTabId;

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId],
  );

  const activeIsMarkdown =
    activeTab.language === 'markdown' || (activeTab.path ? isMarkdownFile(activeTab.path) : isMarkdownFile(activeTab.title));

  const outline = useMemo(
    () => (activeIsMarkdown && !activeTab.isLargeFile ? extractOutline(activeTab.content) : []),
    [activeIsMarkdown, activeTab.isLargeFile, activeTab.content],
  );

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('markpad-theme', theme);
  }, [theme]);

  useEffect(() => {
    document.title = activeTab
      ? `${activeTab.isDirty ? '● ' : ''}${activeTab.title} - MarkPad`
      : 'MarkPad';
  }, [activeTab]);

  const updateTab = useCallback((id: string, updater: (tab: TabDocument) => TabDocument) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? updater(t) : t)));
  }, []);

  const getActiveCodeHandle = useCallback((): CodeEditorHandle | null => {
    if (activeTab.viewMode === 'split') return splitViewRef.current?.code() ?? null;
    if (activeTab.viewMode === 'source') return codeEditorRef.current;
    return null;
  }, [activeTab.viewMode]);

  const openFilePath = useCallback(
    async (filePath: string, forcedEncoding?: EncodingType, targetTabId?: string) => {
      try {
        const data = await invoke<FileData>('open_file', {
          path: filePath,
          forcedEncoding: forcedEncoding ?? null,
        });

        const lang = detectLanguage(data.path);
        const isMd = lang === 'markdown';
        const defaultMode: ViewMode =
          data.isLargeFile || !isMd || data.sizeBytes > WYSIWYG_SOFT_LIMIT
            ? 'source'
            : 'wysiwyg';

        setTabs((prev) => {
          const existing = targetTabId
            ? prev.find((t) => t.id === targetTabId)
            : prev.find((t) => t.path === data.path);

          if (existing) {
            setActiveTabId(existing.id);
            return prev.map((t) =>
              t.id === existing.id
                ? {
                    ...t,
                    title: data.name,
                    path: data.path,
                    content: data.content,
                    savedContent: data.content,
                    isDirty: false,
                    encoding: data.encoding,
                    lineEnding: data.lineEnding,
                    language: lang,
                    viewMode: targetTabId ? t.viewMode : defaultMode,
                    sizeBytes: data.sizeBytes,
                    isLargeFile: data.isLargeFile,
                    chunkOffset: data.chunkOffset,
                    chunkLength: data.chunkLength,
                    hasMore: data.hasMore,
                    cursorLine: 1,
                    cursorCol: 1,
                    selectionLen: 0,
                    reloadVersion: t.reloadVersion + 1,
                    isWelcome: false,
                  }
                : t,
            );
          }

          const newTab: TabDocument = {
            id: makeTabId(),
            title: data.name,
            path: data.path,
            content: data.content,
            savedContent: data.content,
            isDirty: false,
            encoding: data.encoding,
            lineEnding: data.lineEnding,
            language: lang,
            viewMode: defaultMode,
            sizeBytes: data.sizeBytes,
            isLargeFile: data.isLargeFile,
            chunkOffset: data.chunkOffset,
            chunkLength: data.chunkLength,
            hasMore: data.hasMore,
            cursorLine: 1,
            cursorCol: 1,
            selectionLen: 0,
            reloadVersion: 0,
          };

          // Replace untouched welcome tab when opening first real file
          if (prev.length === 1 && prev[0].isWelcome && !prev[0].isDirty) {
            setActiveTabId(newTab.id);
            return [newTab];
          }

          setActiveTabId(newTab.id);
          return [...prev, newTab];
        });

        if (forcedEncoding) {
          showToast(`已使用 ${data.encoding} 重新打开`);
        } else if (data.isLargeFile) {
          showToast(`大文件 (${formatBytes(data.sizeBytes)}) 已进入分块只读模式`);
        } else if (isMd && data.sizeBytes > WYSIWYG_SOFT_LIMIT) {
          showToast('Markdown 文件较大，已默认使用源码模式以保持流畅');
        }
      } catch (err) {
        showToast(String(err), true);
      }
    },
    [showToast],
  );

  const handleNewTab = useCallback(() => {
    const tab = createBlankTab(untitledCountRef.current++);
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
  }, []);

  const handleOpenFileDialog = useCallback(async () => {
    const selected = await openDialog({
      multiple: true,
      directory: false,
      title: '打开文件',
    });
    if (!selected) return;
    const paths = Array.isArray(selected) ? selected : [selected];
    for (const p of paths) {
      await openFilePath(p);
    }
  }, [openFilePath]);

  const handleOpenFolderDialog = useCallback(async () => {
    const selected = await openDialog({
      multiple: false,
      directory: true,
      title: '打开工作区文件夹',
    });
    if (typeof selected === 'string') {
      setRootFolder(selected);
      setSidebarVisible(true);
      setSidebarTab('explorer');
    }
  }, []);

  const saveTab = useCallback(
    async (tab: TabDocument, forceSaveAs = false): Promise<boolean> => {
      if (tab.isLargeFile) {
        showToast('大文件分块只读模式暂不支持直接保存', true);
        return false;
      }

      let targetPath = forceSaveAs ? null : tab.path;
      if (!targetPath) {
        const chosen = await saveDialog({
          defaultPath: tab.title,
          title: '保存文件',
          filters: [
            { name: 'Markdown', extensions: ['md', 'markdown'] },
            { name: '源代码 / 文本', extensions: ['txt', 'c', 'h', 'cpp', 'hpp', 'js', 'ts', 'py', 'rs', 'json', 'html', 'css', 'xml', 'sql', 'log'] },
            { name: '所有文件', extensions: ['*'] },
          ],
        });
        if (!chosen) return false;
        targetPath = chosen;
      }

      try {
        const res = await invoke<SaveResult>('save_file', {
          path: targetPath,
          content: tab.content,
          encoding: tab.encoding,
          lineEnding: tab.lineEnding,
        });
        const newName = targetPath.split(/[/\\]/).pop() ?? tab.title;
        const newLang = detectLanguage(targetPath);
        updateTab(tab.id, (t) => ({
          ...t,
          title: newName,
          path: targetPath,
          language: newLang,
          savedContent: t.content,
          isDirty: false,
          sizeBytes: res.sizeBytes,
          isWelcome: false,
        }));
        showToast(`已保存 ${newName} (${tab.encoding}, ${tab.lineEnding})`);
        return true;
      } catch (err) {
        showToast(String(err), true);
        return false;
      }
    },
    [showToast, updateTab],
  );

  const handleCloseTab = useCallback(
    async (id: string) => {
      const target = tabsRef.current.find((t) => t.id === id);
      if (!target) return;

      if (target.isDirty) {
        const shouldClose = await ask(`“${target.title}” 有未保存的更改，确定放弃并关闭吗？`, {
          title: '未保存更改',
          kind: 'warning',
          okLabel: '放弃并关闭',
          cancelLabel: '取消',
        });
        if (!shouldClose) return;
      }

      setTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === id);
        if (idx === -1) return prev;
        const next = prev.filter((t) => t.id !== id);
        if (next.length === 0) {
          const fresh = createBlankTab(untitledCountRef.current++);
          setActiveTabId(fresh.id);
          return [fresh];
        }
        if (activeTabIdRef.current === id) {
          const fallback = next[Math.min(idx, next.length - 1)];
          setActiveTabId(fallback.id);
        }
        return next;
      });
    },
    [],
  );

  const handleContentChange = useCallback(
    (value: string) => {
      updateTab(activeTabIdRef.current, (t) => {
        if (t.content === value) return t;
        return {
          ...t,
          content: value,
          isDirty: value !== t.savedContent,
          sizeBytes: value.length,
        };
      });
    },
    [updateTab],
  );

  const handleCursorChange = useCallback(
    (line: number, col: number, selectionLen: number) => {
      updateTab(activeTabIdRef.current, (t) => {
        if (t.cursorLine === line && t.cursorCol === col && t.selectionLen === selectionLen) {
          return t;
        }
        return { ...t, cursorLine: line, cursorCol: col, selectionLen };
      });
    },
    [updateTab],
  );

  const handleChangeViewMode = useCallback(
    (mode: ViewMode) => {
      if (mode !== 'source' && (!activeIsMarkdown || activeTab.isLargeFile)) return;
      updateTab(activeTab.id, (t) => ({ ...t, viewMode: mode }));
    },
    [activeIsMarkdown, activeTab.id, activeTab.isLargeFile, updateTab],
  );

  const handleCycleViewMode = useCallback(() => {
    if (!activeIsMarkdown || activeTab.isLargeFile) return;
    const order: ViewMode[] = ['wysiwyg', 'split', 'source'];
    const idx = order.indexOf(activeTab.viewMode);
    handleChangeViewMode(order[(idx + 1) % order.length]);
  }, [activeIsMarkdown, activeTab.isLargeFile, activeTab.viewMode, handleChangeViewMode]);

  // Large file chunk navigation
  const loadChunk = useCallback(
    async (offset: number, append: boolean) => {
      if (!activeTab.path) return;
      try {
        const chunk = await invoke<ChunkData>('read_file_chunk', {
          path: activeTab.path,
          offset: Math.max(0, offset),
          maxBytes: DEFAULT_CHUNK_SIZE,
          encoding: activeTab.encoding,
        });
        updateTab(activeTab.id, (t) => ({
          ...t,
          content: append ? t.content + chunk.content : chunk.content,
          savedContent: append ? t.content + chunk.content : chunk.content,
          chunkOffset: append ? t.chunkOffset : chunk.offset,
          chunkLength: append ? t.chunkLength + chunk.byteLength : chunk.byteLength,
          hasMore: chunk.hasMore,
          isDirty: false,
        }));
      } catch (err) {
        showToast(String(err), true);
      }
    },
    [activeTab.encoding, activeTab.id, activeTab.path, showToast, updateTab],
  );

  const handleSearchLargeFile = useCallback(async () => {
    if (!activeTab.path || !searchState.query) return;
    setIsSearchingLarge(true);
    setSearchError(null);
    try {
      const results = await invoke<LargeFileMatch[]>('search_large_file', {
        path: activeTab.path,
        query: searchState.query,
        isRegex: searchState.isRegex,
        caseSensitive: searchState.caseSensitive,
        encoding: activeTab.encoding,
        maxResults: 200,
      });
      setLargeMatches(results);
      if (results.length === 0) {
        showToast('全文搜索无匹配结果');
      }
    } catch (err) {
      setSearchError(String(err));
      setLargeMatches([]);
    } finally {
      setIsSearchingLarge(false);
    }
  }, [activeTab.encoding, activeTab.path, searchState, showToast]);

  const handleJumpLargeMatch = useCallback(
    async (match: LargeFileMatch) => {
      await loadChunk(match.byteOffset, false);
      showToast(`已跳转到第 ${match.lineNumber} 行附近`);
    },
    [loadChunk, showToast],
  );

  // Sync Find/Replace query into active CodeMirror editor or WYSIWYG match count
  useEffect(() => {
    if (!findOpen) {
      getActiveCodeHandle()?.clearSearch();
      setMatchCurrent(0);
      setMatchTotal(0);
      setSearchError(null);
      return;
    }
    if (activeTab.isLargeFile) return;

    const handle = getActiveCodeHandle();
    if (handle) {
      const res = handle.applySearch(searchState);
      setMatchCurrent(res.current);
      setMatchTotal(res.total);
      setSearchError(res.error);
    } else {
      const { regex, error } = compileRegex(searchState);
      setSearchError(error);
      if (!regex) {
        setMatchCurrent(0);
        setMatchTotal(0);
      } else {
        const matches = activeTab.content.match(regex);
        setMatchTotal(matches ? matches.length : 0);
        setMatchCurrent(matches && matches.length > 0 ? 1 : 0);
      }
    }
  }, [findOpen, searchState, activeTab.viewMode, activeTab.id, activeTab.isLargeFile, activeTab.content, getActiveCodeHandle]);

  const handleFindNext = useCallback(() => {
    const handle = getActiveCodeHandle();
    if (handle) {
      const res = handle.findNextMatch();
      setMatchCurrent(res.current);
      setMatchTotal(res.total);
    } else if (matchTotal > 0) {
      setMatchCurrent((prev) => (prev % matchTotal) + 1);
    }
  }, [getActiveCodeHandle, matchTotal]);

  const handleFindPrev = useCallback(() => {
    const handle = getActiveCodeHandle();
    if (handle) {
      const res = handle.findPrevMatch();
      setMatchCurrent(res.current);
      setMatchTotal(res.total);
    } else if (matchTotal > 0) {
      setMatchCurrent((prev) => (prev <= 1 ? matchTotal : prev - 1));
    }
  }, [getActiveCodeHandle, matchTotal]);

  const handleReplace = useCallback(() => {
    const handle = getActiveCodeHandle();
    if (handle) {
      const res = handle.replaceCurrentMatch(searchState);
      setMatchCurrent(res.current);
      setMatchTotal(res.total);
    } else {
      const { regex, error } = compileRegex(searchState);
      if (error || !regex) return;
      const single = new RegExp(regex.source, searchState.caseSensitive ? '' : 'i');
      const next = activeTab.content.replace(single, searchState.replaceText);
      if (next !== activeTab.content) {
        updateTab(activeTab.id, (t) => ({
          ...t,
          content: next,
          isDirty: next !== t.savedContent,
          reloadVersion: t.reloadVersion + 1,
        }));
      }
    }
  }, [activeTab.content, activeTab.id, getActiveCodeHandle, searchState, updateTab]);

  const handleReplaceAll = useCallback(() => {
    const handle = getActiveCodeHandle();
    if (handle) {
      const res = handle.replaceAllMatches(searchState);
      if (res.error) {
        setSearchError(res.error);
      } else {
        setMatchCurrent(0);
        setMatchTotal(0);
        showToast(`已替换 ${res.replaced} 处匹配`);
      }
    } else {
      const { regex, error } = compileRegex(searchState);
      if (error || !regex) return;
      const matches = activeTab.content.match(regex);
      const count = matches ? matches.length : 0;
      if (count > 0) {
        const next = activeTab.content.replace(regex, searchState.replaceText);
        updateTab(activeTab.id, (t) => ({
          ...t,
          content: next,
          isDirty: next !== t.savedContent,
          reloadVersion: t.reloadVersion + 1,
        }));
        showToast(`已替换 ${count} 处匹配`);
      }
    }
  }, [activeTab.content, activeTab.id, getActiveCodeHandle, searchState, showToast, updateTab]);

  const handleSelectOutline = useCallback(
    (item: OutlineItem) => {
      if (activeTab.viewMode === 'wysiwyg') {
        wysiwygRef.current?.scrollToHeadingIndex(item.index);
      } else if (activeTab.viewMode === 'split') {
        splitViewRef.current?.scrollToHeadingIndex(item.index, item.line);
      } else {
        codeEditorRef.current?.scrollToLine(item.line);
      }
    },
    [activeTab.viewMode],
  );

  // Startup files passed via CLI args
  useEffect(() => {
    invoke<string[]>('get_startup_files')
      .then(async (paths) => {
        for (const p of paths) {
          await openFilePath(p);
        }
      })
      .catch(() => {});
  }, [openFilePath]);

  // Tauri v2 Drag & Drop files
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    getCurrentWebview()
      .onDragDropEvent(async (event) => {
        const p = event.payload;
        if (p.type === 'enter' || p.type === 'over') {
          setIsDraggingFile(true);
        } else if (p.type === 'leave') {
          setIsDraggingFile(false);
        } else if (p.type === 'drop') {
          setIsDraggingFile(false);
          for (const filePath of p.paths) {
            await openFilePath(filePath);
          }
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, [openFilePath]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;

      if (ctrl && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewTab();
      } else if (ctrl && e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        void handleOpenFolderDialog();
      } else if (ctrl && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        void handleOpenFileDialog();
      } else if (ctrl && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveTab(activeTab, true);
      } else if (ctrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void saveTab(activeTab, false);
      } else if (ctrl && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        void handleCloseTab(activeTab.id);
      } else if (ctrl && e.key === 'Tab') {
        e.preventDefault();
        const curIdx = tabs.findIndex((t) => t.id === activeTab.id);
        const nextIdx = e.shiftKey
          ? (curIdx - 1 + tabs.length) % tabs.length
          : (curIdx + 1) % tabs.length;
        setActiveTabId(tabs[nextIdx].id);
      } else if (ctrl && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFindOpen(true);
        setShowReplace(false);
      } else if (ctrl && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setFindOpen(true);
        setShowReplace(true);
      } else if (ctrl && e.key === '/') {
        e.preventDefault();
        handleCycleViewMode();
      } else if (ctrl && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarVisible((v) => !v);
      } else if (e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setWordWrap((w) => !w);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    handleCloseTab,
    handleCycleViewMode,
    handleNewTab,
    handleOpenFileDialog,
    handleOpenFolderDialog,
    saveTab,
    tabs,
  ]);

  const startSidebarResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;

    const onMove = (ev: MouseEvent) => {
      setSidebarWidth(Math.max(160, Math.min(480, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [sidebarWidth]);

  const showSoftLimitBanner =
    activeIsMarkdown &&
    !activeTab.isLargeFile &&
    activeTab.sizeBytes > WYSIWYG_SOFT_LIMIT &&
    activeTab.viewMode === 'source';

  return (
    <div className="app-shell">
      <Toolbar
        sidebarVisible={sidebarVisible}
        viewMode={activeTab.viewMode}
        isMarkdown={activeIsMarkdown}
        isLargeFile={activeTab.isLargeFile}
        wordWrap={wordWrap}
        theme={theme}
        canSave={!activeTab.isLargeFile}
        onToggleSidebar={() => setSidebarVisible((v) => !v)}
        onNew={handleNewTab}
        onOpenFile={() => void handleOpenFileDialog()}
        onOpenFolder={() => void handleOpenFolderDialog()}
        onSave={() => void saveTab(activeTab, false)}
        onChangeViewMode={handleChangeViewMode}
        onToggleFind={() => setFindOpen((o) => !o)}
        onToggleWordWrap={() => setWordWrap((w) => !w)}
        onToggleTheme={() => setTheme((th) => (th === 'light' ? 'dark' : 'light'))}
      />

      <div className="main-area">
        <Sidebar
          visible={sidebarVisible}
          width={sidebarWidth}
          activeTab={sidebarTab}
          onChangeTab={setSidebarTab}
          rootFolder={rootFolder}
          activeFilePath={activeTab.path}
          outline={outline}
          onOpenFolder={() => void handleOpenFolderDialog()}
          onOpenFile={(p) => void openFilePath(p)}
          onSelectOutline={handleSelectOutline}
        />
        {sidebarVisible && <div className="resizer-v" onMouseDown={startSidebarResize} />}

        <main className="editor-column">
          <TabBar
            tabs={tabs}
            activeTabId={activeTab.id}
            onSelect={(id) => {
              setActiveTabId(id);
              setLargeMatches([]);
            }}
            onClose={(id) => void handleCloseTab(id)}
            onNew={handleNewTab}
          />

          {activeTab.isLargeFile && (
            <LargeFileBanner
              totalSize={activeTab.sizeBytes}
              chunkOffset={activeTab.chunkOffset}
              chunkLength={activeTab.chunkLength}
              hasMore={activeTab.hasMore}
              onPrevChunk={() => void loadChunk(Math.max(0, activeTab.chunkOffset - DEFAULT_CHUNK_SIZE), false)}
              onNextChunk={() => void loadChunk(activeTab.chunkOffset + activeTab.chunkLength, false)}
              onLoadMore={() => void loadChunk(activeTab.chunkOffset + activeTab.chunkLength, true)}
              onOpenSearch={() => setFindOpen(true)}
            />
          )}

          {showSoftLimitBanner && (
            <div className="info-banner">
              <div className="info-banner-text">
                <Info size={14} />
                <span>
                  该 Markdown 文件超过 512 KB（{formatBytes(activeTab.sizeBytes)}），已默认使用源码模式以保持流畅。
                </span>
              </div>
              <div className="info-banner-actions">
                <button className="banner-btn" onClick={() => handleChangeViewMode('wysiwyg')}>
                  仍切换到即时渲染
                </button>
              </div>
            </div>
          )}

          <div className="editor-host">
            <FindReplaceBar
              open={findOpen}
              showReplace={showReplace}
              searchState={searchState}
              matchCurrent={matchCurrent}
              matchTotal={matchTotal}
              error={searchError}
              isLargeFile={activeTab.isLargeFile}
              largeMatches={largeMatches}
              isSearchingLarge={isSearchingLarge}
              onChangeState={(patch) => setSearchState((prev) => ({ ...prev, ...patch }))}
              onToggleReplace={() => setShowReplace((v) => !v)}
              onFindNext={handleFindNext}
              onFindPrev={handleFindPrev}
              onReplace={handleReplace}
              onReplaceAll={handleReplaceAll}
              onSearchLargeFile={() => void handleSearchLargeFile()}
              onJumpLargeMatch={(m) => void handleJumpLargeMatch(m)}
              onClose={() => setFindOpen(false)}
            />

            {activeTab.viewMode === 'wysiwyg' && activeIsMarkdown && !activeTab.isLargeFile ? (
              <WysiwygEditor
                ref={wysiwygRef}
                docKey={`${activeTab.id}:${activeTab.reloadVersion}`}
                initialValue={activeTab.content}
                onChange={handleContentChange}
              />
            ) : activeTab.viewMode === 'split' && activeIsMarkdown && !activeTab.isLargeFile ? (
              <SplitView
                ref={splitViewRef}
                value={activeTab.content}
                language={activeTab.language}
                theme={theme}
                wordWrap={wordWrap}
                readOnly={activeTab.isLargeFile}
                onChange={handleContentChange}
                onCursorChange={handleCursorChange}
              />
            ) : (
              <CodeEditor
                ref={codeEditorRef}
                value={activeTab.content}
                language={activeTab.language}
                theme={theme}
                wordWrap={wordWrap}
                readOnly={activeTab.isLargeFile}
                onChange={handleContentChange}
                onCursorChange={handleCursorChange}
              />
            )}
          </div>
        </main>
      </div>

      <StatusBar
        tab={activeTab}
        onChangeLanguage={(lang: LanguageId) =>
          updateTab(activeTab.id, (t) => ({
            ...t,
            language: lang,
            viewMode: lang === 'markdown' ? t.viewMode : 'source',
          }))
        }
        onToggleLineEnding={(eol: LineEnding) => {
          updateTab(activeTab.id, (t) => ({ ...t, lineEnding: eol, isDirty: true }));
          showToast(`换行符已切换为 ${eol}（保存后生效）`);
        }}
        onReopenWithEncoding={(enc: EncodingType) => {
          if (activeTab.path) {
            void openFilePath(activeTab.path, enc, activeTab.id);
          }
        }}
        onConvertEncoding={(enc: EncodingType) => {
          updateTab(activeTab.id, (t) => ({ ...t, encoding: enc, isDirty: true }));
          showToast(`保存时将转换为 ${enc} 编码`);
        }}
      />

      {isDraggingFile && <div className="drop-overlay">松开以打开文件</div>}
      {toast && <div className={`toast${toast.isError ? ' error' : ''}`}>{toast.text}</div>}
    </div>
  );
}
