import React from 'react';
import { RichTextEditor } from '@ui/components/common/RichTextEditor';

interface ActivityRichEditorProps {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

export const ActivityRichEditor: React.FC<ActivityRichEditorProps> = ({
  value,
  onChange,
  disabled = false,
  placeholder = 'Write key highlights, takeaways, deliverables, or reflection notes...',
}) => {
  return (
    <RichTextEditor
      value={value}
      onChange={onChange}
      disabled={disabled}
      placeholder={placeholder}
      heightClass="h-48"
    />
  );
};

export default ActivityRichEditor;
