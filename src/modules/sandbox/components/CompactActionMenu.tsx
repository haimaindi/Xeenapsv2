import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useSmartDropdownPosition } from '@logic/hooks';
import { UI_TOKENS } from '@ui/styles/tokens';

export interface CompactActionMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  href?: string;
  tone?: 'default' | 'danger' | 'active';
}

interface CompactActionMenuProps {
  label?: string;
  items: CompactActionMenuItem[];
  className?: string;
}

export const CompactActionMenu: React.FC<CompactActionMenuProps> = ({
  label = 'Actions',
  items,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const menuPos = useSmartDropdownPosition({
    isOpen,
    containerRef,
    menuRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 11,
    estimatedHeightRem: 11.25,
  });

  const toggleMenu = () => {
    setIsOpen((prev) => !prev);
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (items.length === 0) return null;

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        onClick={toggleMenu}
        className={`min-h-11 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          isOpen
            ? 'bg-slate-100 border-primary text-primary'
            : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
        }`}
      >
        <span>{label}</span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-primary' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          ref={menuRef}
          role="menu"
          className={`absolute ${menuPos.horizontalClass} ${menuPos.verticalClass} z-30 w-48 bg-white border border-slate-200 rounded-xl shadow-lg py-1 overflow-x-hidden ${UI_TOKENS.dropdown.scrollFit}`}
        >
          {items.map((item) => {
            const toneClass =
              item.tone === 'danger'
                ? 'text-rose-600 hover:bg-rose-50'
                : item.tone === 'active'
                  ? 'text-amber-700 bg-amber-50/70 hover:bg-amber-50 font-semibold'
                  : 'text-slate-700 hover:bg-slate-50';

            if (item.href) {
              return (
                <a
                  key={item.id}
                  role="menuitem"
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setIsOpen(false)}
                  className={`w-full min-h-11 px-3.5 py-2.5 text-sm font-medium flex items-center gap-2 transition-colors ${toneClass}`}
                >
                  {item.icon && <span className="shrink-0">{item.icon}</span>}
                  <span className="truncate">{item.label}</span>
                </a>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsOpen(false);
                  item.onClick?.();
                }}
                className={`w-full min-h-11 text-left px-3.5 py-2.5 text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer ${toneClass}`}
              >
                {item.icon && <span className="shrink-0">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
