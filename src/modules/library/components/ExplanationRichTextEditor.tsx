import React, { useEffect, useRef, useState } from 'react';
import { Bold, Italic, Underline, List, ListOrdered, Eraser } from 'lucide-react';

interface HighlightColorOption {
  id: string;
  label: string;
  markClass: string;
  swatchClass: string;
}

const HIGHLIGHT_COLORS: HighlightColorOption[] = [
  {
    id: 'amber',
    label: 'Amber Highlight',
    markClass: 'bg-amber-100 text-amber-950 px-1 rounded font-semibold',
    swatchClass: 'bg-amber-300 border-amber-400',
  },
  {
    id: 'sky',
    label: 'Sky Highlight',
    markClass: 'bg-sky-100 text-sky-950 px-1 rounded font-semibold',
    swatchClass: 'bg-sky-300 border-sky-400',
  },
  {
    id: 'emerald',
    label: 'Emerald Highlight',
    markClass: 'bg-emerald-100 text-emerald-950 px-1 rounded font-semibold',
    swatchClass: 'bg-emerald-300 border-emerald-400',
  },
  {
    id: 'rose',
    label: 'Rose Highlight',
    markClass: 'bg-rose-100 text-rose-950 px-1 rounded font-semibold',
    swatchClass: 'bg-rose-300 border-rose-400',
  },
  {
    id: 'yellow',
    label: 'Yellow Highlight',
    markClass: 'bg-yellow-200 text-slate-900 px-1 rounded font-semibold',
    swatchClass: 'bg-yellow-300 border-yellow-400',
  },
];

interface ExplanationRichTextEditorProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  compact?: boolean;
  heightClass?: string;
  disabled?: boolean;
}

const prepareInitialHtml = (raw: string): string => {
  const val = raw || '';
  if (!val) return '';
  const hasBlockTags = /<(?:p|div|ul|ol|li|br|h[1-6])\b/i.test(val);
  if (hasBlockTags) return val;
  return val.replace(/\r?\n/g, '<br />');
};

const unwrapMarkElement = (markEl: HTMLElement) => {
  const parent = markEl.parentNode;
  if (!parent) return;
  while (markEl.firstChild) {
    parent.insertBefore(markEl.firstChild, markEl);
  }
  parent.removeChild(markEl);
};

