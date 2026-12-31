import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { X } from 'lucide-react';
import {
  DEFAULT_EDITOR_SETTINGS,
  THEME_OPTIONS,
  type EditorSettings,
  type IntegrationStatus,
} from '../types/editor';

interface SettingsModalProps {
  open: boolean;
  settings: EditorSettings;
  onChange: (patch: Partial<EditorSettings>) => void;
  onToast: (msg: string, isError?: boolean) => void;
  onClose: () => void;
}

const CODE_FONT_PRESETS: { label: string; value: string }[] = [
  { label: '默认等宽组合 (Cascadia / Consolas)', value: DEFAULT_EDITOR_SETTINGS.editorFontFamily },
  { label: 'Consolas', value: "'Consolas', 'Microsoft YaHei Mono', monospace" },
  { label: 'Cascadia Code', value: "'Cascadia Code', 'Consolas', monospace" },
  { label: 'Courier New', value: "'Courier New', monospace" },
  { label: '微软雅黑 (Microsoft YaHei)', value: "'Microsoft YaHei', sans-serif" },
  { label: '新宋体 (NSimSun)', value: "'NSimSun', 'SimSun', monospace" },
  { label: '楷体 (KaiTi)', value: "'KaiTi', serif" },
  { label: '仿宋 (FangSong)', value: "'FangSong', serif" },
  { label: '黑体 (SimHei)', value: "'SimHei', sans-serif" },
];

const PROSE_FONT_PRESETS: { label: string; value: string }[] = [
  { label: '默认无衬线 (Segoe UI / 微软雅黑)', value: DEFAULT_EDITOR_SETTINGS.proseFontFamily },
  { label: '微软雅黑 (Microsoft YaHei)', value: "'Microsoft YaHei', sans-serif" },
  { label: '宋体 (SimSun)', value: "'SimSun', serif" },
  { label: '楷体 (KaiTi)', value: "'KaiTi', serif" },
  { label: '仿宋 (FangSong)', value: "'FangSong', serif" },
  { label: '黑体 (SimHei)', value: "'SimHei', sans-serif" },
  { label: 'Segoe UI', value: "'Segoe UI', 'Microsoft YaHei', sans-serif" },
  { label: 'Georgia 衬线体', value: "'Georgia', 'SimSun', serif" },
  { label: 'Times New Roman', value: "'Times New Roman', 'SimSun', serif" },
];

