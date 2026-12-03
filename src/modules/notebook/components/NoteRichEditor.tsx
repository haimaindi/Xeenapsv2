import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  CheckSquare,
  ChevronRight,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Paperclip,
  Quote,
  Strikethrough,
  Underline,
  Video,
} from 'lucide-react';
import { isSafeNoteUrl, normalizeNoteUrlInput, sanitizeNoteHtml } from '../utils/noteMediaUtils';

export type QuickAttachmentRequestType = 'IMAGE' | 'VIDEO' | 'LINK';

interface NoteRichEditorProps {
  noteKey: string;
  value: string;
  onChange: (nextHtml: string) => void;
  onRequestAttachmentTab?: (tab: QuickAttachmentRequestType) => void;
  fullPage?: boolean;
}

interface SlashCommandItem {
  id: string;
  label: string;
  hint: string;
  keywords: string;
  group: 'Blocks' | 'Attachments';
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  { id: 'p', label: 'Text', hint: 'Plain body paragraph', keywords: 'text paragraph normal', group: 'Blocks' },
  { id: 'h1', label: 'Heading 1', hint: 'Large section title', keywords: 'h1 heading 1 title', group: 'Blocks' },
  { id: 'h2', label: 'Heading 2', hint: 'Medium subsection heading', keywords: 'h2 heading 2 subtitle', group: 'Blocks' },
  { id: 'h3', label: 'Heading 3', hint: 'Small subheading', keywords: 'h3 heading 3', group: 'Blocks' },
  { id: 'todo', label: 'To-Do List', hint: 'Interactive task checkbox', keywords: 'todo task check checkbox', group: 'Blocks' },
  { id: 'toggle', label: 'Toggle List', hint: 'Collapsible nested section', keywords: 'toggle collapse details dropdown', group: 'Blocks' },
  { id: 'ul', label: 'Bullet List', hint: 'Unordered bullet points', keywords: 'bullet list ul points', group: 'Blocks' },
  { id: 'ol', label: 'Numbered List', hint: 'Ordered numbered items', keywords: 'number ordered list ol', group: 'Blocks' },
  { id: 'quote', label: 'Quote', hint: 'Highlighted citation or callout', keywords: 'quote blockquote callout', group: 'Blocks' },
  { id: 'code', label: 'Code Block', hint: 'Monospace snippet container', keywords: 'code pre snippet', group: 'Blocks' },
  { id: 'hr', label: 'Divider', hint: 'Horizontal line separator', keywords: 'divider line separator hr', group: 'Blocks' },
  { id: 'attach-image', label: 'Attach Image Link', hint: 'Embed image URL below note', keywords: 'image photo picture url', group: 'Attachments' },
  { id: 'attach-video', label: 'Attach Video Link', hint: 'Embed YouTube, Vimeo, or video URL', keywords: 'video youtube vimeo media', group: 'Attachments' },
  { id: 'attach-link', label: 'Attach Any Link', hint: 'Attach external reference URL', keywords: 'link url attachment reference', group: 'Attachments' },
];

const BLOCK_CLASS_H1 = 'text-lg md:text-xl font-bold text-primary mt-3.5 mb-1 leading-snug';
const BLOCK_CLASS_H2 = 'text-base md:text-lg font-bold text-primary mt-3 mb-1 leading-snug';
const BLOCK_CLASS_H3 = 'text-sm md:text-base font-bold text-slate-800 mt-2 mb-0.5 leading-snug';
const BLOCK_CLASS_P = 'my-1 leading-relaxed text-slate-700';
const BLOCK_CLASS_UL = 'list-disc pl-6 my-1.5 space-y-1 text-slate-700';
const BLOCK_CLASS_OL = 'list-decimal pl-6 my-1.5 space-y-1 text-slate-700';
const BLOCK_CLASS_QUOTE = 'border border-slate-200 bg-slate-50/70 px-3.5 py-2 my-2 italic text-slate-600 rounded-xl';
const BLOCK_CLASS_PRE = 'bg-slate-900 text-slate-100 rounded-xl p-3 my-2 font-mono text-xs overflow-x-auto leading-relaxed';
const BLOCK_CLASS_A = 'text-primary underline underline-offset-2 hover:text-primary-dark';
const BLOCK_CLASS_HR = 'my-4 border-t border-slate-200';

