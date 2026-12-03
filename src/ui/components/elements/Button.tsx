import React from 'react';
import { UI_TOKENS } from '../../styles/tokens';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'icon';
  children: React.ReactNode;
  className?: string;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  children,
  className = '',
  ...props
}) => {
  const variantClass = UI_TOKENS.button[variant] || UI_TOKENS.button.primary;
  return (
    <button className={`${variantClass} ${className}`} {...props}>
      {children}
    </button>
  );
};