function cssFontForSystemName(name: string): string {
  const escaped = name.replace(/'/g, "\\'");
  return `'${escaped}', 'Microsoft YaHei', sans-serif`;
}

export function SettingsModal({
  open,
  settings,
  onChange,
  onToast,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<'appearance' | 'editor' | 'windows'>('appearance');
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  const [winStatus, setWinStatus] = useState<IntegrationStatus>({
    contextMenu: false,
    assocMd: false,
    assocTxt: false,
  });

  useEffect(() => {
    if (!open) return;
    invoke<IntegrationStatus>('get_windows_integration_status')
      .then(setWinStatus)
      .catch(() => {});
    if (systemFonts.length === 0) {
      invoke<string[]>('list_system_fonts')
        .then(setSystemFonts)
        .catch(() => {});
    }
  }, [open, systemFonts.length]);

  if (!open) return null;

  const toggleContextMenu = async () => {
    const next = !winStatus.contextMenu;
    try {
      await invoke('set_context_menu_integration', { enable: next });
      setWinStatus((s) => ({ ...s, contextMenu: next }));
      onToast(next ? '已添加到 Windows 右键菜单' : '已从右键菜单移除');
    } catch (err) {
      onToast(String(err), true);
    }
  };

  const toggleAssoc = async (ext: '.md' | '.txt') => {
    const current = ext === '.md' ? winStatus.assocMd : winStatus.assocTxt;
    const next = !current;
    try {
      await invoke('set_file_association', { ext, enable: next });
      setWinStatus((s) => ({
        ...s,
        assocMd: ext === '.md' ? next : s.assocMd,
        assocTxt: ext === '.txt' ? next : s.assocTxt,
      }));
      onToast(next ? `已将当前用户 ${ext} 关联到 MarkPad` : `已取消 ${ext} 关联`);
    } catch (err) {
      onToast(String(err), true);
    }
  };

  const hasCustomEditorFont =
    !CODE_FONT_PRESETS.some((p) => p.value === settings.editorFontFamily) &&
    !systemFonts.some((name) => cssFontForSystemName(name) === settings.editorFontFamily);

  const hasCustomProseFont =
    !PROSE_FONT_PRESETS.some((p) => p.value === settings.proseFontFamily) &&
    !systemFonts.some((name) => cssFontForSystemName(name) === settings.proseFontFamily);

  return (
    <div
      className="modal-backdrop"
      style={{ paddingTop: 64 }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-dialog settings-dialog"
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
      >
        <div className="modal-header">
          <span>设置</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="settings-tabs">
          <button
            className={`sidebar-tab${tab === 'appearance' ? ' active' : ''}`}
            onClick={() => setTab('appearance')}
          >
            外观与字体
          </button>
          <button
            className={`sidebar-tab${tab === 'editor' ? ' active' : ''}`}
            onClick={() => setTab('editor')}
          >
            编辑与排版
          </button>
          <button
            className={`sidebar-tab${tab === 'windows' ? ' active' : ''}`}
            onClick={() => setTab('windows')}
          >
            系统集成
          </button>
        </div>

        <div className="modal-body settings-body">
          {tab === 'appearance' && (
            <>
              <div className="settings-field">
                <label className="settings-label">预设主题</label>
                <div className="theme-swatches">
                  {THEME_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      className={`theme-swatch${settings.theme === t.id ? ' active' : ''}`}
                      onClick={() => onChange({ theme: t.id })}
                    >
                      <span
                        className="theme-swatch-preview"
                        style={{ background: t.bg, color: t.fg, borderColor: t.accent }}
                      >
                        Aa
                      </span>
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-row">
                <label className="settings-label">字号（px）</label>
                <input
                  type="number"
                  min={10}
                  max={32}
                  className="find-input settings-num"
                  value={settings.fontSize}
                  onChange={(e) =>
                    onChange({ fontSize: Math.max(10, Math.min(32, Number(e.target.value) || 14)) })
                  }
                />
              </div>

              <div className="settings-row">
                <label className="settings-label">行高倍率</label>
                <input
                  type="number"
                  step={0.05}
                  min={1.2}
                  max={2.4}
                  className="find-input settings-num"
                  value={settings.lineHeight}
                  onChange={(e) =>
                    onChange({ lineHeight: Math.max(1.2, Math.min(2.4, Number(e.target.value) || 1.65)) })
                  }
                />
              </div>

              <div className="settings-row">
                <label className="settings-label">Markdown 正文最大宽度（px）</label>
                <input
                  type="number"
                  step={20}
                  min={560}
                  max={1400}
                  className="find-input settings-num"
                  value={settings.contentMaxWidth}
                  onChange={(e) =>
                    onChange({
                      contentMaxWidth: Math.max(560, Math.min(1400, Number(e.target.value) || 840)),
                    })
                  }
                />
              </div>

              <div className="settings-field">
                <div className="settings-row">
                  <label className="settings-label">代码 / TXT 记事本字体</label>
                  <button
                    className="find-action-btn"
                    style={{ height: 22, fontSize: 11 }}
                    onClick={() => onChange({ editorFontFamily: DEFAULT_EDITOR_SETTINGS.editorFontFamily })}
                  >
                    恢复默认
                  </button>
                </div>
                <select
                  className="diff-select"
                  style={{ width: '100%' }}
                  value={settings.editorFontFamily}
                  onChange={(e) => onChange({ editorFontFamily: e.target.value })}
                >
                  <optgroup label="常用推荐">
                    {CODE_FONT_PRESETS.map((p) => (
                      <option key={`code-${p.label}`} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                  {systemFonts.length > 0 && (
                    <optgroup label={`本机系统字体（${systemFonts.length}）`}>
                      {systemFonts.map((name) => (
                        <option key={`sys-code-${name}`} value={cssFontForSystemName(name)}>
                          {name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {hasCustomEditorFont && (
                    <option value={settings.editorFontFamily}>自定义：{settings.editorFontFamily}</option>
                  )}
                </select>
                <div
                  className="font-preview-box"
                  style={{ fontFamily: settings.editorFontFamily, fontSize: settings.fontSize }}
                >
                  const msg = "你好 MarkPad 0123456789"; // preview
                </div>
              </div>

              <div className="settings-field">
                <div className="settings-row">
                  <label className="settings-label">Markdown 正文字体</label>
                  <button
                    className="find-action-btn"
                    style={{ height: 22, fontSize: 11 }}
                    onClick={() => onChange({ proseFontFamily: DEFAULT_EDITOR_SETTINGS.proseFontFamily })}
                  >
                    恢复默认
                  </button>
                </div>
                <select
                  className="diff-select"
                  style={{ width: '100%' }}
                  value={settings.proseFontFamily}
                  onChange={(e) => onChange({ proseFontFamily: e.target.value })}
                >
                  <optgroup label="常用推荐">
                    {PROSE_FONT_PRESETS.map((p) => (
                      <option key={`prose-${p.label}`} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                  {systemFonts.length > 0 && (
                    <optgroup label={`本机系统字体（${systemFonts.length}）`}>
                      {systemFonts.map((name) => (
                        <option key={`sys-prose-${name}`} value={cssFontForSystemName(name)}>
                          {name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {hasCustomProseFont && (
                    <option value={settings.proseFontFamily}>自定义：{settings.proseFontFamily}</option>
                  )}
                </select>
                <div
                  className="font-preview-box"
                  style={{ fontFamily: settings.proseFontFamily, fontSize: settings.fontSize + 1 }}
                >
                  春江潮水连海平 · Markdown Live Font Preview 2026
                </div>
              </div>
            </>
          )}

          {tab === 'editor' && (
            <>
              <div className="settings-row">
                <label className="settings-label">Tab 缩进宽度</label>
                <select
                  className="diff-select"
                  value={settings.tabSize}
                  onChange={(e) => onChange({ tabSize: Number(e.target.value) })}
                >
                  <option value={2}>2 个空格</option>
                  <option value={4}>4 个空格</option>
                  <option value={8}>8 个空格</option>
                </select>
              </div>

              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={settings.insertSpaces}
                  onChange={(e) => onChange({ insertSpaces: e.target.checked })}
                />
                <span>按 Tab 键插入空格（取消勾选则插入制表符 `\t`）</span>
              </label>

              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={settings.wordWrap}
                  onChange={(e) => onChange({ wordWrap: e.target.checked })}
                />
                <span>自动换行（Alt+Z）</span>
              </label>

              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={settings.showWhitespace}
                  onChange={(e) => onChange({ showWhitespace: e.target.checked })}
                />
                <span>在源码/纯文本模式下显示空白字符</span>
              </label>

              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={settings.focusMode}
                  onChange={(e) => onChange({ focusMode: e.target.checked })}
                />
                <span>专注模式（淡化非当前行/段落）</span>
              </label>

              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={settings.typewriterMode}
                  onChange={(e) => onChange({ typewriterMode: e.target.checked })}
                />
                <span>打字机模式（编辑时当前行保持垂直居中）</span>
              </label>

              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={settings.autoSaveSession}
                  onChange={(e) => onChange({ autoSaveSession: e.target.checked })}
                />
                <span>自动保存会话与未保存草稿（存放在程序同级 `markpad_data`）</span>
              </label>
            </>
          )}

          {tab === 'windows' && (
            <>
              <div className="modal-hint" style={{ marginBottom: 6 }}>
                仅写入当前用户注册表（`HKCU\Software\Classes`），无需管理员权限，随时可关闭恢复。
              </div>

              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={winStatus.contextMenu}
                  onChange={() => void toggleContextMenu()}
                />
                <span>添加 Windows 资源管理器右键菜单「用 MarkPad 打开」</span>
              </label>

              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={winStatus.assocMd}
                  onChange={() => void toggleAssoc('.md')}
                />
                <span>注册 `.md` 文件关联（当前用户）</span>
              </label>

              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={winStatus.assocTxt}
                  onChange={() => void toggleAssoc('.txt')}
                />
                <span>注册 `.txt` 文件关联（当前用户）</span>
              </label>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="primary-btn" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
