import React, { useEffect, useState } from 'react';
// @ts-ignore
import { useNavigate } from 'react-router-dom';
import {
  PublicationItem,
  PublicationStatus,
  ResearchExternalPublication,
  ResearchVaultItem,
  TracerProject,
} from '@logic/types';
import { fetchPublicationById } from '@logic/services/PublicationService';
import { createSafeResearchId } from '@logic/services/TracerService';
import { showXeenapsToast } from '@logic/utils';
import {
  FormContentArea,
  FormDropdown,
} from '@ui/components/common/FormComponents';
import { getPublicationStatusClass } from '@modules/publication/utils/publicationHelpers';
import {
  EXTERNAL_PUB_TYPE_OPTIONS,
  isSafeHttpUrl,
  normalizeResearchUrl,
} from '../utils/researchHelpers';
import { ResearchDocumentationFolder } from './ResearchDocumentationFolder';
import { ResearchPublicationLinkerModal } from './ResearchPublicationLinkerModal';

interface ResearchResultAndDocumentationTabProps {
  project: TracerProject;
  isBusy: boolean;
  onUpdateField: <K extends keyof TracerProject>(
    field: K,
    value: TracerProject[K]
  ) => void;
  onRemovedS3File?: (item: ResearchVaultItem) => void;
}

export const ResearchResultAndDocumentationTab: React.FC<
  ResearchResultAndDocumentationTabProps
