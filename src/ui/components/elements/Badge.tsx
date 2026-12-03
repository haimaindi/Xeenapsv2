import React from 'react';
import { UI_TOKENS } from '../../styles/tokens';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'primary' | 'secondary' | 'success' | 'neutral' | 'danger';
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  variant = 'primary',
  children,
  className = '',
  ...props
}) => {
  const variantClass = UI_TOKENS.badge[variant] || UI_TOKENS.badge.primary;
  return (
    <span className={`${variantClass} ${className}`} {...props}>
      {children}
    </span>
  );
};
