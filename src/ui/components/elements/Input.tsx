import React from 'react';
import { UI_TOKENS } from '../../styles/tokens';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  variant?: 'base' | 'search';
  className?: string;
}

export const Input: React.FC<InputProps> = ({
  variant = 'base',
  className = '',
  ...props
}) => {
  const variantClass = UI_TOKENS.input[variant] || UI_TOKENS.input.base;
  return (
    <input className={`${variantClass} ${className}`} {...props} />
  );
};
