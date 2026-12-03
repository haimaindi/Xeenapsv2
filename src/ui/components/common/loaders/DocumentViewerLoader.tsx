import React from 'react';
import { DnaLoader } from './DnaLoader';

export interface DocumentViewerLoaderProps {
  message?: string;
  className?: string;
}

/**
 * Full-stage bonded DNA loader for PDF, Word, PPT, and document viewers.
 * Renders immediately with zero minimum display duration.
 */
export const DocumentViewerLoader: React.FC<DocumentViewerLoaderProps> = ({
  message,
  className = 'w-full h-full',
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={message || 'Loading document viewer'}
      className={`flex flex-col items-center justify-center bg-neutral-950/90 text-neutral-200 gap-3 p-6 ${className}`}
    >
      <DnaLoader
        size="lg"
        orientation="horizontal"
        tone="white"
        rungs={12}
        showRungs={true}
      />
      {message && (
        <p className="text-xs font-medium text-neutral-300 tracking-wide text-center">
          {message}
        </p>
      )}
    </div>
  );
};
