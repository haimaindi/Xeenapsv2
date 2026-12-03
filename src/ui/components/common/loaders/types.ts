export type SkeletonMotionStyle = 'pulse' | 'shimmer';

export const getSkeletonSurfaceClass = (motion: SkeletonMotionStyle = 'pulse'): string => {
  return motion === 'shimmer' ? 'skeleton' : 'animate-pulse bg-slate-200/75';
};

export const getProgressWidthClass = (progress: number = 0): string => {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  if (clamped <= 0) return 'w-0';
  if (clamped < 12) return 'w-1/12';
  if (clamped < 20) return 'w-2/12';
  if (clamped < 29) return 'w-3/12';
  if (clamped < 37) return 'w-4/12';
  if (clamped < 45) return 'w-5/12';
  if (clamped < 54) return 'w-6/12';
  if (clamped < 62) return 'w-7/12';
  if (clamped < 71) return 'w-8/12';
  if (clamped < 79) return 'w-9/12';
  if (clamped < 88) return 'w-10/12';
  if (clamped < 98) return 'w-11/12';
  return 'w-full';
};
