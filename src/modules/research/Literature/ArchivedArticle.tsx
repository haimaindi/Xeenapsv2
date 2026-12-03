import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { SavedLiteratureView } from '@modules/sandbox/SavedLiteratureView';

export const ArchivedArticle: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="space-y-5 pb-12 flex-1 flex flex-col min-h-0">
      {/* Top Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-primary tracking-tight">
            Find Literature
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <button
            type="button"
            onClick={() => navigate('/find-article')}
            className="min-h-11 inline-flex items-center gap-2 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl text-sm font-bold shadow-sm transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4 shrink-0" />
            <span>Search Literature</span>
          </button>
        </div>
      </div>

      {/* Saved Literature View */}
      <SavedLiteratureView onNavigateToSearch={() => navigate('/find-article')} />
    </div>
  );
};

export default ArchivedArticle;