const createTodoElement = (initialText = '', checked = false): HTMLDivElement => {
  const row = document.createElement('div');
  row.setAttribute('data-todo', 'true');
  row.setAttribute('data-checked', checked ? 'true' : 'false');
  row.className = 'flex items-start gap-2.5 my-1.5';

  const check = document.createElement('input');
  check.type = 'checkbox';
  check.setAttribute('data-todo-check', 'true');
  check.checked = checked;
  if (checked) check.setAttribute('checked', 'checked');
  check.className = 'mt-1 w-4 h-4 rounded border-slate-300 text-primary accent-primary shrink-0 cursor-pointer';

  const text = document.createElement('div');
  text.setAttribute('data-todo-text', 'true');
  text.className = checked
    ? 'flex-1 min-w-0 outline-none leading-relaxed line-through text-slate-400'
    : 'flex-1 min-w-0 outline-none leading-relaxed text-slate-700';

  if (initialText) {
    text.textContent = initialText;
  } else {
    text.appendChild(document.createElement('br'));
  }

  row.appendChild(check);
  row.appendChild(text);
  return row;
};

const createToggleElement = (titleText = 'Toggle section', bodyText = ''): HTMLDetailsElement => {
  const details = document.createElement('details');
  details.open = true;
  details.setAttribute('open', '');
  details.setAttribute('data-toggle', 'true');
  details.className = 'my-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5';

  const summary = document.createElement('summary');
  summary.className = 'flex items-center gap-1.5 font-semibold text-sm text-primary cursor-pointer outline-none list-none';

  const arrow = document.createElement('span');
  arrow.setAttribute('data-toggle-btn', 'true');
  arrow.setAttribute('contenteditable', 'false');
  arrow.className = 'inline-flex items-center justify-center w-5 h-5 rounded hover:bg-slate-200/80 text-primary text-xs select-none shrink-0 cursor-pointer';
  arrow.textContent = '▾';

  const titleSpan = document.createElement('span');
  titleSpan.className = 'flex-1 min-w-0 outline-none';
  titleSpan.textContent = titleText;

  summary.appendChild(arrow);
  summary.appendChild(titleSpan);

  const body = document.createElement('div');
  body.setAttribute('data-toggle-body', 'true');
  body.className = 'pt-2 pl-6 text-sm text-slate-700 outline-none space-y-1';

  const p = document.createElement('p');
  p.className = BLOCK_CLASS_P;
  if (bodyText) {
    p.textContent = bodyText;
  } else {
    p.appendChild(document.createElement('br'));
  }
  body.appendChild(p);

  details.appendChild(summary);
  details.appendChild(body);
  return details;
};

