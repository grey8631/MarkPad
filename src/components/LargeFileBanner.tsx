import { AlertTriangle, ChevronLeft, ChevronRight, PlusCircle, Search } from 'lucide-react';
import { formatBytes } from '../utils/language';

interface LargeFileBannerProps {
  totalSize: number;
  chunkOffset: number;
  chunkLength: number;
  hasMore: boolean;
  onPrevChunk: () => void;
  onNextChunk: () => void;
  onLoadMore: () => void;
  onOpenSearch: () => void;
}

export function LargeFileBanner({
  totalSize,
  chunkOffset,
  chunkLength,
  hasMore,
  onPrevChunk,
  onNextChunk,
  onLoadMore,
  onOpenSearch,
}: LargeFileBannerProps) {
  const endOffset = chunkOffset + chunkLength;
  return (
    <div className="info-banner">
      <div className="info-banner-text">
        <AlertTriangle size={14} />
        <span>
          大文件分块只读模式（总大小 {formatBytes(totalSize)}，当前显示 {formatBytes(chunkOffset)} –{' '}
          {formatBytes(endOffset)}）
        </span>
      </div>
      <div className="info-banner-actions">
        <button className="banner-btn" onClick={onPrevChunk} disabled={chunkOffset === 0}>
          <ChevronLeft size={13} />
          上一块
        </button>
        <button className="banner-btn" onClick={onNextChunk} disabled={!hasMore}>
          下一块
          <ChevronRight size={13} />
        </button>
        <button className="banner-btn" onClick={onLoadMore} disabled={!hasMore}>
          <PlusCircle size={13} />
          追加加载
        </button>
        <button className="banner-btn" onClick={onOpenSearch}>
          <Search size={13} />
          全文搜索
        </button>
      </div>
    </div>
  );
}
