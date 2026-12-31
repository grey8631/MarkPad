import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface GoToLineModalProps {
  open: boolean;
  currentLine: number;
  totalLines: number;
  onJump: (line: number) => void;
  onClose: () => void;
}

export function GoToLineModal({
  open,
  currentLine,
  totalLines,
  onJump,
  onClose,
}: GoToLineModalProps) {
  const [value, setValue] = useState(String(currentLine));
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setValue(String(currentLine));
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 0);
    }
  }, [open, currentLine]);

  if (!open) return null;

  const submit = () => {
    const parsed = parseInt(value.trim(), 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      onJump(Math.min(parsed, Math.max(1, totalLines)));
      onClose();
    }
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-dialog"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }}
      >
        <div className="modal-header">
          <span>跳转到行</span>
          <button className="icon-btn" onClick={onClose} title="关闭 (Esc)">
            <X size={14} />
          </button>
        </div>
        <div className="modal-body">
          <div className="modal-hint">
            当前第 <strong>{currentLine}</strong> 行，范围：1 – {totalLines}
          </div>
          <input
            ref={inputRef}
            type="number"
            min={1}
            max={Math.max(1, totalLines)}
            className="find-input"
            style={{ width: '100%', height: 32 }}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
            }}
          />
        </div>
        <div className="modal-footer">
          <button className="find-action-btn" onClick={onClose}>
            取消
          </button>
          <button className="primary-btn" onClick={submit}>
            跳转
          </button>
        </div>
      </div>
    </div>
  );
}