const normalizeBlockStyling = (root: HTMLElement) => {
  root.querySelectorAll('h1').forEach((el) => {
    el.className = BLOCK_CLASS_H1;
  });
  root.querySelectorAll('h2').forEach((el) => {
    el.className = BLOCK_CLASS_H2;
  });
  root.querySelectorAll('h3').forEach((el) => {
    el.className = BLOCK_CLASS_H3;
  });
  root.querySelectorAll('ul').forEach((el) => {
    el.className = BLOCK_CLASS_UL;
  });
  root.querySelectorAll('ol').forEach((el) => {
    el.className = BLOCK_CLASS_OL;
  });
  root.querySelectorAll('blockquote').forEach((el) => {
    el.className = BLOCK_CLASS_QUOTE;
  });
  root.querySelectorAll('pre').forEach((el) => {
    el.className = BLOCK_CLASS_PRE;
  });
  root.querySelectorAll('hr').forEach((el) => {
    el.className = BLOCK_CLASS_HR;
  });
  root.querySelectorAll('a').forEach((el) => {
    el.className = BLOCK_CLASS_A;
    el.setAttribute('target', '_blank');
    el.setAttribute('rel', 'noopener noreferrer');
  });
  root.querySelectorAll('div[data-todo="true"]').forEach((row) => {
    row.className = 'flex items-start gap-2.5 my-1.5';
    const check = row.querySelector('input[data-todo-check="true"]') as HTMLInputElement | null;
    const text = row.querySelector('[data-todo-text="true"]') as HTMLElement | null;
    const isChecked =
      row.getAttribute('data-checked') === 'true' ||
      Boolean(check?.checked || check?.hasAttribute('checked'));
    if (check) {
      check.checked = isChecked;
      if (isChecked) check.setAttribute('checked', 'checked');
      else check.removeAttribute('checked');
      check.className = 'mt-1 w-4 h-4 rounded border-slate-300 text-primary accent-primary shrink-0 cursor-pointer';
    }
    if (text) {
      text.className = isChecked
        ? 'flex-1 min-w-0 outline-none leading-relaxed line-through text-slate-400'
        : 'flex-1 min-w-0 outline-none leading-relaxed text-slate-700';
    }
  });
  root.querySelectorAll('details[data-toggle="true"]').forEach((det) => {
    const detailsEl = det as HTMLDetailsElement;
    detailsEl.className = 'my-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5';
    const arrow = detailsEl.querySelector('[data-toggle-btn="true"]');
    if (arrow) {
      arrow.textContent = detailsEl.open ? '▾' : '▸';
    }
  });
};

const placeCaretAtEnd = (el: HTMLElement) => {
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  selection.removeAllRanges();
  selection.addRange(range);
};

