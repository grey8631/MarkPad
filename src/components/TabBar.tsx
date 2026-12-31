import { Plus, X } from 'lucide-react';
import type { TabDocument } from '../types/editor';

interface TabBarProps {
  tabs: TabDocument[];
  activeTabId: string;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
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
    case 'html':
      return 'HTML';
    case 'css':
      return 'CSS';
    case 'xml':
      return 'XML';
    case 'sql':
      return 'SQL';
    default:
      return 'TXT';
  }
}

export function TabBar({ tabs, activeTabId, onSelect, onClose, onNew }: TabBarProps) {
  return (
    <div className="tab-bar">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            className={`tab-item${isActive ? ' active' : ''}`}
            onClick={() => onSelect(tab.id)}
            onMouseDown={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                onClose(tab.id);
              }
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
      <button className="tab-add-btn" onClick={onNew} title="新建标签页 (Ctrl+N)">
        <Plus size={15} />
      </button>
    </div>
  );
}
