import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { ask, open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
import { AlertTriangle, Info, X } from 'lucide-react';
import { CodeEditor, type CodeEditorHandle } from './components/CodeEditor';
import { WysiwygEditor, type WysiwygEditorHandle } from './components/WysiwygEditor';
import { SplitView, type SplitViewHandle } from './components/SplitView';
import { FindReplaceBar } from './components/FindReplaceBar';
import { Sidebar, type SidebarTabKey } from './components/Sidebar';
import { TabBar } from './components/TabBar';
import { Toolbar } from './components/Toolbar';
import { MenuBar, type MenuActions } from './components/MenuBar';
import { GoToLineModal } from './components/GoToLineModal';
import { SettingsModal } from './components/SettingsModal';
import { StatsModal } from './components/StatsModal';
import { DiffView } from './components/DiffView';
import { MarkdownFormatBar } from './components/MarkdownFormatBar';
import { LargeFileBanner } from './components/LargeFileBanner';
import { StatusBar } from './components/StatusBar';
import {
  DEFAULT_EDITOR_SETTINGS,
  type ChunkData,
  type EditorSettings,
  type EncodingType,
  type FileData,
  type LanguageId,
  type LargeFileMatch,
  type LineEnding,
  type MacroStep,
  type MarkdownFormatKind,
  type OutlineItem,
  type PastedImageResult,
  type SaveResult,
  type SearchState,
  type SessionData,
  type TabDocument,
  type ThemeMode,
  type ViewMode,
} from './types/editor';
import {
  WYSIWYG_SOFT_LIMIT,
  detectLanguage,
  formatBytes,
} from './utils/language';
import { buildStandaloneHtml, extractOutline, renderMarkdown } from './utils/markdown';
import {
  convertIndentToSpaces,
  convertIndentToTabs,
  deduplicateLines,
  removeEmptyLines,
  sortLines,
  transformCase,
  trimTrailingWhitespace,
} from './utils/textOps';

const DEFAULT_CHUNK_SIZE = 512 * 1024;
const MAX_DRAFT_SAVE_BYTES = 2 * 1024 * 1024;
const MAX_RECENT_FILES = 15;

const WELCOME_MARKDOWN = `# 欢迎使用 MarkPad v0.3.0

> **轻量级代码记事本** × **所见即所得 Markdown 编辑器**

MarkPad 是一款基于 **Tauri 2 + WebView2** 构建的轻量级桌面编辑器，界面随当前文件格式自动适配。

## 核心特性

- **三模式一键切换（\`Ctrl+/\`）**：即时渲染 / 左右分栏（行锚点精确同步 + 可交互任务清单）/ 纯源码编辑
- **粘贴截图自动存图**：截图后直接 \`Ctrl+V\`，自动保存至同级 \`assets/\` 目录并在编辑器中正常渲染
- **导出与打印**：一键导出自带样式与内嵌图片的独立 HTML，或 \`Ctrl+P\` 导出 PDF / 打印
- **20 种语言高亮 & 缩进控制**：新增 YAML / TOML / INI / Shell / PowerShell / CMake / Diff，右下角可切换空格/Tab 宽度与互转
- **单实例多标签 & 外部修改监听**：双击多个文件自动归入同一窗口，外部程序修改文件时自动提示重新加载
- **双文件差异对比 (Diff) & 双文档分屏**：标签页右键即可对照浏览或逐行对比差异
- **多光标 & 宏录制**：\`Alt+J\` / \`Ctrl+Shift+L\` 多光标编辑，菜单栏支持录制与回放编辑宏
- **5 套护眼主题 & 可视化设置（\`Ctrl+,\`）**：支持专注模式、打字机模式与免管理员权限 Windows 右键菜单/文件关联

## 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| \`Ctrl+N\` / \`Ctrl+Shift+N\` | 新建纯文本 / 新建 Markdown |
| \`Ctrl+O\` / \`Ctrl+Shift+O\` | 打开文件 / 打开文件夹 |
| \`Ctrl+S\` / \`Ctrl+Shift+Alt+S\` | 保存 / 全部保存 |
| \`Ctrl+/\` | 切换 Markdown 编辑模式 |
| \`Ctrl+F\` / \`Ctrl+H\` / \`Ctrl+Shift+F\` | 查找 / 替换 / 跨文件搜索与替换 |
| \`Ctrl+G\` | 跳转到行 |
| \`Ctrl+D\` / \`Ctrl+Shift+K\` | 复制行 / 删除行 |
| \`Alt+J\` / \`Ctrl+Shift+L\` | 多光标选中相同词 |
| \`Ctrl+F2\` / \`F2\` / \`Shift+F2\` | 切换 / 跳转书签 |
| \`Ctrl+\\\` / \`Ctrl+,\` | 侧边栏 / 打开设置 |
| \`Ctrl+P\` | 导出 PDF / 打印 |
| \`Ctrl+滚轮\` / \`Ctrl+±\` / \`Ctrl+0\` | 字体缩放 / 重置 |

## 待办清单（在分栏预览中可直接点击勾选）

- [x] 按文件格式自动显隐工具栏、菜单与侧边栏功能
- [x] 跨文件正则搜索与批量替换（保留 GBK 与 CRLF）
- [x] 粘贴截图自动保存到 \`assets/\` 并正常渲染
- [x] 单实例打开、外部改动提醒、Diff 对比、宏录制、导出 HTML/PDF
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
    diskMtimeMs: null,
    isLargeFile: false,
    chunkOffset: 0,
    chunkLength: WELCOME_MARKDOWN.length,
    hasMore: false,
    cursorLine: 1,
    cursorCol: 1,
    selectionLen: 0,
    bookmarks: [],
    reloadVersion: 0,
    isWelcome: true,
  };
}

function createBlankTab(index: number, kind: 'text' | 'markdown' = 'text'): TabDocument {
  const isMd = kind === 'markdown';
  return {
    id: makeTabId(),
    title: isMd ? `未命名-${index}.md` : `未命名-${index}.txt`,
    path: null,
    content: '',
    savedContent: '',
    isDirty: false,
    encoding: 'UTF-8',
    lineEnding: 'CRLF',
    language: isMd ? 'markdown' : 'plaintext',
    viewMode: isMd ? 'wysiwyg' : 'source',
    sizeBytes: 0,
    diskMtimeMs: null,
    isLargeFile: false,
    chunkOffset: 0,
    chunkLength: 0,
    hasMore: false,
    cursorLine: 1,
    cursorCol: 1,
    selectionLen: 0,
    bookmarks: [],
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
  const [settings, setSettings] = useState<EditorSettings>(() => {
    const savedTheme = localStorage.getItem('markpad-theme') as ThemeMode | null;
    return {
      ...DEFAULT_EDITOR_SETTINGS,
      theme: savedTheme ?? DEFAULT_EDITOR_SETTINGS.theme,
    };
  });
  const [alwaysOnTop, setAlwaysOnTop] = useState<boolean>(false);
  const [sidebarVisible, setSidebarVisible] = useState<boolean>(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTabKey>('outline');
  const [sidebarWidth, setSidebarWidth] = useState<number>(255);
  const [rootFolder, setRootFolder] = useState<string | null>(null);
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);

  // Modals & secondary views
  const [goToLineOpen, setGoToLineOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [statsOpen, setStatsOpen] = useState<boolean>(false);
  const [diffConfig, setDiffConfig] = useState<{ leftId: string; rightId?: string } | null>(null);
  const [secondPaneTabId, setSecondPaneTabId] = useState<string | null>(null);

  // Macro state
  const [isRecordingMacro, setIsRecordingMacro] = useState<boolean>(false);
  const [macroSteps, setMacroSteps] = useState<MacroStep[]>([]);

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
  const secondCodeRef = useRef<CodeEditorHandle>(null);
  const splitViewRef = useRef<SplitViewHandle>(null);
  const wysiwygRef = useRef<WysiwygEditorHandle>(null);
  const editorHostRef = useRef<HTMLDivElement>(null);
  const untitledCountRef = useRef<number>(1);
  const toastTimerRef = useRef<number | null>(null);
  const sessionLoadedRef = useRef<boolean>(false);
  const sessionSaveTimerRef = useRef<number | null>(null);
  const pendingJumpLineRef = useRef<{ tabPath?: string; tabId?: string; line: number } | null>(null);
  const tabsRef = useRef(tabs);
  const activeTabIdRef = useRef(activeTabId);
  const recordingRef = useRef(isRecordingMacro);

  tabsRef.current = tabs;
  activeTabIdRef.current = activeTabId;
  recordingRef.current = isRecordingMacro;

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId],
  );
  const secondPaneTab = useMemo(
    () => (secondPaneTabId ? tabs.find((t) => t.id === secondPaneTabId) ?? null : null),
    [tabs, secondPaneTabId],
  );

  const activeIsMarkdown = activeTab.language === 'markdown';

  useEffect(() => {
    if ((!activeIsMarkdown || activeTab.isLargeFile) && sidebarTab === 'outline') {
      setSidebarTab('explorer');
    }
  }, [activeIsMarkdown, activeTab.isLargeFile, sidebarTab]);

  const outline = useMemo(
    () => (activeIsMarkdown && !activeTab.isLargeFile ? extractOutline(activeTab.content) : []),
    [activeIsMarkdown, activeTab.isLargeFile, activeTab.content],
  );

  const hasDirtyTabs = useMemo(() => tabs.some((t) => t.isDirty && !t.isLargeFile), [tabs]);

  const printHtml = useMemo(
    () => (activeIsMarkdown ? renderMarkdown(activeTab.content, activeTab.path) : ''),
    [activeIsMarkdown, activeTab.content, activeTab.path],
  );

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const updateSettings = useCallback((patch: Partial<EditorSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const recordMacroStep = useCallback((step: MacroStep) => {
    if (recordingRef.current) {
      setMacroSteps((prev) => [...prev, step]);
    }
  }, []);

  const pushRecentFile = useCallback((filePath: string) => {
    setRecentFiles((prev) => {
      const next = [filePath, ...prev.filter((p) => p !== filePath)];
      return next.slice(0, MAX_RECENT_FILES);
    });
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    localStorage.setItem('markpad-theme', settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    document.title = activeTab
      ? `${activeTab.isDirty ? '● ' : ''}${activeTab.title} - MarkPad`
      : 'MarkPad';
  }, [activeTab]);

  // Ctrl+MouseWheel zoom inside editor area
  useEffect(() => {
    const el = editorHostRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setSettings((prev) => ({
          ...prev,
          fontSize: Math.max(10, Math.min(32, prev.fontSize + (e.deltaY < 0 ? 1 : -1))),
        }));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const updateTab = useCallback((id: string, updater: (tab: TabDocument) => TabDocument) => {
    setTabs((prev) => prev.map((t) => (t.id === id ? updater(t) : t)));
  }, []);

  const getActiveCodeHandle = useCallback((): CodeEditorHandle | null => {
    if (activeTab.viewMode === 'split') return splitViewRef.current?.code() ?? null;
    if (activeTab.viewMode === 'source') return codeEditorRef.current;
    return null;
  }, [activeTab.viewMode]);

  useEffect(() => {
    const pending = pendingJumpLineRef.current;
    if (!pending) return;
    const matchesTab =
      (pending.tabId && activeTab.id === pending.tabId) ||
      (pending.tabPath && activeTab.path === pending.tabPath);
    if (!matchesTab || activeTab.viewMode === 'wysiwyg') return;

    const timer = window.setTimeout(() => {
      const handle = getActiveCodeHandle();
      if (handle) {
        handle.scrollToLine(pending.line);
        pendingJumpLineRef.current = null;
      }
    }, 35);
    return () => window.clearTimeout(timer);
  }, [activeTab.id, activeTab.path, activeTab.viewMode, getActiveCodeHandle]);

  const openFilePath = useCallback(
    async (
      filePath: string,
      forcedEncoding?: EncodingType,
      targetTabId?: string,
      options?: { jumpToLine?: number; forceSource?: boolean; silent?: boolean },
    ) => {
      try {
        const data = await invoke<FileData>('open_file', {
          path: filePath,
          forcedEncoding: forcedEncoding ?? null,
        });

        const lang = detectLanguage(data.path);
        const isMd = lang === 'markdown';
        const defaultMode: ViewMode =
          options?.forceSource || data.isLargeFile || !isMd || data.sizeBytes > WYSIWYG_SOFT_LIMIT
            ? 'source'
            : 'wysiwyg';

        if (options?.jumpToLine) {
          pendingJumpLineRef.current = { tabPath: data.path, line: options.jumpToLine };
        }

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
                    viewMode: options?.forceSource
                      ? 'source'
                      : targetTabId
                        ? t.viewMode
                        : defaultMode,
                    sizeBytes: data.sizeBytes,
                    diskMtimeMs: data.mtimeMs,
                    externalChangeDetected: false,
                    isLargeFile: data.isLargeFile,
                    chunkOffset: data.chunkOffset,
                    chunkLength: data.chunkLength,
                    hasMore: data.hasMore,
                    cursorLine: options?.jumpToLine ?? 1,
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
            diskMtimeMs: data.mtimeMs,
            externalChangeDetected: false,
            isLargeFile: data.isLargeFile,
            chunkOffset: data.chunkOffset,
            chunkLength: data.chunkLength,
            hasMore: data.hasMore,
            cursorLine: options?.jumpToLine ?? 1,
            cursorCol: 1,
            selectionLen: 0,
            bookmarks: [],
            reloadVersion: 0,
          };

          if (prev.length === 1 && prev[0].isWelcome && !prev[0].isDirty) {
            setActiveTabId(newTab.id);
            return [newTab];
          }

          setActiveTabId(newTab.id);
          return [...prev, newTab];
        });

        pushRecentFile(data.path);

        if (!options?.silent) {
          if (forcedEncoding) {
            showToast(`已使用 ${data.encoding} 重新打开`);
          } else if (data.isLargeFile) {
            showToast(`大文件 (${formatBytes(data.sizeBytes)}) 已进入分块只读模式`);
          } else if (isMd && data.sizeBytes > WYSIWYG_SOFT_LIMIT) {
            showToast('Markdown 文件较大，已默认使用源码模式以保持流畅');
          }
        }
      } catch (err) {
        if (!options?.silent) showToast(String(err), true);
      }
    },
    [pushRecentFile, showToast],
  );

  // External file change watcher (polls mtime every 3s & on window focus)
  useEffect(() => {
    const checkExternalChanges = async () => {
      const fileTabs = tabsRef.current.filter((t) => t.path && t.diskMtimeMs !== null && !t.externalChangeDetected);
      for (const tab of fileTabs) {
        if (!tab.path) continue;
        try {
          const mtime = await invoke<number | null>('get_file_mtime', { path: tab.path });
          if (mtime !== null && tab.diskMtimeMs !== null && mtime > tab.diskMtimeMs + 50) {
            updateTab(tab.id, (t) => ({ ...t, externalChangeDetected: true }));
          }
        } catch {
          // Ignore transient read errors
        }
      }
    };
    const timer = window.setInterval(() => void checkExternalChanges(), 3000);
    window.addEventListener('focus', checkExternalChanges);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', checkExternalChanges);
    };
  }, [updateTab]);

  // Listen for Single Instance file opens
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    listen<string[]>('single-instance-files', async (event) => {
      for (const p of event.payload) {
        await openFilePath(p);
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

  // Session persistence
  const buildSessionPayload = useCallback((): SessionData => {
    const curTabs = tabsRef.current;
    return {
      activeTabId: activeTabIdRef.current,
      tabs: curTabs
        .filter((t) => !(t.isWelcome && !t.isDirty))
        .map((t) => ({
          id: t.id,
          title: t.title,
          path: t.path,
          content:
            !t.isLargeFile && (t.isDirty || !t.path) && t.content.length <= MAX_DRAFT_SAVE_BYTES
              ? t.content
              : null,
          isDirty: t.isDirty,
          encoding: t.encoding,
          lineEnding: t.lineEnding,
          language: t.language,
          viewMode: t.viewMode,
          cursorLine: t.cursorLine,
          cursorCol: t.cursorCol,
          bookmarks: t.bookmarks,
        })),
      recentFiles,
      rootFolder,
      theme: settings.theme,
      fontSize: settings.fontSize,
      wordWrap: settings.wordWrap,
      showWhitespace: settings.showWhitespace,
      tabSize: settings.tabSize,
      insertSpaces: settings.insertSpaces,
      lineHeight: settings.lineHeight,
      contentMaxWidth: settings.contentMaxWidth,
      editorFontFamily: settings.editorFontFamily,
      proseFontFamily: settings.proseFontFamily,
      focusMode: settings.focusMode,
      typewriterMode: settings.typewriterMode,
      autoSaveSession: settings.autoSaveSession,
      toolbarVisible: settings.toolbarVisible,
    };
  }, [recentFiles, rootFolder, settings]);

  useEffect(() => {
    if (!sessionLoadedRef.current || !settings.autoSaveSession) return;
    if (sessionSaveTimerRef.current) window.clearTimeout(sessionSaveTimerRef.current);
    sessionSaveTimerRef.current = window.setTimeout(() => {
      void invoke('save_session', { session: buildSessionPayload() }).catch(() => {});
    }, 800);
  }, [tabs, activeTabId, recentFiles, rootFolder, settings, buildSessionPayload]);

  useEffect(() => {
    const onUnload = () => {
      if (sessionLoadedRef.current && settings.autoSaveSession) {
        void invoke('save_session', { session: buildSessionPayload() }).catch(() => {});
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [buildSessionPayload, settings.autoSaveSession]);

  // Restore session & open CLI startup files
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const session = await invoke<SessionData | null>('load_session');
        if (!cancelled && session) {
          setSettings((prev) => ({
            ...prev,
            theme: (session.theme as ThemeMode) || prev.theme,
            fontSize:
              typeof session.fontSize === 'number' && session.fontSize >= 10 && session.fontSize <= 32
                ? session.fontSize
                : prev.fontSize,
            wordWrap: typeof session.wordWrap === 'boolean' ? session.wordWrap : prev.wordWrap,
            showWhitespace:
              typeof session.showWhitespace === 'boolean'
                ? session.showWhitespace
                : prev.showWhitespace,
            tabSize:
              session.tabSize === 2 || session.tabSize === 4 || session.tabSize === 8
                ? session.tabSize
                : prev.tabSize,
            insertSpaces:
              typeof session.insertSpaces === 'boolean' ? session.insertSpaces : prev.insertSpaces,
            lineHeight:
              typeof session.lineHeight === 'number' ? session.lineHeight : prev.lineHeight,
            contentMaxWidth:
              typeof session.contentMaxWidth === 'number'
                ? session.contentMaxWidth
                : prev.contentMaxWidth,
            editorFontFamily: session.editorFontFamily || prev.editorFontFamily,
            proseFontFamily: session.proseFontFamily || prev.proseFontFamily,
            focusMode:
              typeof session.focusMode === 'boolean' ? session.focusMode : prev.focusMode,
            typewriterMode:
              typeof session.typewriterMode === 'boolean'
                ? session.typewriterMode
                : prev.typewriterMode,
            autoSaveSession:
              typeof session.autoSaveSession === 'boolean'
                ? session.autoSaveSession
                : prev.autoSaveSession,
            toolbarVisible:
              typeof session.toolbarVisible === 'boolean'
                ? session.toolbarVisible
                : prev.toolbarVisible,
          }));
          if (session.rootFolder) setRootFolder(session.rootFolder);
          if (Array.isArray(session.recentFiles)) {
            setRecentFiles(session.recentFiles.slice(0, MAX_RECENT_FILES));
          }

          if (session.tabs && session.tabs.length > 0 && session.autoSaveSession !== false) {
            const restored: TabDocument[] = [];
            for (const st of session.tabs) {
              if (st.path && !st.isDirty) {
                try {
                  const data = await invoke<FileData>('open_file', {
                    path: st.path,
                    forcedEncoding: null,
                  });
                  const lang = detectLanguage(data.path);
                  const mode = (st.viewMode === 'wysiwyg' ||
                  st.viewMode === 'split' ||
                  st.viewMode === 'source'
                    ? st.viewMode
                    : 'source') as ViewMode;
                  restored.push({
                    id: st.id || makeTabId(),
                    title: data.name,
                    path: data.path,
                    content: data.content,
                    savedContent: data.content,
                    isDirty: false,
                    encoding: data.encoding,
                    lineEnding: data.lineEnding,
                    language: lang,
                    viewMode: data.isLargeFile || lang !== 'markdown' ? 'source' : mode,
                    sizeBytes: data.sizeBytes,
                    diskMtimeMs: data.mtimeMs,
                    isLargeFile: data.isLargeFile,
                    chunkOffset: data.chunkOffset,
                    chunkLength: data.chunkLength,
                    hasMore: data.hasMore,
                    cursorLine: st.cursorLine || 1,
                    cursorCol: st.cursorCol || 1,
                    selectionLen: 0,
                    bookmarks: st.bookmarks ?? [],
                    reloadVersion: 0,
                  });
                } catch {
                  // File removed
                }
              } else if (st.content !== null) {
                const lang = (st.language || detectLanguage(st.title)) as LanguageId;
                const mode = (st.viewMode === 'wysiwyg' ||
                st.viewMode === 'split' ||
                st.viewMode === 'source'
                  ? st.viewMode
                  : 'source') as ViewMode;
                restored.push({
                  id: st.id || makeTabId(),
                  title: st.title,
                  path: st.path,
                  content: st.content,
                  savedContent: st.isDirty ? '' : st.content,
                  isDirty: st.isDirty,
                  encoding: (st.encoding || 'UTF-8') as EncodingType,
                  lineEnding: (st.lineEnding || 'CRLF') as LineEnding,
                  language: lang,
                  viewMode: lang !== 'markdown' ? 'source' : mode,
                  sizeBytes: st.content.length,
                  diskMtimeMs: null,
                  isLargeFile: false,
                  chunkOffset: 0,
                  chunkLength: st.content.length,
                  hasMore: false,
                  cursorLine: st.cursorLine || 1,
                  cursorCol: st.cursorCol || 1,
                  selectionLen: 0,
                  bookmarks: st.bookmarks ?? [],
                  reloadVersion: 0,
                });
              }
            }
            if (!cancelled && restored.length > 0) {
              setTabs(restored);
              const preferred = restored.find((t) => t.id === session.activeTabId);
              setActiveTabId(preferred ? preferred.id : restored[0].id);
            }
          }
        }
      } catch {
        // Ignore
      } finally {
        sessionLoadedRef.current = true;
      }

      try {
        const startupPaths = await invoke<string[]>('get_startup_files');
        for (const p of startupPaths) {
          if (!cancelled) await openFilePath(p);
        }
      } catch {
        // Ignore
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNewTab = useCallback(() => {
    const tab = createBlankTab(untitledCountRef.current++, 'text');
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
  }, []);

  const handleNewMarkdownTab = useCallback(() => {
    const tab = createBlankTab(untitledCountRef.current++, 'markdown');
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
            {
              name: '源代码 / 文本',
              extensions: ['txt', 'c', 'h', 'cpp', 'hpp', 'js', 'ts', 'py', 'rs', 'json', 'yaml', 'toml', 'ini', 'sh', 'ps1', 'html', 'css', 'xml', 'sql', 'log'],
            },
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
          diskMtimeMs: res.mtimeMs,
          externalChangeDetected: false,
          isWelcome: false,
        }));
        pushRecentFile(targetPath);
        showToast(`已保存 ${newName} (${tab.encoding}, ${tab.lineEnding})`);
        return true;
      } catch (err) {
        showToast(String(err), true);
        return false;
      }
    },
    [pushRecentFile, showToast, updateTab],
  );

  const handleSaveAll = useCallback(async () => {
    const dirtyTabs = tabsRef.current.filter((t) => t.isDirty && !t.isLargeFile);
    if (dirtyTabs.length === 0) return;
    let savedCount = 0;
    for (const t of dirtyTabs) {
      const ok = await saveTab(t, false);
      if (ok) savedCount++;
    }
    if (savedCount > 0) {
      showToast(`已保存 ${savedCount} 个标签页`);
    }
  }, [saveTab, showToast]);

  const handleExportHtml = useCallback(async () => {
    if (!activeIsMarkdown) return;
    const baseName = activeTab.title.replace(/\.[^.]+$/, '') || 'export';
    const targetPath = await saveDialog({
      defaultPath: `${baseName}.html`,
      title: '导出为独立 HTML',
      filters: [{ name: 'HTML 文件', extensions: ['html'] }],
    });
    if (!targetPath) return;

    try {
      const html = await buildStandaloneHtml(
        baseName,
        activeTab.content,
        activeTab.path,
        settings.theme,
        async (absPath) => {
          try {
            return await invoke<string>('read_file_base64', { path: absPath });
          } catch {
            return null;
          }
        },
      );
      await invoke<SaveResult>('save_file', {
        path: targetPath,
        content: html,
        encoding: 'UTF-8',
        lineEnding: 'LF',
      });
      showToast(`已导出 HTML：${targetPath.split(/[/\\]/).pop()}`);
    } catch (err) {
      showToast(String(err), true);
    }
  }, [activeIsMarkdown, activeTab.content, activeTab.path, activeTab.title, settings.theme, showToast]);

  const handlePrintPdf = useCallback(() => {
    window.print();
  }, []);

  const handlePasteImage = useCallback(
    async (base64: string, ext: string): Promise<string | null> => {
      try {
        const res = await invoke<PastedImageResult>('save_pasted_image', {
          docPath: activeTab.path,
          base64Data: base64,
          ext,
        });
        showToast(`图片已保存至 ${res.relativePath}`);
        return res.relativePath;
      } catch (err) {
        showToast(String(err), true);
        return null;
      }
    },
    [activeTab.path, showToast],
  );

  const handleToggleTaskLine = useCallback(
    (lineNumber: number, checked: boolean) => {
      updateTab(activeTab.id, (t) => {
        const lines = t.content.split('\n');
        const idx = lineNumber - 1;
        if (idx < 0 || idx >= lines.length) return t;
        const nextLine = checked
          ? lines[idx].replace(/\[[ ]\]/, '[x]')
          : lines[idx].replace(/\[[xX]\]/, '[ ]');
        if (nextLine === lines[idx]) return t;
        lines[idx] = nextLine;
        const nextContent = lines.join('\n');
        return {
          ...t,
          content: nextContent,
          isDirty: nextContent !== t.savedContent,
        };
      });
    },
    [activeTab.id, updateTab],
  );

  const handleCloseTab = useCallback(async (id: string) => {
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

    setSecondPaneTabId((cur) => (cur === id ? null : cur));
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      if (idx === -1) return prev;
      const next = prev.filter((t) => t.id !== id);
      if (next.length === 0) {
        const fresh = createBlankTab(untitledCountRef.current++, 'text');
        setActiveTabId(fresh.id);
        return [fresh];
      }
      if (activeTabIdRef.current === id) {
        const fallback = next[Math.min(idx, next.length - 1)];
        setActiveTabId(fallback.id);
      }
      return next;
    });
  }, []);

  const closeBatch = useCallback(async (idsToClose: string[], keepId?: string) => {
    if (idsToClose.length === 0) return;
    const dirtyTargets = tabsRef.current.filter((t) => idsToClose.includes(t.id) && t.isDirty);
    if (dirtyTargets.length > 0) {
      const ok = await ask(
        `有 ${dirtyTargets.length} 个标签页包含未保存更改，确定放弃并关闭吗？`,
        {
          title: '批量关闭确认',
          kind: 'warning',
          okLabel: '放弃并关闭',
          cancelLabel: '取消',
        },
      );
      if (!ok) return;
    }
    setSecondPaneTabId((cur) => (cur && idsToClose.includes(cur) ? null : cur));
    setTabs((prev) => {
      const next = prev.filter((t) => !idsToClose.includes(t.id));
      if (next.length === 0) {
        const fresh = createBlankTab(untitledCountRef.current++, 'text');
        setActiveTabId(fresh.id);
        return [fresh];
      }
      if (keepId && next.some((t) => t.id === keepId)) {
        setActiveTabId(keepId);
      } else if (!next.some((t) => t.id === activeTabIdRef.current)) {
        setActiveTabId(next[0].id);
      }
      return next;
    });
  }, []);

  const handleCloseOthers = useCallback(
    (keepId: string) => {
      const ids = tabsRef.current.filter((t) => t.id !== keepId).map((t) => t.id);
      void closeBatch(ids, keepId);
    },
    [closeBatch],
  );

  const handleCloseRight = useCallback(
    (anchorId: string) => {
      const idx = tabsRef.current.findIndex((t) => t.id === anchorId);
      if (idx === -1) return;
      const ids = tabsRef.current.slice(idx + 1).map((t) => t.id);
      void closeBatch(ids, anchorId);
    },
    [closeBatch],
  );

  const handleCloseAll = useCallback(() => {
    const ids = tabsRef.current.map((t) => t.id);
    void closeBatch(ids);
  }, [closeBatch]);

  const handleReorderTabs = useCallback((fromId: string, toId: string) => {
    setTabs((prev) => {
      const fromIdx = prev.findIndex((t) => t.id === fromId);
      const toIdx = prev.findIndex((t) => t.id === toId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  const handleReloadTab = useCallback(
    (id: string) => {
      const target = tabsRef.current.find((t) => t.id === id);
      if (target?.path) {
        void openFilePath(target.path, undefined, target.id);
      }
    },
    [openFilePath],
  );

  const handleCopyText = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showToast(`已复制${label}`);
      } catch {
        showToast('复制失败', true);
      }
    },
    [showToast],
  );

  const handleRevealInExplorer = useCallback(
    async (path: string) => {
      try {
        await invoke('reveal_in_explorer', { path });
      } catch (err) {
        showToast(String(err), true);
      }
    },
    [showToast],
  );

  const handleToggleAlwaysOnTop = useCallback(async () => {
    const next = !alwaysOnTop;
    try {
      await invoke('set_always_on_top', { alwaysOnTop: next });
      setAlwaysOnTop(next);
      showToast(next ? '窗口已置顶' : '已取消窗口置顶');
    } catch (err) {
      showToast(String(err), true);
    }
  }, [alwaysOnTop, showToast]);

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

  const handleSecondContentChange = useCallback(
    (value: string) => {
      if (!secondPaneTabId) return;
      updateTab(secondPaneTabId, (t) => {
        if (t.content === value) return t;
        return {
          ...t,
          content: value,
          isDirty: value !== t.savedContent,
          sizeBytes: value.length,
        };
      });
    },
    [secondPaneTabId, updateTab],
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

  const handleBookmarksChange = useCallback(
    (lines: number[]) => {
      updateTab(activeTabIdRef.current, (t) => ({ ...t, bookmarks: lines }));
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

  const withCodeHandle = useCallback(
    (fn: (handle: CodeEditorHandle) => void, requireSource = false) => {
      const handle = getActiveCodeHandle();
      if (handle) {
        fn(handle);
      } else if (requireSource) {
        showToast('请先切换到源码或分栏模式（Ctrl+/）');
      }
    },
    [getActiveCodeHandle, showToast],
  );

  const handleInsertMdFormat = useCallback(
    (kind: MarkdownFormatKind) => {
      withCodeHandle((h) => {
        h.insertMarkdownFormat(kind);
        recordMacroStep({ type: 'mdFormat', kind });
      }, true);
    },
    [recordMacroStep, withCodeHandle],
  );

  const handleJumpToLine = useCallback(
    (line: number) => {
      const handle = getActiveCodeHandle();
      if (handle) {
        handle.scrollToLine(line);
      } else {
        pendingJumpLineRef.current = { tabId: activeTab.id, line };
        updateTab(activeTab.id, (t) => ({ ...t, viewMode: 'source' }));
      }
    },
    [activeTab.id, getActiveCodeHandle, updateTab],
  );

  const handleOpenFileAtLine = useCallback(
    (filePath: string, line: number) => {
      void openFilePath(filePath, undefined, undefined, { jumpToLine: line, forceSource: true });
    },
    [openFilePath],
  );

  const handleFilesModified = useCallback(
    (paths: string[], summary: string) => {
      showToast(summary);
      for (const p of paths) {
        const openTab = tabsRef.current.find((t) => t.path === p);
        if (openTab) {
          void openFilePath(p, undefined, openTab.id, { silent: true });
        }
      }
    },
    [openFilePath, showToast],
  );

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
      if (results.length === 0) showToast('全文搜索无匹配结果');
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
  }, [
    findOpen,
    searchState,
    activeTab.viewMode,
    activeTab.id,
    activeTab.isLargeFile,
    activeTab.content,
    getActiveCodeHandle,
  ]);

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

  // Drag & Drop files into window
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

  const applyTransform = useCallback(
    (fn: (text: string) => string, lineMode: boolean, doneMsg: string, macroType?: MacroStep['type']) => {
      const handle = getActiveCodeHandle();
      if (handle) {
        handle.transformText(fn, lineMode);
        if (macroType) recordMacroStep({ type: macroType } as MacroStep);
        showToast(doneMsg);
      } else if (!activeTab.isLargeFile) {
        const next = fn(activeTab.content);
        if (next !== activeTab.content) {
          updateTab(activeTab.id, (t) => ({
            ...t,
            content: next,
            isDirty: next !== t.savedContent,
            reloadVersion: t.reloadVersion + 1,
          }));
        }
        showToast(doneMsg);
      }
    },
    [activeTab.content, activeTab.id, activeTab.isLargeFile, getActiveCodeHandle, recordMacroStep, showToast, updateTab],
  );

  const handlePlayMacro = useCallback(
    (times: number) => {
      if (macroSteps.length === 0) return;
      const handle = getActiveCodeHandle();
      if (!handle) {
        showToast('请先切换到源码或分栏模式再回放宏');
        return;
      }
      const fns: Record<string, (s: string) => string> = {
        sortAsc: (t) => sortLines(t, 'asc'),
        sortDesc: (t) => sortLines(t, 'desc'),
        deduplicate: deduplicateLines,
        removeEmptyLines,
        trimTrailing: trimTrailingWhitespace,
        caseUpper: (t) => transformCase(t, 'upper'),
        caseLower: (t) => transformCase(t, 'lower'),
        caseTitle: (t) => transformCase(t, 'title'),
      };
      for (let i = 0; i < times; i++) {
        handle.replayMacroSteps(macroSteps, fns);
      }
      showToast(`已回放宏 ${times} 次`);
    },
    [getActiveCodeHandle, macroSteps, showToast],
  );

  const openFindInFiles = useCallback(() => {
    setSidebarVisible(true);
    setSidebarTab('search');
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (ctrl && e.shiftKey && e.altKey && key === 's') {
        e.preventDefault();
        void handleSaveAll();
      } else if (ctrl && e.shiftKey && key === 's') {
        e.preventDefault();
        void saveTab(activeTab, true);
      } else if (ctrl && key === 's') {
        e.preventDefault();
        void saveTab(activeTab, false);
      } else if (ctrl && e.shiftKey && key === 'n') {
        e.preventDefault();
        handleNewMarkdownTab();
      } else if (ctrl && key === 'n') {
        e.preventDefault();
        handleNewTab();
      } else if (ctrl && e.shiftKey && key === 'o') {
        e.preventDefault();
        void handleOpenFolderDialog();
      } else if (ctrl && key === 'o') {
        e.preventDefault();
        void handleOpenFileDialog();
      } else if (ctrl && key === 'w') {
        e.preventDefault();
        void handleCloseTab(activeTab.id);
      } else if (ctrl && key === 'p') {
        e.preventDefault();
        handlePrintPdf();
      } else if (ctrl && e.key === ',') {
        e.preventDefault();
        setSettingsOpen((o) => !o);
      } else if (ctrl && e.key === 'Tab') {
        e.preventDefault();
        const curIdx = tabs.findIndex((t) => t.id === activeTab.id);
        const nextIdx = e.shiftKey
          ? (curIdx - 1 + tabs.length) % tabs.length
          : (curIdx + 1) % tabs.length;
        setActiveTabId(tabs[nextIdx].id);
      } else if (ctrl && e.shiftKey && key === 'f') {
        e.preventDefault();
        openFindInFiles();
      } else if (ctrl && key === 'f') {
        e.preventDefault();
        setFindOpen(true);
        setShowReplace(false);
      } else if (ctrl && key === 'h') {
        e.preventDefault();
        setFindOpen(true);
        setShowReplace(true);
      } else if (ctrl && key === 'g') {
        e.preventDefault();
        setGoToLineOpen(true);
      } else if (ctrl && e.key === '/') {
        e.preventDefault();
        handleCycleViewMode();
      } else if (ctrl && e.key === '\\') {
        e.preventDefault();
        setSidebarVisible((v) => !v);
      } else if (ctrl && key === 'b') {
        e.preventDefault();
        if (activeIsMarkdown && activeTab.viewMode !== 'wysiwyg') {
          handleInsertMdFormat('bold');
        } else if (!activeIsMarkdown) {
          setSidebarVisible((v) => !v);
        }
      } else if (ctrl && key === 'i' && activeIsMarkdown && activeTab.viewMode !== 'wysiwyg') {
        e.preventDefault();
        handleInsertMdFormat('italic');
      } else if (ctrl && key === 'k' && activeIsMarkdown && activeTab.viewMode !== 'wysiwyg') {
        e.preventDefault();
        handleInsertMdFormat('link');
      } else if (ctrl && ['1', '2', '3'].includes(e.key) && activeIsMarkdown && activeTab.viewMode !== 'wysiwyg') {
        e.preventDefault();
        handleInsertMdFormat(`h${e.key}` as MarkdownFormatKind);
      } else if (ctrl && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        updateSettings({ fontSize: Math.min(32, settings.fontSize + 1) });
      } else if (ctrl && e.key === '-') {
        e.preventDefault();
        updateSettings({ fontSize: Math.max(10, settings.fontSize - 1) });
      } else if (ctrl && e.key === '0') {
        e.preventDefault();
        updateSettings({ fontSize: 14 });
      } else if (ctrl && e.shiftKey && key === 'u') {
        e.preventDefault();
        applyTransform((t) => transformCase(t, 'upper'), false, '已转为全大写', 'caseUpper');
      } else if (ctrl && key === 'u') {
        e.preventDefault();
        applyTransform((t) => transformCase(t, 'lower'), false, '已转为全小写', 'caseLower');
      } else if (ctrl && e.key === 'F2') {
        e.preventDefault();
        withCodeHandle((h) => h.toggleBookmarkAtCursor(), true);
      } else if (e.key === 'F2' && !ctrl) {
        e.preventDefault();
        withCodeHandle((h) => {
          const target = e.shiftKey ? h.jumpPrevBookmark() : h.jumpNextBookmark();
          if (target === null) showToast('当前文档暂无书签');
        }, true);
      } else if (e.altKey && key === 'z') {
        e.preventDefault();
        updateSettings({ wordWrap: !settings.wordWrap });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeIsMarkdown,
    activeTab,
    applyTransform,
    handleCloseTab,
    handleCycleViewMode,
    handleInsertMdFormat,
    handleNewMarkdownTab,
    handleNewTab,
    handleOpenFileDialog,
    handleOpenFolderDialog,
    handlePrintPdf,
    handleSaveAll,
    openFindInFiles,
    saveTab,
    settings.fontSize,
    settings.wordWrap,
    showToast,
    tabs,
    updateSettings,
    withCodeHandle,
  ]);

  const startSidebarResize = useCallback(
    (e: React.MouseEvent) => {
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
    },
    [sidebarWidth],
  );

  const menuActions: MenuActions = useMemo(
    () => ({
      onNew: handleNewTab,
      onNewMarkdown: handleNewMarkdownTab,
      onOpenFile: () => void handleOpenFileDialog(),
      onOpenFolder: () => void handleOpenFolderDialog(),
      onOpenRecent: (p) => void openFilePath(p),
      onClearRecent: () => setRecentFiles([]),
      onSave: () => void saveTab(activeTab, false),
      onSaveAs: () => void saveTab(activeTab, true),
      onSaveAll: () => void handleSaveAll(),
      onReloadFromDisk: () => handleReloadTab(activeTab.id),
      onExportHtml: () => void handleExportHtml(),
      onPrintPdf: handlePrintPdf,
      onShowStats: () => setStatsOpen(true),
      onOpenSettings: () => setSettingsOpen(true),
      onCloseTab: () => void handleCloseTab(activeTab.id),
      onCloseOthers: () => handleCloseOthers(activeTab.id),
      onCloseAll: handleCloseAll,

      onUndo: () => withCodeHandle((h) => h.undoEdit(), true),
      onRedo: () => withCodeHandle((h) => h.redoEdit(), true),
      onDuplicateLine: () =>
        withCodeHandle((h) => {
          h.duplicateSelectionOrLine();
          recordMacroStep({ type: 'duplicateLine' });
        }, true),
      onDeleteLine: () =>
        withCodeHandle((h) => {
          h.deleteCurrentLine();
          recordMacroStep({ type: 'deleteLine' });
        }, true),
      onMoveLineUp: () =>
        withCodeHandle((h) => {
          h.moveCurrentLineUp();
          recordMacroStep({ type: 'moveLineUp' });
        }, true),
      onMoveLineDown: () =>
        withCodeHandle((h) => {
          h.moveCurrentLineDown();
          recordMacroStep({ type: 'moveLineDown' });
        }, true),
      onSortAsc: () => applyTransform((t) => sortLines(t, 'asc'), true, '已升序排列行', 'sortAsc'),
      onSortDesc: () => applyTransform((t) => sortLines(t, 'desc'), true, '已降序排列行', 'sortDesc'),
      onDeduplicate: () => applyTransform(deduplicateLines, true, '已去除重复行', 'deduplicate'),
      onRemoveEmptyLines: () => applyTransform(removeEmptyLines, true, '已去除空行', 'removeEmptyLines'),
      onTrimTrailing: () => applyTransform(trimTrailingWhitespace, true, '已去除行尾空格', 'trimTrailing'),
      onCaseUpper: () => applyTransform((t) => transformCase(t, 'upper'), false, '已转为全大写', 'caseUpper'),
      onCaseLower: () => applyTransform((t) => transformCase(t, 'lower'), false, '已转为全小写', 'caseLower'),
      onCaseTitle: () => applyTransform((t) => transformCase(t, 'title'), false, '已转为首字母大写', 'caseTitle'),
      onSelectNextWord: () => withCodeHandle((h) => h.selectNextWord(), true),
      onSelectAllOccurrences: () => withCodeHandle((h) => h.selectAllOccurrences(), true),
      onToggleComment: () =>
        withCodeHandle((h) => {
          h.toggleLineComment();
          recordMacroStep({ type: 'toggleComment' });
        }, true),
      onSelectAll: () => withCodeHandle((h) => h.selectAllText(), true),

      onToggleRecordMacro: () => {
        if (isRecordingMacro) {
          setIsRecordingMacro(false);
          showToast(`已停止录制（共 ${macroSteps.length} 步）`);
        } else {
          setMacroSteps([]);
          setIsRecordingMacro(true);
          showToast('开始录制宏：可执行行操作、注释、排序等命令');
        }
      },
      onPlayMacro: handlePlayMacro,

      onFind: () => {
        setFindOpen(true);
        setShowReplace(false);
      },
      onReplace: () => {
        setFindOpen(true);
        setShowReplace(true);
      },
      onFindInFiles: openFindInFiles,
      onGoToLine: () => setGoToLineOpen(true),
      onToggleBookmark: () => withCodeHandle((h) => h.toggleBookmarkAtCursor(), true),
      onNextBookmark: () =>
        withCodeHandle((h) => {
          if (h.jumpNextBookmark() === null) showToast('当前文档暂无书签');
        }, true),
      onPrevBookmark: () =>
        withCodeHandle((h) => {
          if (h.jumpPrevBookmark() === null) showToast('当前文档暂无书签');
        }, true),
      onClearBookmarks: () => withCodeHandle((h) => h.clearBookmarks(), true),

      onChangeViewMode: handleChangeViewMode,
      onToggleToolbar: () => updateSettings({ toolbarVisible: !settings.toolbarVisible }),
      onToggleSidebar: () => setSidebarVisible((v) => !v),
      onToggleWordWrap: () => updateSettings({ wordWrap: !settings.wordWrap }),
      onToggleWhitespace: () => updateSettings({ showWhitespace: !settings.showWhitespace }),
      onToggleFocusMode: () => updateSettings({ focusMode: !settings.focusMode }),
      onToggleTypewriterMode: () => updateSettings({ typewriterMode: !settings.typewriterMode }),
      onToggleAlwaysOnTop: () => void handleToggleAlwaysOnTop(),
      onOpenDiff: () => setDiffConfig({ leftId: activeTab.id }),
      onToggleDualPane: () => {
        if (secondPaneTabId) {
          setSecondPaneTabId(null);
        } else {
          const other = tabsRef.current.find((t) => t.id !== activeTab.id) ?? activeTab;
          setSecondPaneTabId(other.id);
        }
      },
      onZoomIn: () => updateSettings({ fontSize: Math.min(32, settings.fontSize + 1) }),
      onZoomOut: () => updateSettings({ fontSize: Math.max(10, settings.fontSize - 1) }),
      onZoomReset: () => updateSettings({ fontSize: 14 }),
      onChangeTheme: (theme) => updateSettings({ theme }),

      onReopenWithEncoding: (enc) => {
        if (activeTab.path) void openFilePath(activeTab.path, enc, activeTab.id);
      },
      onConvertEncoding: (enc) => {
        updateTab(activeTab.id, (t) => ({ ...t, encoding: enc, isDirty: true }));
        showToast(`保存时将转换为 ${enc} 编码`);
      },
      onChangeLineEnding: (eol) => {
        updateTab(activeTab.id, (t) => ({ ...t, lineEnding: eol, isDirty: true }));
        showToast(`换行符已切换为 ${eol}（保存后生效）`);
      },
    }),
    [
      activeTab,
      applyTransform,
      handleChangeViewMode,
      handleCloseAll,
      handleCloseOthers,
      handleCloseTab,
      handleExportHtml,
      handleNewMarkdownTab,
      handleNewTab,
      handleOpenFileDialog,
      handleOpenFolderDialog,
      handlePlayMacro,
      handlePrintPdf,
      handleReloadTab,
      handleSaveAll,
      handleToggleAlwaysOnTop,
      isRecordingMacro,
      macroSteps.length,
      openFilePath,
      openFindInFiles,
      recordMacroStep,
      saveTab,
      secondPaneTabId,
      settings.focusMode,
      settings.fontSize,
      settings.showWhitespace,
      settings.toolbarVisible,
      settings.typewriterMode,
      settings.wordWrap,
      showToast,
      updateSettings,
      updateTab,
      withCodeHandle,
    ],
  );

  const showSoftLimitBanner =
    activeIsMarkdown &&
    !activeTab.isLargeFile &&
    activeTab.sizeBytes > WYSIWYG_SOFT_LIMIT &&
    activeTab.viewMode === 'source';

  const totalLineCount = useMemo(
    () => (activeTab.content ? activeTab.content.split('\n').length : 1),
    [activeTab.content],
  );

  const showMdFormatBar =
    activeIsMarkdown && !activeTab.isLargeFile && activeTab.viewMode !== 'wysiwyg' && !diffConfig;

  return (
    <div
      className="app-shell"
      style={{
        ['--editor-font-size' as string]: `${settings.fontSize}px`,
        ['--editor-font-family' as string]: settings.editorFontFamily,
        ['--prose-font-family' as string]: settings.proseFontFamily,
        ['--editor-line-height' as string]: String(settings.lineHeight),
        ['--markdown-max-width' as string]: `${settings.contentMaxWidth}px`,
      }}
    >
      <div className="no-print" style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', minHeight: 0 }}>
        <MenuBar
          activeTab={activeTab}
          isMarkdown={activeIsMarkdown}
          recentFiles={recentFiles}
          toolbarVisible={settings.toolbarVisible}
          sidebarVisible={sidebarVisible}
          wordWrap={settings.wordWrap}
          showWhitespace={settings.showWhitespace}
          focusMode={settings.focusMode}
          typewriterMode={settings.typewriterMode}
          alwaysOnTop={alwaysOnTop}
          dualPaneActive={!!secondPaneTab}
          isRecordingMacro={isRecordingMacro}
          macroStepCount={macroSteps.length}
          theme={settings.theme}
          actions={menuActions}
        />

        <div className={`toolbar-collapsible${settings.toolbarVisible ? '' : ' collapsed'}`}>
          <Toolbar
            sidebarVisible={sidebarVisible}
            viewMode={activeTab.viewMode}
            isMarkdown={activeIsMarkdown}
            isLargeFile={activeTab.isLargeFile}
            wordWrap={settings.wordWrap}
            showWhitespace={settings.showWhitespace}
            alwaysOnTop={alwaysOnTop}
            theme={settings.theme}
            canSave={!activeTab.isLargeFile}
            hasDirtyTabs={hasDirtyTabs}
            onToggleSidebar={() => setSidebarVisible((v) => !v)}
            onNew={handleNewTab}
            onNewMarkdown={handleNewMarkdownTab}
            onOpenFile={() => void handleOpenFileDialog()}
            onOpenFolder={() => void handleOpenFolderDialog()}
            onSave={() => void saveTab(activeTab, false)}
            onSaveAll={() => void handleSaveAll()}
            onChangeViewMode={handleChangeViewMode}
            onToggleFind={() => setFindOpen((o) => !o)}
            onOpenFindInFiles={openFindInFiles}
            onOpenDiff={() => setDiffConfig({ leftId: activeTab.id })}
            onOpenSettings={() => setSettingsOpen(true)}
            onToggleWordWrap={() => updateSettings({ wordWrap: !settings.wordWrap })}
            onToggleWhitespace={() => updateSettings({ showWhitespace: !settings.showWhitespace })}
            onToggleAlwaysOnTop={() => void handleToggleAlwaysOnTop()}
            onToggleTheme={() =>
              updateSettings({
                theme: settings.theme === 'dark' || settings.theme === 'onedark' ? 'light' : 'dark',
              })
            }
          />
        </div>

        <div className="main-area">
          <Sidebar
            visible={sidebarVisible}
            width={sidebarWidth}
            activeTab={sidebarTab}
            isMarkdown={activeIsMarkdown}
            isLargeFile={activeTab.isLargeFile}
            onChangeTab={setSidebarTab}
            rootFolder={rootFolder}
            activeFilePath={activeTab.path}
            outline={outline}
            onOpenFolder={() => void handleOpenFolderDialog()}
            onOpenFile={(p) => void openFilePath(p)}
            onOpenFileAtLine={handleOpenFileAtLine}
            onFilesModified={handleFilesModified}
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
              onCloseOthers={handleCloseOthers}
              onCloseRight={handleCloseRight}
              onCloseAll={handleCloseAll}
              onSaveTab={(id) => {
                const t = tabs.find((item) => item.id === id);
                if (t) void saveTab(t, false);
              }}
              onReloadTab={handleReloadTab}
              onCopyPath={(p) => void handleCopyText(p, '完整路径')}
              onCopyName={(n) => void handleCopyText(n, '文件名')}
              onRevealInExplorer={(p) => void handleRevealInExplorer(p)}
              onOpenInSecondPane={(id) => setSecondPaneTabId(id)}
              onStartDiff={(id) => setDiffConfig({ leftId: id })}
              onReorderTabs={handleReorderTabs}
              onNew={handleNewTab}
            />

            {activeTab.externalChangeDetected && (
              <div className="info-banner">
                <div className="info-banner-text">
                  <AlertTriangle size={14} />
                  <span>文件“{activeTab.title}”已在外部被修改，是否从磁盘重新加载？</span>
                </div>
                <div className="info-banner-actions">
                  <button className="banner-btn" onClick={() => handleReloadTab(activeTab.id)}>
                    重新加载
                  </button>
                  <button
                    className="banner-btn"
                    onClick={() =>
                      updateTab(activeTab.id, (t) => ({ ...t, externalChangeDetected: false }))
                    }
                  >
                    忽略
                  </button>
                </div>
              </div>
            )}

            {activeTab.isLargeFile && (
              <LargeFileBanner
                totalSize={activeTab.sizeBytes}
                chunkOffset={activeTab.chunkOffset}
                chunkLength={activeTab.chunkLength}
                hasMore={activeTab.hasMore}
                onPrevChunk={() =>
                  void loadChunk(Math.max(0, activeTab.chunkOffset - DEFAULT_CHUNK_SIZE), false)
                }
                onNextChunk={() =>
                  void loadChunk(activeTab.chunkOffset + activeTab.chunkLength, false)
                }
                onLoadMore={() =>
                  void loadChunk(activeTab.chunkOffset + activeTab.chunkLength, true)
                }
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

            {showMdFormatBar && <MarkdownFormatBar onInsert={handleInsertMdFormat} />}

            <div ref={editorHostRef} className="editor-host">
              {diffConfig ? (
                <DiffView
                  tabs={tabs}
                  initialLeftId={diffConfig.leftId}
                  initialRightId={diffConfig.rightId}
                  onClose={() => setDiffConfig(null)}
                />
              ) : (
                <>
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

                  <div className={`dual-pane-container${secondPaneTab ? ' split' : ''}`}>
                    <div className="dual-pane-primary">
                      {activeTab.viewMode === 'wysiwyg' &&
                      activeIsMarkdown &&
                      !activeTab.isLargeFile ? (
                        <WysiwygEditor
                          ref={wysiwygRef}
                          docKey={`${activeTab.id}:${activeTab.reloadVersion}`}
                          initialValue={activeTab.content}
                          docPath={activeTab.path}
                          focusMode={settings.focusMode}
                          typewriterMode={settings.typewriterMode}
                          onPasteImage={handlePasteImage}
                          onChange={handleContentChange}
                        />
                      ) : activeTab.viewMode === 'split' &&
                        activeIsMarkdown &&
                        !activeTab.isLargeFile ? (
                        <SplitView
                          ref={splitViewRef}
                          value={activeTab.content}
                          docPath={activeTab.path}
                          language={activeTab.language}
                          theme={settings.theme}
                          fontSize={settings.fontSize}
                          tabSize={settings.tabSize}
                          insertSpaces={settings.insertSpaces}
                          lineHeight={settings.lineHeight}
                          fontFamily={settings.editorFontFamily}
                          wordWrap={settings.wordWrap}
                          showWhitespace={settings.showWhitespace}
                          focusMode={settings.focusMode}
                          typewriterMode={settings.typewriterMode}
                          readOnly={activeTab.isLargeFile}
                          bookmarks={activeTab.bookmarks}
                          onChange={handleContentChange}
                          onCursorChange={handleCursorChange}
                          onBookmarksChange={handleBookmarksChange}
                          onPasteImage={handlePasteImage}
                          onRecordMacro={recordMacroStep}
                          onToggleTaskLine={handleToggleTaskLine}
                        />
                      ) : (
                        <CodeEditor
                          ref={codeEditorRef}
                          value={activeTab.content}
                          language={activeTab.language}
                          theme={settings.theme}
                          fontSize={settings.fontSize}
                          tabSize={settings.tabSize}
                          insertSpaces={settings.insertSpaces}
                          lineHeight={settings.lineHeight}
                          fontFamily={settings.editorFontFamily}
                          wordWrap={settings.wordWrap}
                          showWhitespace={settings.showWhitespace}
                          focusMode={settings.focusMode}
                          typewriterMode={settings.typewriterMode}
                          readOnly={activeTab.isLargeFile}
                          bookmarks={activeTab.bookmarks}
                          onChange={handleContentChange}
                          onCursorChange={handleCursorChange}
                          onBookmarksChange={handleBookmarksChange}
                          onPasteImage={activeIsMarkdown ? handlePasteImage : undefined}
                          onRecordMacro={recordMacroStep}
                        />
                      )}
                    </div>

                    {secondPaneTab && (
                      <div className="dual-pane-secondary">
                        <div className="dual-pane-header">
                          <span className="dual-pane-title" title={secondPaneTab.path ?? secondPaneTab.title}>
                            对照视图：{secondPaneTab.title}
                            {secondPaneTab.isDirty ? ' ●' : ''}
                          </span>
                          <button
                            className="icon-btn"
                            style={{ height: 22, minWidth: 22, padding: 0 }}
                            onClick={() => setSecondPaneTabId(null)}
                            title="关闭对照分屏"
                          >
                            <X size={13} />
                          </button>
                        </div>
                        <div className="dual-pane-editor">
                          <CodeEditor
                            key={`second-${secondPaneTab.id}`}
                            ref={secondCodeRef}
                            value={secondPaneTab.content}
                            language={secondPaneTab.language}
                            theme={settings.theme}
                            fontSize={settings.fontSize}
                            tabSize={settings.tabSize}
                            insertSpaces={settings.insertSpaces}
                            lineHeight={settings.lineHeight}
                            fontFamily={settings.editorFontFamily}
                            wordWrap={settings.wordWrap}
                            showWhitespace={settings.showWhitespace}
                            focusMode={false}
                            typewriterMode={false}
                            readOnly={secondPaneTab.isLargeFile}
                            bookmarks={secondPaneTab.bookmarks}
                            onChange={handleSecondContentChange}
                            onCursorChange={() => {}}
                            onBookmarksChange={() => {}}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </main>
        </div>

        <StatusBar
          tab={activeTab}
          isMarkdown={activeIsMarkdown}
          fontSize={settings.fontSize}
          tabSize={settings.tabSize}
          insertSpaces={settings.insertSpaces}
          onResetZoom={() => updateSettings({ fontSize: 14 })}
          onNextBookmark={() =>
            withCodeHandle((h) => {
              if (h.jumpNextBookmark() === null) showToast('当前文档暂无书签');
            }, true)
          }
          onChangeTabSize={(sz) => updateSettings({ tabSize: sz })}
          onToggleInsertSpaces={(ins) => updateSettings({ insertSpaces: ins })}
          onConvertIndent={(target) => {
            if (target === 'spaces') {
              applyTransform(
                (t) => convertIndentToSpaces(t, settings.tabSize),
                true,
                `已将缩进转换为 ${settings.tabSize} 空格`,
              );
              updateSettings({ insertSpaces: true });
            } else {
              applyTransform(
                (t) => convertIndentToTabs(t, settings.tabSize),
                true,
                '已将缩进转换为制表符 (Tab)',
              );
              updateSettings({ insertSpaces: false });
            }
          }}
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
            if (activeTab.path) void openFilePath(activeTab.path, enc, activeTab.id);
          }}
          onConvertEncoding={(enc: EncodingType) => {
            updateTab(activeTab.id, (t) => ({ ...t, encoding: enc, isDirty: true }));
            showToast(`保存时将转换为 ${enc} 编码`);
          }}
        />

        <GoToLineModal
          open={goToLineOpen}
          currentLine={activeTab.cursorLine}
          totalLines={totalLineCount}
          onJump={handleJumpToLine}
          onClose={() => setGoToLineOpen(false)}
        />

        <SettingsModal
          open={settingsOpen}
          settings={settings}
          onChange={updateSettings}
          onToast={showToast}
          onClose={() => setSettingsOpen(false)}
        />

        <StatsModal open={statsOpen} tab={activeTab} onClose={() => setStatsOpen(false)} />

        {isDraggingFile && <div className="drop-overlay">松开以打开文件</div>}
        {toast && <div className={`toast${toast.isError ? ' error' : ''}`}>{toast.text}</div>}
      </div>

      {/* Dedicated Print / Export PDF container */}
      <div className="print-only-document">
        {activeIsMarkdown ? (
          <article
            className="markdown-preview"
            dangerouslySetInnerHTML={{ __html: printHtml }}
          />
        ) : (
          <pre className="print-plain-text">{activeTab.content}</pre>
        )}
      </div>
    </div>
  );
}
