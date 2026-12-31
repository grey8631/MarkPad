import { X } from 'lucide-react';
import type { TabDocument } from '../types/editor';
import { formatBytes, getLanguageLabel } from '../utils/language';
import { computeDocumentStats } from '../utils/textOps';

interface StatsModalProps {
  open: boolean;
  tab: TabDocument;
  onClose: () => void;
}

export function StatsModal({ open, tab, onClose }: StatsModalProps) {
  if (!open) return null;
  const stats = computeDocumentStats(tab.content);

  const items = [
    ['文件名', tab.title],
    ['路径', tab.path ?? '未保存草稿'],
    ['语言 / 模式', `${getLanguageLabel(tab.language)} / ${tab.viewMode}`],
    ['编码 / 换行符', `${tab.encoding} / ${tab.lineEnding}`],
    ['文件大小', formatBytes(tab.sizeBytes)],
    ['总行数 / 非空行', `${stats.lines} 行 / ${stats.nonEmptyLines} 行`],
    ['总字符（含空白）', `${stats.chars}`],
    ['字符（不含空白）', `${stats.charsNoSpaces}`],
    ['中文字符数', `${stats.cjkChars}`],
    ['英文 / 数字词数', `${stats.latinWords}`],
    ['预计阅读时间', `约 ${stats.readMinutes} 分钟`],
  ];

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-dialog" style={{ width: 420 }}>
        <div className="modal-header">
          <span>文档统计信息</span>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div className="modal-body">
          <div className="stats-grid">
            {items.map(([k, v]) => (
              <div key={k} className="stats-row">
                <span className="stats-key">{k}</span>
                <span className="stats-val" title={v}>
                  {v}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="modal-footer">
          <button className="primary-btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
