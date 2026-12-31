import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import { Crepe } from '@milkdown/crepe';
import { resolveLocalImageSrc } from '../utils/markdown';

export interface WysiwygEditorHandle {
  scrollToHeadingIndex: (index: number) => void;
  focus: () => void;
}

interface WysiwygEditorProps {
  docKey: string;
  initialValue: string;
  docPath: string | null;
  focusMode: boolean;
  typewriterMode: boolean;
  onPasteImage?: (base64: string, ext: string) => Promise<string | null>;
  onChange: (markdown: string) => void;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export const WysiwygEditor = forwardRef<WysiwygEditorHandle, WysiwygEditorProps>(
  ({ docKey, initialValue, docPath, focusMode, typewriterMode, onPasteImage, onChange }, ref) => {
    const hostRef = useRef<HTMLDivElement>(null);
    const crepeRef = useRef<Crepe | null>(null);
    const onChangeRef = useRef(onChange);
    const onPasteImageRef = useRef(onPasteImage);
    const docPathRef = useRef(docPath);
    const typewriterRef = useRef(typewriterMode);

    onChangeRef.current = onChange;
    onPasteImageRef.current = onPasteImage;
    docPathRef.current = docPath;
    typewriterRef.current = typewriterMode;

    useEffect(() => {
      const container = hostRef.current;
      if (!container) return;

      container.innerHTML = '';
      let disposed = false;
      let userInteracted = false;
      let ready = false;

      const markInteracted = () => {
        userInteracted = true;
      };
      const handleSelectionFocus = () => {
        if (!focusMode && !typewriterRef.current) return;
        const pm = container.querySelector('.ProseMirror');
        if (!pm) return;
        const sel = window.getSelection();
        if (!sel || !sel.anchorNode || !pm.contains(sel.anchorNode)) return;
        let el: HTMLElement | null =
          sel.anchorNode.nodeType === Node.ELEMENT_NODE
            ? (sel.anchorNode as HTMLElement)
            : sel.anchorNode.parentElement;
        while (el && el.parentElement !== pm) {
          el = el.parentElement;
        }
        pm.querySelectorAll('.wysiwyg-active-block').forEach((n) =>
          n.classList.remove('wysiwyg-active-block'),
        );
        if (el) {
          el.classList.add('wysiwyg-active-block');
          if (typewriterRef.current) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      };

      container.addEventListener('keydown', markInteracted, true);
      container.addEventListener('input', markInteracted, true);
      container.addEventListener('paste', markInteracted, true);
      container.addEventListener('pointerdown', markInteracted, true);
      document.addEventListener('selectionchange', handleSelectionFocus);

      const crepe = new Crepe({
        root: container,
        defaultValue: initialValue,
        featureConfigs: {
          [Crepe.Feature.Placeholder]: {
            text: '开始输入 Markdown（支持 / 快捷命令、粘贴截图自动存图、表格与代码块）…',
            mode: 'block',
          },
          [Crepe.Feature.ImageBlock]: {
            proxyDomURL: (url: string) => resolveLocalImageSrc(url, docPathRef.current),
            onUpload: async (file: File) => {
              const dataUrl = await fileToDataUrl(file);
              const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
              const saved = await onPasteImageRef.current?.(dataUrl, ext);
              return saved || dataUrl;
            },
          },
        },
      });

      crepe.on((listener) => {
        listener.markdownUpdated((_ctx, markdown, prevMarkdown) => {
          if (disposed || !ready) return;
          if (!userInteracted) return;
          if (markdown !== prevMarkdown) {
            onChangeRef.current(markdown);
          }
        });
      });

      crepeRef.current = crepe;

      crepe
        .create()
        .then(() => {
          if (!disposed) {
            ready = true;
          }
        })
        .catch((err) => {
          console.error('Milkdown Crepe init failed:', err);
        });

      return () => {
        disposed = true;
        container.removeEventListener('keydown', markInteracted, true);
        container.removeEventListener('input', markInteracted, true);
        container.removeEventListener('paste', markInteracted, true);
        container.removeEventListener('pointerdown', markInteracted, true);
        document.removeEventListener('selectionchange', handleSelectionFocus);
        crepeRef.current = null;
        void crepe.destroy();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [docKey]);

    useImperativeHandle(ref, () => ({
      scrollToHeadingIndex(index: number) {
        const container = hostRef.current;
        if (!container) return;
        const headings = container.querySelectorAll('h1, h2, h3, h4, h5, h6');
        const target = headings[index] as HTMLElement | undefined;
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
      focus() {
        const pm = hostRef.current?.querySelector('.ProseMirror') as HTMLElement | null;
        pm?.focus();
      },
    }));

    return (
      <div
        ref={hostRef}
        className={`wysiwyg-host${focusMode ? ' focus-mode' : ''}`}
      />
    );
  },
);

WysiwygEditor.displayName = 'WysiwygEditor';
