import React from 'react';
import { RichTextEditor } from '@ui/components/common/RichTextEditor';

interface TeachingRichTextareaProps {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

export const TeachingRichTextarea: React.FC<TeachingRichTextareaProps> = ({
  value,
  onChange,
  disabled = false,
  placeholder = 'Write details here...',
}) => {
  return (
    <RichTextEditor
      value={value}
      onChange={onChange}
      disabled={disabled}
      placeholder={placeholder}
      heightClass="h-44"
    />
  );
};

export default TeachingRichTextarea;
