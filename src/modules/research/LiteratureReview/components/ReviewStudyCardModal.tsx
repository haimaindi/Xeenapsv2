import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Lock, ShieldCheck, AlertTriangle, X, Save } from 'lucide-react';
import { LibraryStudyCard, ReviewScreeningItem } from '@logic/types';
import { prepareManualStudyCard } from '@logic/services/ReviewService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { FormField, FormInput, FormTextarea } from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';

interface ReviewStudyCardModalProps {
  isOpen: boolean;
  reviewItem: ReviewScreeningItem | null;
  card: LibraryStudyCard | null;
  onClose: () => void;
  onSaved: (updated: LibraryStudyCard) => void;
}

export const ReviewStudyCardModal: React.FC<ReviewStudyCardModalProps> = ({
  isOpen,
  reviewItem,
  card,
  onClose,
  onSaved,
}) => {
  const [researchQuestion, setResearchQuestion] = useState('');
  const [studyDesign, setStudyDesign] = useState('');
  const [methodology, setMethodology] = useState('');
  const [sampleScope, setSampleScope] = useState('');
  const [contextCountry, setContextCountry] = useState('');
  const [variablesOrIntervention, setVariablesOrIntervention] = useState('');
  const [keyFindingsText, setKeyFindingsText] = useState('');
  const [limitationsText, setLimitationsText] = useState('');
  const [futureResearch, setFutureResearch] = useState('');
  const [qualityAppraisal, setQualityAppraisal] = useState('');

  useEffect(() => {
    if (!isOpen || !reviewItem) return;
    setResearchQuestion(card?.researchQuestion || '');
    setStudyDesign(card?.studyDesign || '');
    setMethodology(card?.methodology || '');
    setSampleScope(card?.sampleScope || '');
    setContextCountry(card?.contextCountry || '');
    setVariablesOrIntervention(card?.variablesOrIntervention || '');
    setKeyFindingsText((card?.keyFindings || []).join('\n'));
    setLimitationsText((card?.limitations || []).join('\n'));
    setFutureResearch(card?.futureResearch || '');
    setQualityAppraisal(card?.qualityAppraisal || '');
  }, [isOpen, reviewItem, card]);

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewItem) return;

    const nowIso = new Date().toISOString();
    const baseCard: LibraryStudyCard = card || {
      id: crypto.randomUUID(),
      libraryItemId: reviewItem.libraryItemId || '',
      reviewItemId: reviewItem.libraryItemId ? '' : reviewItem.id,
      coverageType: reviewItem.libraryItemId ? 'full_text' : 'abstract_only',
      confidenceLevel: 'medium',
      extractionStatus: 'done',
      manualLocked: true,
      researchQuestion: null,
      studyDesign: null,
      methodology: null,
      sampleScope: null,
      contextCountry: null,
      variablesOrIntervention: null,
      keyFindings: [],
      limitations: [],
      futureResearch: null,
      qualityAppraisal: null,
      evidenceQuotes: [],
      compactSummary: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const nextCard: LibraryStudyCard = {
      ...baseCard,
      researchQuestion: researchQuestion.trim() || null,
      studyDesign: studyDesign.trim() || null,
      methodology: methodology.trim() || null,
      sampleScope: sampleScope.trim() || null,
      contextCountry: contextCountry.trim() || null,
      variablesOrIntervention: variablesOrIntervention.trim() || null,
      keyFindings: keyFindingsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      limitations: limitationsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      futureResearch: futureResearch.trim() || null,
      qualityAppraisal: qualityAppraisal.trim() || null,
    };

    const prepared = prepareManualStudyCard(nextCard, {
      title: reviewItem.title,
      authors: reviewItem.authors,
      year: reviewItem.year,
    });

    onSaved(prepared);
    showXeenapsToast('success', 'Study Card locked in workspace. Click Save Changes to persist.');
    onClose();
  };

  if (!isOpen || !reviewItem || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <div className="w-full max-w-4xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden flex flex-col xeenaps-modal-fit">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-primary tracking-tight truncate">
              Study Card Inspector &amp; Editor
            </h3>
            <p className="text-xs font-normal text-slate-500 truncate mt-0.5">
              {reviewItem.title}
            </p>
          </div>
          <StandardButton
            variant="secondary"
            size="compact"
            onClick={onClose}
            icon={<X className="w-4 h-4 shrink-0" />}
            className="shrink-0"
          >
            Close
          </StandardButton>
        </div>

        <form onSubmit={handleApply} className="p-5 sm:p-6 space-y-5 overflow-y-auto flex-1 min-h-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`px-2.5 py-1 rounded-lg font-medium border ${
                (card?.coverageType || (reviewItem.libraryItemId ? 'full_text' : 'abstract_only')) ===
                'full_text'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              Coverage:{' '}
              {(card?.coverageType || (reviewItem.libraryItemId ? 'full_text' : 'abstract_only')) ===
              'full_text'
                ? 'Full-Text PDF'
                : 'Abstract-Only'}
            </span>
            {card?.manualLocked && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-primary border border-sky-200 font-medium">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Manual Locked</span>
              </span>
            )}
            {card?.confidenceLevel && (
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
                Confidence: {card.confidenceLevel}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Research Question / Objective" className="md:col-span-2">
              <FormTextarea
                rows={2}
                value={researchQuestion}
                onChange={(e) => setResearchQuestion(e.target.value)}
                placeholder="Not reported in text"
                className="min-h-20"
              />
            </FormField>

            <FormField label="Study Design">
              <FormInput
                type="text"
                value={studyDesign}
                onChange={(e) => setStudyDesign(e.target.value)}
                placeholder="e.g., Randomized Controlled Trial, Cross-Sectional"
              />
            </FormField>

            <FormField label="Methodology / Data Analysis">
              <FormInput
                type="text"
                value={methodology}
                onChange={(e) => setMethodology(e.target.value)}
                placeholder="Data collection & statistical/qualitative methods"
              />
            </FormField>

            <FormField label="Sample & Population Scope">
              <FormInput
                type="text"
                value={sampleScope}
                onChange={(e) => setSampleScope(e.target.value)}
                placeholder="e.g., n = 240 undergraduate nursing students"
              />
            </FormField>

            <FormField label="Context / Country">
              <FormInput
                type="text"
                value={contextCountry}
                onChange={(e) => setContextCountry(e.target.value)}
                placeholder="Country, setting, or institution"
              />
            </FormField>

            <FormField label="Variables or Intervention" className="md:col-span-2">
              <FormInput
                type="text"
                value={variablesOrIntervention}
                onChange={(e) => setVariablesOrIntervention(e.target.value)}
                placeholder="Independent variables, dependent outcomes, or intervention"
              />
            </FormField>

            <FormField label="Key Findings (One Per Line)">
              <FormTextarea
                rows={4}
                value={keyFindingsText}
                onChange={(e) => setKeyFindingsText(e.target.value)}
                placeholder="Enter each main empirical finding on its own line"
              />
            </FormField>

            <FormField label="Reported Limitations (One Per Line)">
              <FormTextarea
                rows={4}
                value={limitationsText}
                onChange={(e) => setLimitationsText(e.target.value)}
                placeholder="Enter each stated limitation on its own line"
              />
            </FormField>

            <FormField label="Future Research Suggestions">
              <FormInput
                type="text"
                value={futureResearch}
                onChange={(e) => setFutureResearch(e.target.value)}
                placeholder="Future directions suggested by authors"
              />
            </FormField>

            <FormField label="Quality / Bias Appraisal">
              <FormInput
                type="text"
                value={qualityAppraisal}
                onChange={(e) => setQualityAppraisal(e.target.value)}
                placeholder="Methodological rigor or risk-of-bias note"
              />
            </FormField>
          </div>

          {card && card.evidenceQuotes.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-slate-100">
              <div className="text-sm font-semibold text-primary">
                Verbatim Evidence Quotes &amp; Page Verification
              </div>
              <div className="space-y-2">
                {card.evidenceQuotes.map((q, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-normal tabular-nums text-primary">
                        {q.pageNumber ? `Page ${q.pageNumber}` : 'Page Unknown'}
                      </span>
                      {q.verified ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>Verified in Source Text</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Unverified Quote</span>
                        </span>
                      )}
                    </div>
                    <p className="text-slate-700 leading-relaxed italic">&ldquo;{q.quote}&rdquo;</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
            <StandardButton variant="secondary" size="md" onClick={onClose}>
              Cancel
            </StandardButton>
            <StandardButton
              type="submit"
              variant="primary"
              size="md"
              icon={<Save className="w-4 h-4 shrink-0" />}
            >
              Apply &amp; Lock Card
            </StandardButton>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default ReviewStudyCardModal;
