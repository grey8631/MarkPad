import { useMemo, useRef, useState } from 'react';
import { diffLines } from 'diff';
import { invoke } from '@tauri-apps/api/core';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { ArrowLeftRight, FolderOpen, X } from 'lucide-react';
import type { FileData, TabDocument } from '../types/editor';

interface DiffViewProps {
  tabs: TabDocument[];
  initialLeftId: string;
  initialRightId?: string;
  onClose: () => void;
}

interface DiffRow {
  leftNum: number | null;
  leftText: string;
  leftKind: 'same' | 'removed' | 'empty';
  rightNum: number | null;
  rightText: string;
  rightKind: 'same' | 'added' | 'empty';
}

export function DiffView({ tabs, initialLeftId, initialRightId, onClose }: DiffViewProps) {
  const [leftId, setLeftId] = useState(initialLeftId);
  const [rightId, setRightId] = useState(
    initialRightId ?? tabs.find((t) => t.id !== initialLeftId)?.id ?? initialLeftId,
  );
  const [externalRight, setExternalRight] = useState<{ name: string; content: string } | null>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const syncingRef = useRef(false);

  const leftTab = tabs.find((t) => t.id === leftId) ?? tabs[0];
  const rightTab = rightId === '__external__' ? null : tabs.find((t) => t.id === rightId) ?? tabs[0];

  const leftText = leftTab?.content ?? '';
  const rightText = externalRight && rightId === '__external__' ? externalRight.content : rightTab?.content ?? '';

  const { rows, addedCount, removedCount } = useMemo(() => {
    const parts = diffLines(leftText, rightText);
    const out: DiffRow[] = [];
    let lNum = 1;
    let rNum = 1;
    let added = 0;
    let removed = 0;

    let i = 0;
    while (i < parts.length) {
      const part = parts[i];
      const next = parts[i + 1];
      if (part.removed && next && next.added) {
        const remLines = part.value.replace(/\n$/, '').split('\n');
        const addLines = next.value.replace(/\n$/, '').split('\n');
        const maxLen = Math.max(remLines.length, addLines.length);
        for (let k = 0; k < maxLen; k++) {
          const hasL = k < remLines.length;
          const hasR = k < addLines.length;
          out.push({
            leftNum: hasL ? lNum++ : null,
            leftText: hasL ? remLines[k] : '',
            leftKind: hasL ? 'removed' : 'empty',
            rightNum: hasR ? rNum++ : null,
            rightText: hasR ? addLines[k] : '',
            rightKind: hasR ? 'added' : 'empty',
          });
          if (hasL) removed++;
          if (hasR) added++;
        }
        i += 2;
      } else if (part.removed) {
        const remLines = part.value.replace(/\n$/, '').split('\n');
        for (const line of remLines) {
          out.push({
            leftNum: lNum++,
            leftText: line,
            leftKind: 'removed',
            rightNum: null,
            rightText: '',
            rightKind: 'empty',
          });
          removed++;
        }
        i++;
      } else if (part.added) {
        const addLines = part.value.replace(/\n$/, '').split('\n');
        for (const line of addLines) {
          out.push({
            leftNum: null,
            leftText: '',
            leftKind: 'empty',
            rightNum: rNum++,
            rightText: line,
            rightKind: 'added',
          });
          added++;
        }
        i++;
      } else {
        const sameLines = part.value.split('\n');
        if (sameLines[sameLines.length - 1] === '') sameLines.pop();
        for (const line of sameLines) {
          out.push({
            leftNum: lNum++,
            leftText: line,
            leftKind: 'same',
            rightNum: rNum++,
            rightText: line,
            rightKind: 'same',
          });
        }
        i++;
      }
    }
    return { rows: out, addedCount: added, removedCount: removed };
  }, [leftText, rightText]);

  const syncScroll = (source: 'left' | 'right') => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    const from = source === 'left' ? leftRef.current : rightRef.current;
    const to = source === 'left' ? rightRef.current : leftRef.current;
    if (from && to) {
      to.scrollTop = from.scrollTop;
      to.scrollLeft = from.scrollLeft;
    }
    window.requestAnimationFrame(() => {
      syncingRef.current = false;
    });
  };

  const pickExternalFile = async () => {
    const selected = await openDialog({
      multiple: false,
      directory: false,
      title: '选择用于对比的右侧文件',
    });
    if (typeof selected === 'string') {
      const data = await invoke<FileData>('open_file', { path: selected, forcedEncoding: null });
      setExternalRight({ name: data.name, content: data.content });
      setRightId('__external__');
    }
  };

  return (
    <div className="diff-view">
      <div className="diff-toolbar">
        <div className="diff-controls">
          <span className="diff-label">左侧：</span>
          <select className="diff-select" value={leftId} onChange={(e) => setLeftId(e.target.value)}>
            {tabs.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
          <button
            className="icon-btn"
            onClick={() => {
              if (rightId !== '__external__') {
                const tmp = leftId;
                setLeftId(rightId);
                setRightId(tmp);
              }
            }}
            title="交换左右文件"
          >
            <ArrowLeftRight size={14} />
          </button>
          <span className="diff-label">右侧：</span>
          <select className="diff-select" value={rightId} onChange={(e) => setRightId(e.target.value)}>
            {tabs.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
            {externalRight && <option value="__external__">{externalRight.name}（外部）</option>}
          </select>
          <button className="find-action-btn" onClick={() => void pickExternalFile()}>
            <FolderOpen size={13} style={{ marginRight: 4 }} />
            选择外部文件
          </button>
        </div>
        <div className="diff-controls">
          <span className="diff-stat-add">+{addedCount}</span>
          <span className="diff-stat-del">-{removedCount}</span>
          <button className="icon-btn" onClick={onClose} title="退出差异对比">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="diff-panes">
        <div ref={leftRef} className="diff-pane" onScroll={() => syncScroll('left')}>
          {rows.map((r, i) => (
            <div key={`l-${i}`} className={`diff-row diff-${r.leftKind}`}>
              <span className="diff-ln">{r.leftNum ?? ''}</span>
              <span className="diff-text">{r.leftText || ' '}</span>
            </div>
          ))}
        </div>
        <div ref={rightRef} className="diff-pane" onScroll={() => syncScroll('right')}>
          {rows.map((r, i) => (
            <div key={`r-${i}`} className={`diff-row diff-${r.rightKind}`}>
              <span className="diff-ln">{r.rightNum ?? ''}</span>
              <span className="diff-text">{r.rightText || ' '}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
