import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import { Crepe } from '@milkdown/crepe';

export interface WysiwygEditorHandle {
  scrollToHeadingIndex: (index: number) => void;
  focus: () => void;
}

interface WysiwygEditorProps {
  docKey: string;
  initialValue: string;
  onChange: (markdown: string) => void;
}

export const WysiwygEditor = forwardRef<WysiwygEditorHandle, WysiwygEditorProps>(
  ({ docKey, initialValue, onChange }, ref) => {
    const hostRef = useRef<HTMLDivElement>(null);
    const crepeRef = useRef<Crepe | null>(null);
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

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
      container.addEventListener('keydown', markInteracted, true);
      container.addEventListener('input', markInteracted, true);
      container.addEventListener('paste', markInteracted, true);
      container.addEventListener('pointerdown', markInteracted, true);

      const crepe = new Crepe({
        root: container,
        defaultValue: initialValue,
        featureConfigs: {
          [Crepe.Feature.Placeholder]: {
            text: '开始输入 Markdown（支持 / 快捷命令、所见即所得表格与代码块）…',
            mode: 'block',
          },
        },
      });

      crepe.on((listener) => {
        listener.markdownUpdated((_ctx, markdown, prevMarkdown) => {
          if (disposed || !ready) return;
          // Guard against Milkdown initial mount normalization marking an unmodified file dirty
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
        crepeRef.current = null;
        void crepe.destroy();
      };
      // Remount cleanly per tab / explicit reload key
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

    return <div ref={hostRef} className="wysiwyg-host" />;
  },
);

WysiwygEditor.displayName = 'WysiwygEditor';
