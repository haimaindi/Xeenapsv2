import { RefObject, useCallback, useEffect, useLayoutEffect, useState } from 'react';

export type DropdownAlignX = 'left' | 'right';
export type DropdownAlignY = 'bottom' | 'top';

export interface UseSmartDropdownPositionOptions {
  isOpen: boolean;
  containerRef: RefObject<HTMLElement | null>;
  menuRef?: RefObject<HTMLElement | null>;
  preferredAlignX?: DropdownAlignX;
  preferredAlignY?: DropdownAlignY;
  estimatedWidthRem?: number;
  estimatedHeightRem?: number;
}

export interface SmartDropdownPosition {
  alignX: DropdownAlignX;
  alignY: DropdownAlignY;
  horizontalClass: 'left-0' | 'right-0';
  verticalClass: 'top-full mt-1.5' | 'bottom-full mb-1.5';
  recalculate: () => void;
}

const DEFAULT_ROOT_FONT_SIZE = 16;
const SAFE_MARGIN_REM = 0.5;

export const useSmartDropdownPosition = ({
  isOpen,
  containerRef,
  menuRef,
  preferredAlignX = 'left',
  preferredAlignY = 'bottom',
  estimatedWidthRem = 13,
  estimatedHeightRem = 14,
}: UseSmartDropdownPositionOptions): SmartDropdownPosition => {
  const [alignX, setAlignX] = useState<DropdownAlignX>(preferredAlignX);
  const [alignY, setAlignY] = useState<DropdownAlignY>(preferredAlignY);

  const recalculate = useCallback(() => {
    if (typeof window === 'undefined' || !containerRef.current) return;

    const triggerRect = containerRef.current.getBoundingClientRect();
    const rootFontSize =
      parseFloat(window.getComputedStyle(document.documentElement).fontSize) ||
      DEFAULT_ROOT_FONT_SIZE;

    const safeMargin = SAFE_MARGIN_REM * rootFontSize;
    const menuWidth =
      menuRef?.current?.offsetWidth || estimatedWidthRem * rootFontSize;
    const menuHeight =
      menuRef?.current?.offsetHeight || estimatedHeightRem * rootFontSize;

    // Vertical placement: prefer preferredAlignY unless viewport space is tighter than opposite side
    const spaceBelow = window.innerHeight - triggerRect.bottom - safeMargin;
    const spaceAbove = triggerRect.top - safeMargin;

    let nextAlignY: DropdownAlignY = preferredAlignY;
    if (preferredAlignY === 'bottom') {
      if (spaceBelow < menuHeight && spaceAbove > spaceBelow) {
        nextAlignY = 'top';
      }
    } else if (spaceAbove < menuHeight && spaceBelow > spaceAbove) {
      nextAlignY = 'bottom';
    }

    // Horizontal placement: check whether left-0 or right-0 fits cleanly inside viewport
    const spaceRightFromLeft = window.innerWidth - triggerRect.left - safeMargin;
    const spaceLeftFromRight = triggerRect.right - safeMargin;
    const fitsLeftAligned = spaceRightFromLeft >= menuWidth;
    const fitsRightAligned = spaceLeftFromRight >= menuWidth;

    let nextAlignX: DropdownAlignX = preferredAlignX;
    if (preferredAlignX === 'right') {
      if (!fitsRightAligned && (fitsLeftAligned || spaceRightFromLeft > spaceLeftFromRight)) {
        nextAlignX = 'left';
      }
    } else if (!fitsLeftAligned && (fitsRightAligned || spaceLeftFromRight > spaceRightFromLeft)) {
      nextAlignX = 'right';
    }

    setAlignX(nextAlignX);
    setAlignY(nextAlignY);
  }, [
    containerRef,
    menuRef,
    preferredAlignX,
    preferredAlignY,
    estimatedWidthRem,
    estimatedHeightRem,
  ]);

  useLayoutEffect(() => {
    if (!isOpen) {
      setAlignX(preferredAlignX);
      setAlignY(preferredAlignY);
      return;
    }
    recalculate();
  }, [isOpen, preferredAlignX, preferredAlignY, recalculate]);

  useEffect(() => {
    if (!isOpen) return;
    const handleReposition = () => recalculate();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, recalculate]);

  return {
    alignX,
    alignY,
    horizontalClass: alignX === 'right' ? 'right-0' : 'left-0',
    verticalClass: alignY === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
    recalculate,
  };
};
