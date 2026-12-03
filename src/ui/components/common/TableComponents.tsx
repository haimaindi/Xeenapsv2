import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';

export const StandardTableContainer: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = ''
}) => {
  return (
    <div className={`w-full bg-white border border-gray-100 rounded-3xl shadow-sm overflow-hidden ${className}`}>
      {children}
    </div>
  );
};

export const StandardTableWrapper: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = ''
}) => {
  return (
    <div className={`overflow-x-auto w-full relative ${className}`}>
      <table className="w-full text-left border-collapse">
        {children}
      </table>
    </div>
  );
};

interface StandardThProps {
  children: React.ReactNode;
  onClick?: () => void;
  isActiveSort?: boolean;
  width?: string;
  className?: string;
  align?: 'left' | 'center' | 'right';
}

export const StandardTh: React.FC<StandardThProps> = ({
  children,
  onClick,
  isActiveSort: _isActiveSort = false,
  width,
  align = 'left',
  className = ''
}) => {
  const isCenter = align === 'center' || className.includes('text-center') || className.includes('justify-center');
  const isRight = align === 'right' || className.includes('text-right') || className.includes('justify-end');
  const justifyClass = isCenter ? 'justify-center' : isRight ? 'justify-end' : 'justify-start';
  const hasCustomPadding = className.includes('px-') || className.includes('p-');

  return (
    <th
      onClick={onClick}
      style={{ width }}
      className={`${hasCustomPadding ? '' : 'px-5 py-4'} bg-slate-50 text-xs font-bold text-primary select-none transition-colors border-b border-slate-200 ${
        onClick ? 'cursor-pointer hover:bg-slate-100/80' : ''
      } ${className}`}
    >
      <div className={`flex items-center gap-1.5 w-full ${justifyClass}`}>{children}</div>
    </th>
  );
};

interface StandardTrProps {
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
  isSelected?: boolean;
  'data-tour'?: string;
}

export const StandardTr: React.FC<StandardTrProps> = ({
  children,
  onClick,
  className = '',
  isSelected = false,
  'data-tour': dataTour,
}) => {
  return (
    <tr
      data-tour={dataTour}
      onClick={onClick}
      className={`group transition-all duration-150 border-b border-gray-50 hover:bg-[#f0f7fa] ${
        isSelected ? 'bg-[#004A74]/5' : ''
      } ${className}`}
    >
      {children}
    </tr>
  );
};

interface StandardTdProps {
  children: React.ReactNode;
  isActiveSort?: boolean;
  className?: string;
  onClick?: (e: React.MouseEvent) => void;
}

export const StandardTd: React.FC<StandardTdProps> = ({
  children,
  isActiveSort = false,
  className = '',
  onClick
}) => {
  const hasCustomPadding = className.includes('px-') || className.includes('p-');
  return (
    <td
      onClick={onClick}
      className={`${hasCustomPadding ? '' : 'px-5 py-4'} text-xs font-semibold text-gray-700 transition-colors ${
        isActiveSort ? 'bg-[#004A74]/[0.02]' : ''
      } ${className}`}
    >
      {children}
    </td>
  );
};

