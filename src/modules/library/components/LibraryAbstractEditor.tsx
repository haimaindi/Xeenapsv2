import React, { useEffect, useRef, useState } from 'react';
import { Bold, Italic } from 'lucide-react';

interface LibraryAbstractEditorProps {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
}

/**
 * Shared Rich Text Abstract Editor for Library Add & Edit forms
 */
const LibraryAbstractEditor: React.FC<LibraryAbstractEditorProps> = ({
  value,
  onChange,
  disabled = false,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);

  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value;
    }
  }, [value]);

  const updateActiveStates = () => {
    setIsBold(document.queryCommandState('bold'));
    setIsItalic(document.queryCommandState('italic'));
  };

  const execCommand = (command: string) => {
    document.execCommand(command, false);
    updateActiveStates();
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  };

  const isEmpty = !value || value.replace(/<[^>]*>/g, '').trim() === '';

  return (
    <div
      className={`flex flex-col h-48 resize-y overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors focus-within:ring-2 focus-within:ring-primary/10 focus-within:border-primary ${
        disabled ? 'opacity-50 pointer-events-none' : ''
      }`}
    >
      <div className="flex items-center gap-1 px-2.5 py-1.5 bg-slate-50 border-b border-slate-100 shrink-0">
        <button
          type="button"
          onClick={() => execCommand('bold')}
          disabled={disabled}
          className={`min-h-10 min-w-10 flex items-center justify-center rounded-lg transition-all cursor-pointer ${
            isBold
              ? 'bg-primary text-white shadow-inner'
              : 'hover:bg-white text-primary'
          }`}
          title="Bold"
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => execCommand('italic')}
          disabled={disabled}
          className={`min-h-10 min-w-10 flex items-center justify-center rounded-lg transition-all cursor-pointer ${
            isItalic
              ? 'bg-primary text-white shadow-inner'
              : 'hover:bg-white text-primary'
          }`}
          title="Italic"
        >
          <Italic className="w-4 h-4" />
        </button>
      </div>

      <div className="relative flex-1 min-h-0 flex flex-col">
        {isEmpty && (
          <span className="pointer-events-none select-none absolute top-3 left-3.5 text-base text-slate-400">
            Abstract content will appear here...
          </span>
        )}
        <div
          ref={editorRef}
          contentEditable={!disabled}
          onInput={(e) => {
            onChange(e.currentTarget.innerHTML);
            updateActiveStates();
          }}
          onKeyUp={updateActiveStates}
          onMouseUp={updateActiveStates}
          className="flex-1 h-full px-3.5 py-3 text-base overflow-y-auto outline-none leading-relaxed text-slate-700"
        />
      </div>
    </div>
  );
};

export default LibraryAbstractEditor;
