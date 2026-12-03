import React, { useEffect, useRef, useState } from 'react';

interface RichTextEditorProps {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  placeholder?: string;
  heightClass?: string;
}

const escapeHtmlText = (raw: string): string =>
  raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  disabled = false,
  placeholder = 'Write details here...',
  heightClass = 'h-44',
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastRangeRef = useRef<Range | null>(null);
  const lastEmittedValueRef = useRef<string>('');
  const hasHydratedRef = useRef<boolean>(false);

  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [isUnderline, setIsUnderline] = useState(false);
  const [isBulletList, setIsBulletList] = useState(false);
  const [isNumberList, setIsNumberList] = useState(false);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const normalizedIncoming = value || '';
    if (
      !hasHydratedRef.current ||
      (normalizedIncoming !== lastEmittedValueRef.current &&
        el.innerHTML !== normalizedIncoming)
    ) {
      el.innerHTML = normalizedIncoming;
      lastEmittedValueRef.current = normalizedIncoming;
      hasHydratedRef.current = true;
    }
  }, [value]);

  const saveSelection = () => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (el.contains(range.commonAncestorContainer)) {
      lastRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = () => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;

    if (sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      return;
    }

    if (lastRangeRef.current && el.contains(lastRangeRef.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(lastRangeRef.current);
      return;
    }

    const fallbackRange = document.createRange();
    fallbackRange.selectNodeContents(el);
    fallbackRange.collapse(false);
    sel.removeAllRanges();
    sel.addRange(fallbackRange);
  };

  const updateActiveStates = () => {
    saveSelection();
    try {
      setIsBold(document.queryCommandState('bold'));
      setIsItalic(document.queryCommandState('italic'));
      setIsUnderline(document.queryCommandState('underline'));
      setIsBulletList(document.queryCommandState('insertUnorderedList'));
      setIsNumberList(document.queryCommandState('insertOrderedList'));
    } catch {
      // Ignore queryCommandState errors on unfocused selections
    }
  };

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const html = el.innerHTML;
    lastEmittedValueRef.current = html;
    onChange(html);
  };

  const execCommand = (command: string) => {
    if (disabled) return;
    restoreSelection();
    document.execCommand(command, false);
    saveSelection();
    updateActiveStates();
    emitChange();
  };

  const insertToggleList = () => {
    if (disabled || !editorRef.current) return;
    restoreSelection();

    const sel = window.getSelection();
    const selectedText = sel ? sel.toString().trim() : '';
    const summaryLabel = selectedText ? escapeHtmlText(selectedText) : 'Toggle heading';

    const detailsEl = document.createElement('details');
    detailsEl.open = true;

    const summaryEl = document.createElement('summary');
    summaryEl.textContent = summaryLabel;

    const bodyEl = document.createElement('p');
    bodyEl.textContent = 'Write toggle content...';

    detailsEl.appendChild(summaryEl);
    detailsEl.appendChild(bodyEl);

    const trailingPara = document.createElement('p');
    trailingPara.innerHTML = '<br>';

    if (sel && sel.rangeCount > 0 && editorRef.current.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(trailingPara);
      range.insertNode(detailsEl);

      const newRange = document.createRange();
      newRange.selectNodeContents(selectedText ? bodyEl : summaryEl);
      sel.removeAllRanges();
      sel.addRange(newRange);
    } else {
      editorRef.current.appendChild(detailsEl);
      editorRef.current.appendChild(trailingPara);
    }

    saveSelection();
    updateActiveStates();
    emitChange();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter') return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;

    let node: Node | null = sel.anchorNode;
    while (node && node !== editorRef.current) {
      if (node.nodeName === 'SUMMARY') {
        e.preventDefault();
        const detailsEl = node.parentElement;
        if (detailsEl && detailsEl.nodeName === 'DETAILS') {
          (detailsEl as HTMLDetailsElement).open = true;
          let targetBody = detailsEl.querySelector('p, div');
          if (!targetBody) {
            targetBody = document.createElement('p');
            targetBody.innerHTML = '<br>';
            detailsEl.appendChild(targetBody);
          }
          const range = document.createRange();
          range.selectNodeContents(targetBody);
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
          emitChange();
        }
        return;
      }
      node = node.parentNode;
    }
  };

  const isEmpty =
    !value ||
    (value.replace(/<[^>]*>/g, '').trim() === '' && !/<details\b/i.test(value));

  return (
    <div
      className={`flex flex-col ${heightClass} resize-y overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors focus-within:ring-2 focus-within:ring-primary/10 focus-within:border-primary ${
        disabled ? 'opacity-50 pointer-events-none' : ''
      }`}
    >
      <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 border-b border-slate-100 shrink-0">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execCommand('bold')}
          disabled={disabled}
          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            isBold ? 'bg-primary text-white' : 'hover:bg-white text-primary'
          }`}
        >
          Bold
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execCommand('italic')}
          disabled={disabled}
          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            isItalic ? 'bg-primary text-white' : 'hover:bg-white text-primary'
          }`}
        >
          Italic
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execCommand('underline')}
          disabled={disabled}
          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            isUnderline ? 'bg-primary text-white' : 'hover:bg-white text-primary'
          }`}
        >
          Underline
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execCommand('insertUnorderedList')}
          disabled={disabled}
          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            isBulletList ? 'bg-primary text-white' : 'hover:bg-white text-primary'
          }`}
        >
          Bullet List
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execCommand('insertOrderedList')}
          disabled={disabled}
          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            isNumberList ? 'bg-primary text-white' : 'hover:bg-white text-primary'
          }`}
        >
          Number List
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={insertToggleList}
          disabled={disabled}
          className="px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer hover:bg-white text-primary"
        >
          Toggle List
        </button>
      </div>

      <div className="relative flex-1 min-h-0 flex flex-col">
        {isEmpty && (
          <span className="pointer-events-none select-none absolute top-3 left-3.5 right-3.5 text-base md:text-sm text-slate-400">
            {placeholder}
          </span>
        )}
        <div
          ref={editorRef}
          contentEditable={!disabled}
          onInput={() => {
            emitChange();
            updateActiveStates();
          }}
          onKeyDown={handleKeyDown}
          onKeyUp={updateActiveStates}
          onMouseUp={updateActiveStates}
          onBlur={saveSelection}
          className="xeenaps-rich-editor flex-1 h-full px-3.5 py-3 text-base md:text-sm overflow-y-auto outline-none leading-relaxed text-slate-700"
        />
      </div>
    </div>
  );
};

export default RichTextEditor;