export const NoteRichEditor: React.FC<NoteRichEditorProps> = ({
  noteKey,
  value,
  onChange,
  onRequestAttachmentTab,
  fullPage = false,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef<string>('');
  const savedRangeRef = useRef<Range | null>(null);

  const [slashOpen, setSlashOpen] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashAbove, setSlashAbove] = useState(false);

  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkError, setLinkError] = useState('');

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const sanitized = sanitizeNoteHtml(value || '');
    if (sanitized !== lastEmittedRef.current) {
      el.innerHTML = sanitized;
      normalizeBlockStyling(el);
      lastEmittedRef.current = sanitized;
    }
  }, [noteKey, value]);

  const emitChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    normalizeBlockStyling(el);
    const cleaned = sanitizeNoteHtml(el.innerHTML);
    lastEmittedRef.current = cleaned;
    onChange(cleaned);
  }, [onChange]);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (sel && savedRangeRef.current) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  };

  const getActiveBlockElement = (): HTMLElement | null => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return null;
    let node: Node | null = sel.anchorNode;
    while (node && node !== el) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const htmlEl = node as HTMLElement;
        if (htmlEl.parentElement === el) return htmlEl;
        if (htmlEl.getAttribute('data-todo') === 'true') return htmlEl;
      }
      node = node.parentNode;
    }
    return null;
  };

  const insertBlockElement = useCallback(
    (newEl: HTMLElement, focusTarget?: HTMLElement) => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      const activeBlock = getActiveBlockElement();
      if (activeBlock && activeBlock.parentElement === el) {
        if ((activeBlock.textContent || '').trim() === '') {
          activeBlock.replaceWith(newEl);
        } else {
          activeBlock.after(newEl);
        }
      } else {
        el.appendChild(newEl);
      }

      if (newEl.tagName === 'HR' || newEl.tagName === 'DETAILS') {
        const trailingP = document.createElement('p');
        trailingP.className = BLOCK_CLASS_P;
        trailingP.appendChild(document.createElement('br'));
        newEl.after(trailingP);
        if (newEl.tagName === 'HR') {
          placeCaretAtEnd(trailingP);
        } else if (focusTarget) {
          placeCaretAtEnd(focusTarget);
        }
      } else {
        placeCaretAtEnd(focusTarget || newEl);
      }
      emitChange();
    },
    [emitChange]
  );

  const execSimpleCommand = (cmd: string, cmdValue?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(cmd, false, cmdValue);
    normalizeBlockStyling(el);
    emitChange();
  };

  const applyFormatBlock = (tag: 'p' | 'h1' | 'h2' | 'h3' | 'blockquote' | 'pre') => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand('formatBlock', false, `<${tag}>`);
    normalizeBlockStyling(el);
    emitChange();
  };

  const insertTodoBlock = () => {
    const row = createTodoElement('', false);
    const textSlot = row.querySelector('[data-todo-text="true"]') as HTMLElement;
    insertBlockElement(row, textSlot);
  };

  const insertToggleBlock = () => {
    const toggle = createToggleElement('Toggle title', '');
    const titleSlot = toggle.querySelector('summary > span:last-child') as HTMLElement;
    insertBlockElement(toggle, titleSlot);
  };

  const insertDividerBlock = () => {
    const hr = document.createElement('hr');
    hr.className = BLOCK_CLASS_HR;
    insertBlockElement(hr);
  };

  const insertInlineCode = () => {
    const sel = window.getSelection();
    const el = editorRef.current;
    if (!el || !sel || sel.rangeCount === 0) return;
    el.focus();
    const range = sel.getRangeAt(0);
    const text = range.toString() || 'code';
    const codeEl = document.createElement('code');
    codeEl.className = 'px-1.5 py-0.5 rounded bg-slate-100 text-primary font-mono text-xs border border-slate-200';
    codeEl.textContent = text;
    range.deleteContents();
    range.insertNode(codeEl);
    const space = document.createTextNode(' ');
    codeEl.after(space);
    range.setStartAfter(space);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    emitChange();
  };

  const filteredSlashCommands = useMemo(() => {
    const q = slashQuery.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q)
    );
  }, [slashQuery]);

  const removeTrailingSlashToken = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const node = sel.anchorNode;
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    const text = node.textContent || '';
    const offset = sel.anchorOffset;
    const before = text.slice(0, offset);
    const slashIdx = before.lastIndexOf('/');
    if (slashIdx === -1) return;
    const after = text.slice(offset);
    node.textContent = `${before.slice(0, slashIdx)}${after}`;
    const range = document.createRange();
    range.setStart(node, slashIdx);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const runSlashCommand = (cmd: SlashCommandItem) => {
    removeTrailingSlashToken();
    setSlashOpen(false);
    setSlashQuery('');
    setSlashIndex(0);

    switch (cmd.id) {
      case 'p':
        applyFormatBlock('p');
        break;
      case 'h1':
        applyFormatBlock('h1');
        break;
      case 'h2':
        applyFormatBlock('h2');
        break;
      case 'h3':
        applyFormatBlock('h3');
        break;
      case 'todo':
        insertTodoBlock();
        break;
      case 'toggle':
        insertToggleBlock();
        break;
      case 'ul':
        execSimpleCommand('insertUnorderedList');
        break;
      case 'ol':
        execSimpleCommand('insertOrderedList');
        break;
      case 'quote':
        applyFormatBlock('blockquote');
        break;
      case 'code':
        applyFormatBlock('pre');
        break;
      case 'hr':
        insertDividerBlock();
        break;
      case 'attach-image':
        onRequestAttachmentTab?.('IMAGE');
        break;
      case 'attach-video':
        onRequestAttachmentTab?.('VIDEO');
        break;
      case 'attach-link':
        onRequestAttachmentTab?.('LINK');
        break;
    }
  };

  const detectSlashTrigger = () => {
    const sel = window.getSelection();
    const wrapper = wrapperRef.current;
    if (!sel || sel.rangeCount === 0 || !wrapper) {
      setSlashOpen(false);
      return;
    }
    const node = sel.anchorNode;
    if (!node || node.nodeType !== Node.TEXT_NODE) {
      setSlashOpen(false);
      return;
    }
    const before = (node.textContent || '').slice(0, sel.anchorOffset);
    const match = before.match(/(?:^|\s)\/([a-zA-Z0-9-]*)$/);
    if (!match) {
      if (slashOpen) setSlashOpen(false);
      return;
    }
    const range = sel.getRangeAt(0).cloneRange();
    range.collapse(true);
    const rect = range.getBoundingClientRect();
    const wrapRect = wrapper.getBoundingClientRect();
    const relTop = Math.max(24, rect.bottom - wrapRect.top + 6);

    setSlashAbove(relTop > 200);
    setSlashQuery(match[1] || '');
    setSlashIndex(0);
    setSlashOpen(true);
  };

  const tryMarkdownShortcut = (triggerKey: ' ' | 'Enter'): boolean => {
    const sel = window.getSelection();
    const el = editorRef.current;
    if (!el || !sel || sel.rangeCount === 0) return false;

    const anchorNode = sel.anchorNode;
    if (!anchorNode || anchorNode.nodeType !== Node.TEXT_NODE) return false;
    const rawText = anchorNode.textContent || '';
    const trimmed = rawText.slice(0, sel.anchorOffset);
    const activeBlock = getActiveBlockElement();
    if (activeBlock && activeBlock.getAttribute('data-todo') === 'true') return false;

    const clearTokenAndFocus = () => {
      anchorNode.textContent = rawText.slice(sel.anchorOffset);
    };

    if (triggerKey === ' ') {
      if (trimmed === '#') {
        clearTokenAndFocus();
        applyFormatBlock('h1');
        return true;
      }
      if (trimmed === '##') {
        clearTokenAndFocus();
        applyFormatBlock('h2');
        return true;
      }
      if (trimmed === '###') {
        clearTokenAndFocus();
        applyFormatBlock('h3');
        return true;
      }
      if (trimmed === '-' || trimmed === '*') {
        clearTokenAndFocus();
        execSimpleCommand('insertUnorderedList');
        return true;
      }
      if (trimmed === '1.') {
        clearTokenAndFocus();
        execSimpleCommand('insertOrderedList');
        return true;
      }
      if (trimmed === '[]' || trimmed === '[ ]') {
        clearTokenAndFocus();
        insertTodoBlock();
        return true;
      }
      if (trimmed === '>') {
        clearTokenAndFocus();
        applyFormatBlock('blockquote');
        return true;
      }
    }

    if (triggerKey === 'Enter' && trimmed === '---') {
      clearTokenAndFocus();
      insertDividerBlock();
      return true;
    }

    return false;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (slashOpen && filteredSlashCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashIndex((prev) => (prev + 1) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashIndex((prev) => (prev - 1 + filteredSlashCommands.length) % filteredSlashCommands.length);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        runSlashCommand(filteredSlashCommands[slashIndex]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashOpen(false);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      if (tryMarkdownShortcut('Enter')) {
        e.preventDefault();
        return;
      }
      const activeBlock = getActiveBlockElement();
      if (activeBlock && activeBlock.getAttribute('data-todo') === 'true') {
        e.preventDefault();
        const textSlot = activeBlock.querySelector('[data-todo-text="true"]') as HTMLElement | null;
        const currentText = (textSlot?.textContent || '').trim();
        if (!currentText) {
          const p = document.createElement('p');
          p.className = BLOCK_CLASS_P;
          p.appendChild(document.createElement('br'));
          activeBlock.replaceWith(p);
          placeCaretAtEnd(p);
        } else {
          const nextTodo = createTodoElement('', false);
          activeBlock.after(nextTodo);
          const nextText = nextTodo.querySelector('[data-todo-text="true"]') as HTMLElement;
          placeCaretAtEnd(nextText);
        }
        emitChange();
        return;
      }
    }

    if (e.key === ' ') {
      if (tryMarkdownShortcut(' ')) {
        e.preventDefault();
        return;
      }
    }
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;

    if (target.getAttribute('data-todo-check') === 'true') {
      const check = target as HTMLInputElement;
      const row = check.closest('[data-todo="true"]') as HTMLElement | null;
      const isChecked = check.checked;
      if (isChecked) check.setAttribute('checked', 'checked');
      else check.removeAttribute('checked');

      if (row) {
        row.setAttribute('data-checked', isChecked ? 'true' : 'false');
        const textEl = row.querySelector('[data-todo-text="true"]') as HTMLElement | null;
        if (textEl) {
          textEl.className = isChecked
            ? 'flex-1 min-w-0 outline-none leading-relaxed line-through text-slate-400'
            : 'flex-1 min-w-0 outline-none leading-relaxed text-slate-700';
        }
      }
      emitChange();
      return;
    }

    if (target.getAttribute('data-toggle-btn') === 'true') {
      e.preventDefault();
      e.stopPropagation();
      const detailsEl = target.closest('details[data-toggle="true"]') as HTMLDetailsElement | null;
      if (detailsEl) {
        const nextOpen = !detailsEl.open;
        detailsEl.open = nextOpen;
        if (nextOpen) detailsEl.setAttribute('open', '');
        else detailsEl.removeAttribute('open');
        target.textContent = nextOpen ? '▾' : '▸';
        emitChange();
      }
      return;
    }

    if (slashOpen) {
      setSlashOpen(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    const plain = e.clipboardData.getData('text/plain');
    if (html) {
      const clean = sanitizeNoteHtml(html);
      document.execCommand('insertHTML', false, clean);
    } else if (plain) {
      document.execCommand('insertText', false, plain);
    }
    emitChange();
  };

  const handleApplyLink = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeNoteUrlInput(linkUrlInput);
    if (!isSafeNoteUrl(normalized)) {
      setLinkError('Enter a valid URL starting with https:// or http://');
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    restoreSelection();
    const sel = window.getSelection();
    if (sel && sel.toString().trim()) {
      document.execCommand('createLink', false, normalized);
    } else {
      const linkEl = document.createElement('a');
      linkEl.href = normalized;
      linkEl.textContent = normalized;
      linkEl.target = '_blank';
      linkEl.rel = 'noopener noreferrer';
      linkEl.className = BLOCK_CLASS_A;
      const range = sel?.rangeCount ? sel.getRangeAt(0) : null;
      if (range) {
        range.insertNode(linkEl);
        range.setStartAfter(linkEl);
        range.collapse(true);
        sel?.removeAllRanges();
        sel?.addRange(range);
      } else {
        el.appendChild(linkEl);
      }
    }
    setLinkUrlInput('');
    setLinkError('');
    setLinkPopoverOpen(false);
    emitChange();
  };

  return (
    <div
      ref={wrapperRef}
      className={
        fullPage
          ? 'relative bg-white overflow-visible'
          : 'relative rounded-2xl border border-slate-200 bg-white overflow-visible'
      }
    >
      <div
        className={
          fullPage
            ? 'flex flex-wrap items-center gap-1 px-2 py-1.5 border-y border-slate-200 bg-slate-50/80 rounded-xl'
            : 'flex flex-wrap items-center gap-1 px-2.5 py-2 border-b border-slate-100 bg-slate-50/80 rounded-t-2xl'
        }
      >
        <button
          type="button"
          onClick={() => applyFormatBlock('p')}
          className="px-2 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Normal Paragraph"
        >
          Text
        </button>
        <button
          type="button"
          onClick={() => applyFormatBlock('h1')}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Heading 1 (#)"
        >
          <Heading1 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => applyFormatBlock('h2')}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Heading 2 (##)"
        >
          <Heading2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => applyFormatBlock('h3')}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Heading 3 (###)"
        >
          <Heading3 className="w-4 h-4" />
        </button>

        <span className="h-4 border-l border-slate-200 mx-1" />

        <button
          type="button"
          onClick={() => execSimpleCommand('bold')}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Bold (Ctrl+B)"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => execSimpleCommand('italic')}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Italic (Ctrl+I)"
        >
          <Italic className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => execSimpleCommand('underline')}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Underline (Ctrl+U)"
        >
          <Underline className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => execSimpleCommand('strikeThrough')}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Strikethrough"
        >
          <Strikethrough className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={insertInlineCode}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Inline Code"
        >
          <Code className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            saveSelection();
            setLinkError('');
            setLinkPopoverOpen((prev) => !prev);
          }}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Insert Link"
        >
          <Link2 className="w-4 h-4" />
        </button>

        <span className="h-4 border-l border-slate-200 mx-1" />

        <button
          type="button"
          onClick={insertTodoBlock}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="To-Do List ([] )"
        >
          <CheckSquare className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">To-Do</span>
        </button>
        <button
          type="button"
          onClick={insertToggleBlock}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Toggle List"
        >
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Toggle</span>
        </button>
        <button
          type="button"
          onClick={() => execSimpleCommand('insertUnorderedList')}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Bullet List (- )"
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => execSimpleCommand('insertOrderedList')}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Numbered List (1. )"
        >
          <ListOrdered className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => applyFormatBlock('blockquote')}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Quote (> )"
        >
          <Quote className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={insertDividerBlock}
          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
          title="Line Divider (---)"
        >
          <Minus className="w-4 h-4" />
        </button>

        {onRequestAttachmentTab && (
          <>
            <span className="h-4 border-l border-slate-200 mx-1" />
            <button
              type="button"
              onClick={() => onRequestAttachmentTab('IMAGE')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
              title="Attach Image Link"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Image</span>
            </button>
            <button
              type="button"
              onClick={() => onRequestAttachmentTab('VIDEO')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
              title="Attach Video Link"
            >
              <Video className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Video</span>
            </button>
            <button
              type="button"
              onClick={() => onRequestAttachmentTab('LINK')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white hover:text-primary transition-colors cursor-pointer"
              title="Attach Any Link or File"
            >
              <Paperclip className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Attach</span>
            </button>
          </>
        )}
      </div>

      {linkPopoverOpen && (
        <form
          onSubmit={handleApplyLink}
          className="px-3 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2"
        >
          <input
            type="url"
            value={linkUrlInput}
            onChange={(e) => {
              setLinkUrlInput(e.target.value);
              setLinkError('');
            }}
            placeholder="https://example.com/resource"
            className="flex-1 min-w-0 min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 focus:outline-none focus:border-primary"
            autoFocus
          />
          <button
            type="submit"
            className="min-h-11 px-4 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary-dark transition-colors cursor-pointer"
          >
            Apply Link
          </button>
          <button
            type="button"
            onClick={() => {
              setLinkPopoverOpen(false);
              setLinkError('');
            }}
            className="min-h-11 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          {linkError && (
            <p className="w-full text-xs font-medium text-rose-600">{linkError}</p>
          )}
        </form>
      )}

      <div className="relative">
        {!value && (
          <div
            className={`pointer-events-none absolute ${
              fullPage ? 'top-4 left-1 right-1' : 'top-4 left-4 right-4'
            } text-sm text-slate-400 select-none`}
          >
            Write your notes here, or type <span className="font-mono font-semibold text-slate-500">/</span> for headings, to-do lists, toggles, dividers, or media links...
          </div>
        )}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={() => {
            detectSlashTrigger();
            emitChange();
          }}
          onKeyDown={handleKeyDown}
          onClick={handleEditorClick}
          onPaste={handlePaste}
          onBlur={() => emitChange()}
          className={
            fullPage
              ? 'h-auto pb-44 pt-4 px-1 text-base text-slate-700 leading-relaxed focus:outline-none cursor-text'
              : 'min-h-full h-72 md:h-80 overflow-y-auto px-4 py-3.5 text-base text-slate-700 leading-relaxed focus:outline-none'
          }
        />

        {slashOpen && filteredSlashCommands.length > 0 && (
          <div
            className={`absolute z-30 left-4 ${
              slashAbove ? 'bottom-4' : 'top-12'
            } w-72 max-h-64 overflow-y-auto bg-white rounded-xl border border-slate-200 shadow-xl p-1.5 space-y-0.5`}
          >
            <div className="px-2.5 py-1 text-xs font-semibold text-slate-400">
              Insert Block
            </div>
            {filteredSlashCommands.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                onMouseDown={(ev) => {
                  ev.preventDefault();
                  runSlashCommand(cmd);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  idx === slashIndex
                    ? 'bg-sky-50 text-primary'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{cmd.label}</div>
                  <div className="text-xs text-slate-400 truncate">{cmd.hint}</div>
                </div>
                <span className="text-xs font-medium text-slate-400 shrink-0">
                  {cmd.group === 'Attachments' ? 'Media' : 'Block'}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default NoteRichEditor;
