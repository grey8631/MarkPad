import {
  Bold,
  CheckSquare,
  Code,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link,
  List,
  Minus,
  Quote,
  Strikethrough,
  Table,
} from 'lucide-react';
import type { MarkdownFormatKind } from '../types/editor';

interface MarkdownFormatBarProps {
  onInsert: (kind: MarkdownFormatKind) => void;
}

export function MarkdownFormatBar({ onInsert }: MarkdownFormatBarProps) {
  const buttons: { kind: MarkdownFormatKind; label: string; icon: JSX.Element }[] = [
    { kind: 'h1', label: '一级标题 (Ctrl+1)', icon: <Heading1 size={14} /> },
    { kind: 'h2', label: '二级标题 (Ctrl+2)', icon: <Heading2 size={14} /> },
    { kind: 'h3', label: '三级标题 (Ctrl+3)', icon: <Heading3 size={14} /> },
    { kind: 'bold', label: '加粗 (Ctrl+B)', icon: <Bold size={14} /> },
    { kind: 'italic', label: '斜体 (Ctrl+I)', icon: <Italic size={14} /> },
    { kind: 'strike', label: '删除线', icon: <Strikethrough size={14} /> },
    { kind: 'code', label: '行内代码', icon: <Code size={14} /> },
    { kind: 'codeblock', label: '代码块', icon: <FileCode2 size={14} /> },
    { kind: 'quote', label: '引用', icon: <Quote size={14} /> },
    { kind: 'ul', label: '无序列表', icon: <List size={14} /> },
    { kind: 'task', label: '任务清单', icon: <CheckSquare size={14} /> },
    { kind: 'table', label: '插入表格', icon: <Table size={14} /> },
    { kind: 'link', label: '插入链接 (Ctrl+K)', icon: <Link size={14} /> },
    { kind: 'hr', label: '分割线', icon: <Minus size={14} /> },
  ];

  return (
    <div className="md-format-bar">
      {buttons.map((b) => (
        <button
          key={b.kind}
          className="md-fmt-btn"
          title={b.label}
          onClick={() => onInsert(b.kind)}
        >
          {b.icon}
        </button>
      ))}
    </div>
  );
}