> = ({
  project,
  isBusy,
  onUpdateField,
  onRemovedS3File,
}) => {
  const navigate = useNavigate();

  const [isPubLinkerOpen, setIsPubLinkerOpen] = useState(false);
  const [linkedPublications, setLinkedPublications] = useState<PublicationItem[]>(
    []
  );
  const [isLoadingLinkedPubs, setIsLoadingLinkedPubs] = useState(false);

  const [showExternalForm, setShowExternalForm] = useState(false);
  const [extTitle, setExtTitle] = useState('');
  const [extUrl, setExtUrl] = useState('');
  const [extType, setExtType] = useState('Preprint');
  const [extYear, setExtYear] = useState(String(new Date().getFullYear()));
  const [extNote, setExtNote] = useState('');
  const [extError, setExtError] = useState('');

  const linkedIdsKey = (project.linkedPublicationIds || []).join(',');

  useEffect(() => {
    const ids = project.linkedPublicationIds || [];
    if (ids.length === 0) {
      setLinkedPublications([]);
      setIsLoadingLinkedPubs(false);
      return;
    }

    let cancelled = false;
    setIsLoadingLinkedPubs(true);
    void Promise.all(ids.map((pubId) => fetchPublicationById(pubId))).then(
      (results) => {
        if (cancelled) return;
        setLinkedPublications(results.filter(Boolean) as PublicationItem[]);
        setIsLoadingLinkedPubs(false);
      }
    );

    return () => {
      cancelled = true;
    };
  }, [linkedIdsKey]);

  const handleUnlinkPublication = (pubId: string) => {
    onUpdateField(
      'linkedPublicationIds',
      (project.linkedPublicationIds || []).filter((id) => id !== pubId)
    );
  };

  const handleAddExternalPublication = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedUrl = normalizeResearchUrl(extUrl);
    if (!extTitle.trim()) {
      setExtError('Please enter a publication or draft title.');
      return;
    }
    if (!isSafeHttpUrl(normalizedUrl)) {
      setExtError('Please enter a valid URL starting with https:// or http://');
      return;
    }

    const nextExt: ResearchExternalPublication = {
      id: createSafeResearchId(),
      title: extTitle.trim(),
      url: normalizedUrl,
      type: extType || 'Journal',
      year: extYear.trim(),
      note: extNote.trim(),
      createdAt: new Date().toISOString(),
    };

    onUpdateField('externalPublications', [
      ...(project.externalPublications || []),
      nextExt,
    ]);
    setExtTitle('');
    setExtUrl('');
    setExtNote('');
    setExtError('');
    setShowExternalForm(false);
    showXeenapsToast('success', 'External publication link attached.');
  };

  const handleRemoveExternalPublication = (extId: string) => {
    onUpdateField(
      'externalPublications',
      (project.externalPublications || []).filter((item) => item.id !== extId)
    );
  };

  return (
    <div className="space-y-5">
      <FormContentArea>
        {/* Linked Publications & Outcomes */}
        <div
          data-tour="research-result-publications"
          className="bg-slate-50/50 border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/70 pb-3">
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-primary">
                Linked Publications &amp; Outcomes
              </h3>
              <p className="text-sm text-slate-500 mt-0.5 leading-relaxed">
                Connect multiple manuscripts from the Publication module or attach external preprint and draft links.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setIsPubLinkerOpen(true)}
                className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Link Publication
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setExtError('');
                  setShowExternalForm((prev) => !prev);
                }}
                className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {showExternalForm ? 'Close Form' : 'Attach External Link'}
              </button>
            </div>
          </div>

          {showExternalForm && (
            <form
              onSubmit={handleAddExternalPublication}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-6 space-y-1">
                  <label className="block text-sm font-semibold text-primary">
                    Output Title <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={extTitle}
                    onChange={(e) => setExtTitle(e.target.value)}
                    placeholder="e.g. Preprint on OSF / Working Draft"
                    className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary focus:bg-white"
                  />
                </div>

                <div className="md:col-span-4 space-y-1">
                  <label className="block text-sm font-semibold text-primary">
                    Type
                  </label>
                  <FormDropdown
                    value={extType}
                    onChange={setExtType}
                    options={EXTERNAL_PUB_TYPE_OPTIONS}
                    placeholder="Type"
                    allowCustom={true}
                  />
                </div>

                <div className="md:col-span-2 space-y-1">
                  <label className="block text-sm font-semibold text-primary">
                    Year
                  </label>
                  <input
                    type="text"
                    value={extYear}
                    onChange={(e) => setExtYear(e.target.value)}
                    placeholder="2026"
                    className="w-full min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono tabular-nums font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-sm font-semibold text-primary">
                    External URL <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={extUrl}
                    onChange={(e) => {
                      setExtUrl(e.target.value);
                      if (extError) setExtError('');
                    }}
                    placeholder="https://..."
                    className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-mono font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary focus:bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-semibold text-primary">
                    Outcome Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={extNote}
                    onChange={(e) => setExtNote(e.target.value)}
                    placeholder="e.g. Submitted v1 draft or conference slides"
                    className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-base font-normal text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-primary focus:bg-white"
                  />
                </div>
              </div>

              {extError && (
                <p className="text-sm font-medium text-rose-600">{extError}</p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowExternalForm(false);
                    setExtError('');
                  }}
                  className="min-h-11 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer transition-colors"
                >
                  Save External Link
                </button>
              </div>
            </form>
          )}

          {isLoadingLinkedPubs ? (
            <div className="bg-white border border-slate-200 rounded-xl p-4 text-sm text-slate-500">
              Loading linked publications...
            </div>
          ) : linkedPublications.length === 0 &&
            (project.externalPublications || []).length === 0 ? (
            <div className="bg-white border border-dashed border-slate-200 rounded-xl p-5 text-center">
              <p className="text-sm text-slate-500">
                No publications or external outputs linked to this research project yet.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 bg-white border border-slate-200 rounded-xl overflow-hidden">
              {linkedPublications.map((pub) => (
                <div
                  key={pub.id}
                  className="px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-bold text-primary leading-snug">
                      {pub.title || 'Untitled Publication'}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{pub.type || 'Journal'}</span>
                      {pub.publisherName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{pub.publisherName}</span>
                        </>
                      )}
                      {pub.year && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{pub.year}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-xs font-medium ${getPublicationStatusClass(
                          pub.status || PublicationStatus.DRAFT
                        )}`}
                      >
                        {pub.status || PublicationStatus.DRAFT}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/publication/${pub.id}`, {
                          state: { publication: pub },
                        })
                      }
                      className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold cursor-pointer transition-colors"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleUnlinkPublication(pub.id)}
                      className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      Unlink
                    </button>
                  </div>
                </div>
              ))}

              {(project.externalPublications || []).map((ext) => (
                <div
                  key={ext.id}
                  className="px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-bold text-primary leading-snug">
                      {ext.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{ext.type || 'External Link'}</span>
                      {ext.year && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{ext.year}</span>
                        </>
                      )}
                      {ext.note && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{ext.note}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {isSafeHttpUrl(ext.url) && (
                      <a
                        href={ext.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-11 sm:min-h-10 inline-flex items-center px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold transition-colors"
                      >
                        Open Link
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemoveExternalPublication(ext.id)}
                      className="min-h-11 sm:min-h-10 px-3.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Research Documentation Folder */}
        <div data-tour="research-result-docs">
          <ResearchDocumentationFolder
            items={project.vault_items || []}
            onChange={(nextItems) => onUpdateField('vault_items', nextItems)}
            onRemovedS3File={onRemovedS3File}
            disabled={isBusy}
          />
        </div>
      </FormContentArea>

      <ResearchPublicationLinkerModal
        isOpen={isPubLinkerOpen}
        linkedPublicationIds={project.linkedPublicationIds || []}
        onClose={() => setIsPubLinkerOpen(false)}
        onSaveSelection={(nextIds) =>
          onUpdateField('linkedPublicationIds', nextIds)
        }
        onOpenPublicationCreate={() => navigate('/publication/new')}
      />
    </div>
  );
};

export default ResearchResultAndDocumentationTab;
