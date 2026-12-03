import React, { useState } from 'react';
import { ChevronDownIcon, ChevronUpIcon } from '@heroicons/react/24/outline';
import { PublicationAuthor, PublicationAuthorRole } from '@logic/types';
import { FormAutoTextarea } from '@ui/components/common/FormComponents';
import { PUBLICATION_AUTHOR_ROLE_OPTIONS } from '../utils/publicationHelpers';

interface PublicationAuthorBuilderProps {
  authors: PublicationAuthor[];
  onChange: (next: PublicationAuthor[]) => void;
  disabled?: boolean;
  error?: string | boolean;
}

export const PublicationAuthorBuilder: React.FC<PublicationAuthorBuilderProps> = ({
  authors,
  onChange,
  disabled = false,
  error = false,
}) => {
  const [draftName, setDraftName] = useState('');
  const [draftRole, setDraftRole] = useState<PublicationAuthorRole>(
    authors.length === 0 ? 'First Author' : 'Co-Author'
  );

  const reindex = (list: PublicationAuthor[]): PublicationAuthor[] =>
    list.map((item, idx) => ({ ...item, order: idx + 1 }));

  const handleAdd = () => {
    const clean = draftName.trim();
    if (!clean) return;
    const next = reindex([
      ...authors,
      {
        name: clean,
        order: authors.length + 1,
        role: draftRole,
      },
    ]);
    onChange(next);
    setDraftName('');
    setDraftRole('Co-Author');
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= authors.length) return;
    const copy = [...authors];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onChange(reindex(copy));
  };

  const handleRoleChange = (index: number, role: PublicationAuthorRole) => {
    const copy = authors.map((item, idx) =>
      idx === index ? { ...item, role } : item
    );
    onChange(copy);
  };

  const handleNameChange = (index: number, name: string) => {
    const copy = authors.map((item, idx) =>
      idx === index ? { ...item, name } : item
    );
    onChange(copy);
  };

  const handleRemove = (index: number) => {
    const copy = authors.filter((_, idx) => idx !== index);
    onChange(reindex(copy));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder="e.g. Dr. Ahmad Fauzi, M.T."
          disabled={disabled}
          className="w-full sm:flex-1 min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors disabled:opacity-50"
        />

        <select
          aria-label="New Author Role"
          value={draftRole}
          onChange={(e) => setDraftRole(e.target.value as PublicationAuthorRole)}
          disabled={disabled}
          className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-slate-800 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 cursor-pointer disabled:opacity-50"
        >
          {PUBLICATION_AUTHOR_ROLE_OPTIONS.map((roleOpt) => (
            <option key={roleOpt} value={roleOpt}>
              {roleOpt}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleAdd}
          disabled={disabled || !draftName.trim()}
          className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          Add Author
        </button>
      </div>

      {authors.length === 0 ? (
        <p className="text-sm text-slate-500 py-1">
          No authors added yet. Add at least one author with sequence order and contribution role.
        </p>
      ) : (
        <div className="space-y-2.5">
          {authors.map((author, idx) => (
            <div
              key={`${author.order}-${idx}`}
              className="p-3 rounded-xl bg-white border border-slate-200 flex flex-col gap-2.5"
            >
              <div className="flex items-start gap-2 min-w-0">
                <span className="inline-flex items-center justify-center min-h-11 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-primary shrink-0">
                  #{author.order}
                </span>

                <FormAutoTextarea
                  value={author.name}
                  onChange={(val) => handleNameChange(idx, val)}
                  placeholder="e.g. Author full name"
                  disabled={disabled}
                  className="flex-1 min-w-0 bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  aria-label={`Role for author ${author.order}`}
                  value={author.role}
                  onChange={(e) =>
                    handleRoleChange(idx, e.target.value as PublicationAuthorRole)
                  }
                  disabled={disabled}
                  className="min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-sm font-semibold text-primary focus:outline-none focus:bg-white focus:border-primary cursor-pointer disabled:opacity-50"
                >
                  {PUBLICATION_AUTHOR_ROLE_OPTIONS.map((roleOpt) => (
                    <option key={roleOpt} value={roleOpt}>
                      {roleOpt}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleMove(idx, -1)}
                    disabled={disabled || idx === 0}
                    aria-label={`Move author ${author.order} up`}
                    title="Move up"
                    className="inline-flex items-center justify-center min-h-11 min-w-11 p-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-slate-600 hover:text-primary transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronUpIcon className="w-4 h-4" strokeWidth={2.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(idx, 1)}
                    disabled={disabled || idx === authors.length - 1}
                    aria-label={`Move author ${author.order} down`}
                    title="Move down"
                    className="inline-flex items-center justify-center min-h-11 min-w-11 p-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-slate-600 hover:text-primary transition-colors disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronDownIcon className="w-4 h-4" strokeWidth={2.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemove(idx)}
                    disabled={disabled}
                    className="inline-flex items-center justify-center min-h-11 px-3.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-sm font-semibold text-rose-600 disabled:opacity-40 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {typeof error === 'string' && error && (
        <p className="text-xs font-medium text-rose-600">{error}</p>
      )}
    </div>
  );
};

export default PublicationAuthorBuilder;