export const StandardTableFooter: React.FC<{
  children?: React.ReactNode;
  currentPage?: number;
  totalPages?: number;
  itemsPerPage?: number;
  itemCount?: number;
  hasMore?: boolean;
  onPageChange?: (page: any) => void;
  totalItems?: number;
  className?: string;
}> = ({
  children,
  totalItems,
  currentPage = 1,
  totalPages,
  itemsPerPage = 25,
  itemCount,
  hasMore,
  onPageChange,
  className = ''
}) => {
  const isLookahead = hasMore !== undefined || totalItems === undefined;

  let showingText = '';
  if (isLookahead) {
    const currentCount = itemCount ?? 0;
    const from = currentCount > 0 ? (currentPage - 1) * itemsPerPage + 1 : 0;
    const to = currentCount > 0 ? (currentPage - 1) * itemsPerPage + currentCount : 0;
    showingText = `Showing ${from} to ${to}`;
  } else {
    const from = (currentPage - 1) * itemsPerPage + 1;
    const to = Math.min(currentPage * itemsPerPage, totalItems ?? 0);
    showingText = totalItems && totalItems > 0 ? `Showing ${from} to ${to} of ${totalItems} items` : `Total Records: ${totalItems ?? 0}`;
  }

  const canGoNext = isLookahead ? !!hasMore : (totalPages ? currentPage < totalPages : false);

  return (
    <div className={`px-4 sm:px-6 py-3.5 sm:py-4 bg-gray-50/50 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500 font-bold ${className}`}>
      {children || (
        <>
          <span>{showingText}</span>
          {(currentPage > 1 || canGoNext) && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => onPageChange?.((prev: number) => Math.max(1, prev - 1))}
                className="min-h-10 lg:min-h-9 px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-bold text-primary hover:bg-white active:scale-95 disabled:opacity-30 disabled:hover:bg-transparent transition-all shadow-sm cursor-pointer"
              >
                Prev
              </button>
              <span className="min-h-10 lg:min-h-9 inline-flex items-center justify-center px-3 py-1.5 bg-primary text-white rounded-xl text-xs font-black shadow-sm">
                {currentPage}
              </span>
              {canGoNext && (
                <button
                  type="button"
                  onClick={() => onPageChange?.((prev: number) => prev + 1)}
                  className="min-h-10 lg:min-h-9 px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-bold text-primary hover:bg-white active:scale-95 transition-all shadow-sm cursor-pointer"
                >
                  Next
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};


export const StandardCheckbox: React.FC<{
  checked?: boolean;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  className?: string;
}> = ({ checked = false, onChange, className = '' }) => {
  return (
    <label className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="w-4 h-4 rounded text-[#004A74] border-gray-300 focus:ring-[#004A74] accent-[#004A74] cursor-pointer transition-all"
      />
    </label>
  );
};

export const StandardGridContainer: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = ''
}) => {
  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4 lg:gap-6 ${className}`}>
      {children}
    </div>
  );
};

export const StandardItemCard: React.FC<{
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
  isSelected?: boolean;
  'data-tour'?: string;
}> = ({ children, onClick, className = '', isSelected = false, 'data-tour': dataTour }) => {
  return (
    <div
      data-tour={dataTour}
      onClick={onClick}
      className={`relative bg-white border rounded-2xl sm:rounded-3xl p-4 sm:p-5 lg:p-6 shadow-sm hover:shadow-xl hover:border-primary/30 active:border-primary/40 transition-all duration-300 cursor-pointer flex flex-col justify-between ${
        isSelected ? 'border-primary ring-2 ring-primary/20' : 'border-gray-100'
      } ${className}`}
    >
      {children}
    </div>
  );
};

export const ElegantTooltip: React.FC<{
  text: string;
  children: React.ReactNode;
  className?: string;
}> = ({ text, children, className = '' }) => {
  const [isVisible, setIsVisible] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placeBelow: boolean } | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);

  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const placeBelow = rect.top < 70;
    const centerX = rect.left + rect.width / 2;
    const safeLeft = Math.max(140, Math.min(window.innerWidth - 140, centerX));

    setCoords({
      top: placeBelow ? rect.bottom + 6 : rect.top - 6,
      left: safeLeft,
      placeBelow
    });
  };

  const handleMouseEnter = () => {
    if (!text || !text.trim()) return;
    updatePosition();
    setIsVisible(true);
  };

  const handleMouseLeave = () => {
    setIsVisible(false);
  };

  const handleClick = () => {
    setIsVisible(false);
  };

  useEffect(() => {
    if (!isVisible) return;

    const handleScrollOrResize = () => {
      setIsVisible(false);
    };

    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isVisible]);

  return (
    <div
      ref={triggerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      className={`relative inline-block max-w-full ${className}`}
    >
      {children}
      {isVisible && text && coords && typeof document !== 'undefined' && createPortal(
        <div
          style={{
            position: 'fixed',
            top: coords.top,
            left: coords.left,
            transform: coords.placeBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
            pointerEvents: 'none',
            zIndex: 9999
          }}
          className="animate-in fade-in duration-150"
        >
          <div className="bg-primary text-white text-xs font-normal py-1.5 px-3 rounded-lg shadow-xl whitespace-normal break-words max-w-xs sm:max-w-sm text-center leading-relaxed border border-white/10">
            {text}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
