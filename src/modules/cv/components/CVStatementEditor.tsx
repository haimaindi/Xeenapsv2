import React from 'react';
import { Sparkles } from 'lucide-react';
import { FormField } from '@ui/components/common/FormComponents';

interface CVStatementEditorProps {
  value: string;
  onChange: (val: string) => void;
  isDrafting: boolean;
  onDraftWithAi: () => void;
}

export const CVStatementEditor: React.FC<CVStatementEditorProps> = ({
  value,
  onChange,
  isDrafting,
  onDraftWithAi,
}) => {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-base font-bold text-primary">3. Professional Statement</h3>
          <p className="text-xs text-slate-500">
            Write a concise summary manually or generate a grounded draft based strictly on your selected CV records.
          </p>
        </div>

        <button
          type="button"
          disabled={isDrafting}
          onClick={onDraftWithAi}
          className="min-h-11 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{isDrafting ? 'Drafting...' : 'Draft with AI'}</span>
        </button>
      </div>

      <FormField label="Professional Statement (Optional)">
        <textarea
          rows={5}
          value={value}
          disabled={isDrafting}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Summarize your core academic focus, teaching/professional trajectory, and key scholarly contributions..."
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/80 text-base md:text-sm font-normal text-slate-800 placeholder-slate-400 leading-relaxed focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all resize-y disabled:opacity-60"
        />
      </FormField>
    </div>
  );
};