export const ExplanationRichTextEditor: React.FC<ExplanationRichTextEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write content...',
  compact = false,
  heightClass,
  disabled = false,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef<string>(value || '');
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [isUnderline, setIsUnderline] = useState(false);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value !== lastEmittedRef.current && el.innerHTML !== value) {
      el.innerHTML = prepareInitialHtml(value);
      lastEmittedRef.current = el.innerHTML;
    }
  }, [value]);

  useEffect(() => {
    const el = editorRef.current;
    if (el && !el.innerHTML && value) {
      el.innerHTML = prepareInitialHtml(value);
      lastEmittedRef.current = el.innerHTML;
    }
  }, []);

  const syncValueFromDom = () => {
    const el = editorRef.current;
    if (!el) return;
    const html = el.innerHTML;
    lastEmittedRef.current = html;
    onChange(html);
  };

  const updateActiveStates = () => {
    try {
      setIsBold(document.queryCommandState('bold'));
      setIsItalic(document.queryCommandState('italic'));
      setIsUnderline(document.queryCommandState('underline'));
    } catch {
      // ignore selection edge cases
    }
  };

  const execCommand = (command: string) => {
    if (disabled) return;
    editorRef.current?.focus();
    document.execCommand(command, false);
    updateActiveStates();
    syncValueFromDom();
  };

  const applyHighlight = (markClass: string) => {
    if (disabled || !editorRef.current) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;

    const range = selection.getRangeAt(0);
    if (!editorRef.current.contains(range.commonAncestorContainer)) return;

    // If selection sits entirely inside an existing <mark>, update its class directly
    const ancestorEl =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? (range.commonAncestorContainer as HTMLElement)
        : range.commonAncestorContainer.parentElement;
    const existingMark = ancestorEl?.closest('mark') as HTMLElement | null;

    if (
      existingMark &&
      editorRef.current.contains(existingMark) &&
      existingMark.textContent?.trim() === selection.toString().trim()
    ) {
      existingMark.className = markClass;
      syncValueFromDom();
      return;
    }

    try {
      const fragment = range.extractContents();
      // Remove nested marks inside the extracted fragment
      const tempWrap = document.createElement('div');
      tempWrap.appendChild(fragment);
      tempWrap.querySelectorAll('mark').forEach((m) => unwrapMarkElement(m as HTMLElement));

      const mark = document.createElement('mark');
      mark.className = markClass;
      while (tempWrap.firstChild) {
        mark.appendChild(tempWrap.firstChild);
      }

      range.insertNode(mark);
      selection.removeAllRanges();
      const nextRange = document.createRange();
      nextRange.selectNodeContents(mark);
      selection.addRange(nextRange);

      syncValueFromDom();
    } catch {
      // Fallback for cross-element selections
      const text = selection.toString();
      if (!text) return;
      document.execCommand(
        'insertHTML',
        false,
        `<mark class="${markClass}">${text}</mark>`
      );
      syncValueFromDom();
    }
  };

  const clearHighlight = () => {
    if (disabled || !editorRef.current) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const range = selection.getRangeAt(0);
    if (!editorRef.current.contains(range.commonAncestorContainer)) return;

    const ancestorEl =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? (range.commonAncestorContainer as HTMLElement)
        : range.commonAncestorContainer.parentElement;
    const closestMark = ancestorEl?.closest('mark') as HTMLElement | null;

    if (closestMark && editorRef.current.contains(closestMark)) {
      unwrapMarkElement(closestMark);
      syncValueFromDom();
      return;
    }

    const marks = Array.from(editorRef.current.querySelectorAll('mark'));
    let removedAny = false;
    for (const m of marks) {
      if (selection.containsNode(m, true)) {
        unwrapMarkElement(m as HTMLElement);
        removedAny = true;
      }
    }
    if (removedAny) {
      syncValueFromDom();
    }
  };

  const isEmpty = !value || value.replace(/<[^>]*>/g, '').trim() === '';
  const containerSizeClass = compact
    ? heightClass || 'min-h-10'
    : heightClass || 'h-36 resize-y';

  return (
    <div
      className={`flex flex-col ${containerSizeClass} overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors focus-within:ring-2 focus-within:ring-primary/10 focus-within:border-primary ${
        disabled ? 'opacity-50 pointer-events-none' : ''
      }`}
    >
      {/* Calm Enterprise Formatting & Highlight Toolbar */}
      <div className="flex flex-wrap items-center gap-1 px-2.5 py-1.5 bg-slate-50 border-b border-slate-100 shrink-0">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execCommand('bold')}
          disabled={disabled}
          className={`min-h-10 min-w-10 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
            isBold ? 'bg-primary text-white' : 'text-slate-600 hover:bg-white hover:text-primary'
          }`}
          title="Bold"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execCommand('italic')}
          disabled={disabled}
          className={`min-h-10 min-w-10 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
            isItalic ? 'bg-primary text-white' : 'text-slate-600 hover:bg-white hover:text-primary'
          }`}
          title="Italic"
        >
          <Italic className="w-4 h-4" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execCommand('underline')}
          disabled={disabled}
          className={`min-h-10 min-w-10 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
            isUnderline ? 'bg-primary text-white' : 'text-slate-600 hover:bg-white hover:text-primary'
          }`}
          title="Underline"
        >
          <Underline className="w-4 h-4" />
        </button>

        {!compact && (
          <>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommand('insertUnorderedList')}
              disabled={disabled}
              className="min-h-10 min-w-10 flex items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
              title="Bullet List"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCommand('insertOrderedList')}
              disabled={disabled}
              className="min-h-10 min-w-10 flex items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
              title="Numbered List"
            >
              <ListOrdered className="w-4 h-4" />
            </button>
          </>
        )}

        <span className="w-px h-4 bg-slate-200 mx-1" />

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-slate-500 mr-0.5">Highlight:</span>
          {HIGHLIGHT_COLORS.map((color) => (
            <button
              key={color.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyHighlight(color.markClass)}
              disabled={disabled}
              className={`w-6 h-6 rounded-full border transition-transform hover:scale-110 cursor-pointer ${color.swatchClass}`}
              title={`Apply ${color.label} to selected text`}
              aria-label={color.label}
            />
          ))}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={clearHighlight}
            disabled={disabled}
            className="min-h-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm font-medium text-slate-600 hover:bg-white hover:text-rose-600 transition-colors cursor-pointer"
            title="Clear highlight from selection"
          >
            <Eraser className="w-3.5 h-3.5 shrink-0" />
            <span>Clear</span>
          </button>
        </div>
      </div>

      {/* Editable Content Area */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {isEmpty && (
          <span className="pointer-events-none select-none absolute top-2.5 left-3.5 text-base text-slate-400">
            {placeholder}
          </span>
        )}
        <div
          ref={editorRef}
          contentEditable={!disabled}
          onInput={() => {
            syncValueFromDom();
            updateActiveStates();
          }}
          onKeyUp={updateActiveStates}
          onMouseUp={updateActiveStates}
          onKeyDown={(e) => {
            if (compact && e.key === 'Enter') {
              e.preventDefault();
            }
          }}
          className="flex-1 h-full px-3.5 py-2.5 text-base overflow-y-auto outline-none leading-relaxed text-slate-800"
        />
      </div>
    </div>
  );
};

export default ExplanationRichTextEditor;
