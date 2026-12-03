import React, { useEffect, useMemo, useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
  Sparkles,
  Download,
  Plus,
  Trash2,
  BookOpen,
  Layers,
  Loader2,
} from 'lucide-react';
import {
  LibraryItem,
  LibraryStudyCard,
  ReviewProject,
  ReviewScreeningItem,
  ReviewThemeGroup,
} from '@logic/types';
import {
  clusterThemesLocally,
  generateThemeBlueprintLocally,
} from '@logic/services/ReviewService';
import {
  buildBibliographyForIncludedItems,
  exportReviewBlueprintDocx,
  exportReviewBlueprintMarkdown,
  exportReviewBlueprintPdf,
  exportReviewCitationsFile,
  exportReviewMatrixWorkbook,
} from '@logic/services/ReviewExportService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { CompactDropdown, FormInput } from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
);

interface ReviewBlueprintTabProps {
  project: ReviewProject;
  allItems: ReviewScreeningItem[];
  includedItems: ReviewScreeningItem[];
  themes: ReviewThemeGroup[];
  libraryMap: Map<string, LibraryItem>;
  cardByItemId: Map<string, LibraryStudyCard>;
  isDemoMode?: boolean;
  onUpdateThemes: (
    updater: (prev: ReviewThemeGroup[]) => ReviewThemeGroup[]
  ) => void;
}

export const ReviewBlueprintTab: React.FC<ReviewBlueprintTabProps> = ({
  project,
  allItems,
  includedItems,
  themes,
  libraryMap,
  cardByItemId,
  isDemoMode = false,
  onUpdateThemes,
}) => {
  const [isClustering, setIsClustering] = useState(false);
  const [generatingThemeId, setGeneratingThemeId] = useState<string | null>(null);
  const [newThemeName, setNewThemeName] = useState('');
  const [bibliography, setBibliography] = useState<string[]>([]);
  const [isBuildingBib, setIsBuildingBib] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const itemById = useMemo(() => {
    const m = new Map<string, ReviewScreeningItem>();
    includedItems.forEach((i) => m.set(i.id, i));
    return m;
  }, [includedItems]);

  // Year Distribution (0 AI)
  const yearChartData = useMemo(() => {
    const counts = new Map<string, number>();
    includedItems.forEach((i) => {
      const y = i.year?.trim() || 'n.d.';
      counts.set(y, (counts.get(y) || 0) + 1);
    });
    const labels = Array.from(counts.keys()).sort();
    return {
      labels,
      datasets: [
        {
          label: 'Included Studies',
          data: labels.map((l) => counts.get(l) || 0),
          backgroundColor: '#004A74',
          borderRadius: 6,
        },
      ],
    };
  }, [includedItems]);

  // Coverage Breakdown (0 AI)
  const coverageChartData = useMemo(() => {
    let uploadCount = 0;
    let gdriveCount = 0;
    let abstractCount = 0;
    includedItems.forEach((i) => {
      if (i.pdfEligibility === 'upload_pdf') uploadCount++;
      else if (i.pdfEligibility === 'gdrive_pdf') gdriveCount++;
      else abstractCount++;
    });
    return {
      labels: ['Uploaded PDF', 'Google Drive PDF', 'Abstract-Only'],
      datasets: [
        {
          data: [uploadCount, gdriveCount, abstractCount],
          backgroundColor: ['#059669', '#004A74', '#d97706'],
          borderWidth: 0,
        },
      ],
    };
  }, [includedItems]);

  const baseChartOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom' as const },
        datalabels: { display: false },
      },
    }),
    []
  );

  useEffect(() => {
    let active = true;
    const loadBib = async () => {
      if (includedItems.length === 0) {
        setBibliography([]);
        return;
      }
      setIsBuildingBib(true);
      try {
        const lines = await buildBibliographyForIncludedItems(
          includedItems,
          libraryMap,
          project.citationStyle
        );
        if (active) setBibliography(lines);
      } finally {
        if (active) setIsBuildingBib(false);
      }
    };
    void loadBib();
    return () => {
      active = false;
    };
  }, [includedItems, libraryMap, project.citationStyle]);

  const handleAutoCluster = async () => {
    if (isDemoMode) {
      showXeenapsToast('info', 'Demo preview: Auto-group themes runs live on your own review projects.');
      return;
    }
    if (includedItems.length === 0) {
      showXeenapsToast('warning', 'Include at least 1 study before clustering themes.');
      return;
    }
    setIsClustering(true);
    try {
      const grouped = await clusterThemesLocally({
        project,
        includedItems,
        cardByItemId,
      });
      if (grouped.length === 0) {
        showXeenapsToast('warning', 'No theme clusters were generated.');
        return;
      }
      onUpdateThemes(() => grouped);
      showXeenapsToast(
        'success',
        `Staged ${grouped.length} thematic bucket(s). Click Save Changes to persist.`
      );
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to cluster themes.');
    } finally {
      setIsClustering(false);
    }
  };

  const handleCreateManualTheme = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newThemeName.trim()) return;
    const nowIso = new Date().toISOString();
    const assignedElsewhere = new Set(themes.flatMap((t) => t.reviewItemIds));
    const unassignedIds = includedItems
      .filter((i) => !assignedElsewhere.has(i.id))
      .map((i) => i.id);

    const newTheme: ReviewThemeGroup = {
      id: crypto.randomUUID(),
      projectId: project.id,
      name: newThemeName.trim(),
      description: 'Custom manual theme group',
      sortOrder: themes.length,
      reviewItemIds: themes.length === 0 ? unassignedIds : [],
      consensusPoints: [],
      contradictionPoints: [],
      methodologyGaps: [],
      blueprintOutline: [],
      synthesisNarrative: '',
      citedItemIds: [],
      isGenerated: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    onUpdateThemes((prev) => [...prev, newTheme]);
    setNewThemeName('');
    showXeenapsToast('success', 'Theme group staged. Click Save Changes to persist.');
  };

  const handleDeleteTheme = (themeId: string) => {
    onUpdateThemes((prev) =>
      prev
        .filter((t) => t.id !== themeId)
        .map((t, idx) => ({ ...t, sortOrder: idx }))
    );
    showXeenapsToast('success', 'Theme group removal staged. Click Save Changes to persist.');
  };

  const handleReassignItemTheme = (itemId: string, targetThemeId: string) => {
    const nowIso = new Date().toISOString();
    onUpdateThemes((prev) =>
      prev.map((t) => {
        const filtered = t.reviewItemIds.filter((id) => id !== itemId);
        if (t.id === targetThemeId) {
          return { ...t, reviewItemIds: [...filtered, itemId], updatedAt: nowIso };
        }
        return { ...t, reviewItemIds: filtered, updatedAt: nowIso };
      })
    );
  };

  const handleGenerateBlueprint = async (theme: ReviewThemeGroup) => {
    if (isDemoMode) {
      showXeenapsToast('info', 'Demo preview: Blueprint synthesis runs live on your own review projects.');
      return;
    }
    if (theme.reviewItemIds.length === 0) {
      showXeenapsToast('warning', 'Assign at least 1 study to this theme first.');
      return;
    }
    setGeneratingThemeId(theme.id);
    try {
      const updated = await generateThemeBlueprintLocally({
        project,
        theme,
        allIncludedItems: includedItems,
        cardByItemId,
      });
      onUpdateThemes((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      showXeenapsToast(
        'success',
        `Blueprint generated for "${theme.name}". Click Save Changes to persist.`
      );
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Blueprint generation failed.');
    } finally {
      setGeneratingThemeId(null);
    }
  };

  const handleExport = async (
    kind: 'xlsx' | 'csv' | 'docx' | 'pdf' | 'md' | 'ris' | 'bib'
  ) => {
    setIsExporting(true);
    try {
      if (kind === 'xlsx' || kind === 'csv') {
        exportReviewMatrixWorkbook(project, allItems, cardByItemId, kind);
      } else if (kind === 'ris' || kind === 'bib') {
        exportReviewCitationsFile(project, includedItems, kind);
      } else if (kind === 'md') {
        await exportReviewBlueprintMarkdown(project, allItems, themes, cardByItemId, libraryMap);
      } else if (kind === 'docx') {
        await exportReviewBlueprintDocx(project, allItems, themes, cardByItemId, libraryMap);
      } else if (kind === 'pdf') {
        await exportReviewBlueprintPdf(project, allItems, themes, cardByItemId, libraryMap);
      }
      showXeenapsToast('success', `Downloaded ${kind.toUpperCase()} export.`);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Deterministic Corpus Charts (0 AI) */}
      <div
        data-tour="review-blueprint-charts"
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
      >
        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
          <div className="text-sm font-bold text-primary">
            Included Studies by Publication Year
          </div>
          <div className="h-56">
            {includedItems.length > 0 ? (
              <Bar data={yearChartData} options={baseChartOptions} />
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No included studies to plot
              </div>
            )}
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-3">
          <div className="text-sm font-bold text-primary">
            Evidence Coverage Integrity
          </div>
          <div className="h-56">
            {includedItems.length > 0 ? (
              <Doughnut data={coverageChartData} options={baseChartOptions} />
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-400">
                No included studies to plot
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Thematic Clustering & Blueprint Synthesis Header (No AI Provider Picker) */}
      <div
        data-tour="review-blueprint-themes-header"
        className="p-4 md:p-5 rounded-2xl bg-white border border-slate-200 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-base font-bold text-primary">
              Thematic Synthesis &amp; Hierarchical Blueprint
            </h3>
            <p className="text-xs text-slate-500">
              Every claim binds strictly to your verified Study Cards with whitelisted citations.
            </p>
          </div>

          <StandardButton
            variant="primary"
            size="md"
            disabled={isClustering || includedItems.length === 0}
            onClick={() => void handleAutoCluster()}
            icon={
              isClustering ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0" />
              )
            }
          >
            {isClustering ? 'Clustering Themes...' : 'Auto-Group Themes'}
          </StandardButton>
        </div>

        <form onSubmit={handleCreateManualTheme} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <FormInput
            type="text"
            value={newThemeName}
            onChange={(e) => setNewThemeName(e.target.value)}
            placeholder="Or add a custom synthesis theme manually..."
            className="flex-1"
          />
          <StandardButton
            type="submit"
            variant="primary"
            size="md"
            disabled={!newThemeName.trim()}
            icon={<Plus className="w-4 h-4 shrink-0" />}
            className="shrink-0"
          >
            Add Theme
          </StandardButton>
        </form>
      </div>

      {/* Theme Groups & Blueprint Cards */}
      {themes.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
          <Layers className="w-6 h-6 text-primary mx-auto" />
          <p className="text-base font-bold text-primary">No Themes Organized Yet</p>
          <p className="text-sm text-slate-500">
            Click Auto-Group Themes to cluster your included Study Cards, or create custom themes manually.
          </p>
        </div>
      ) : (
        <div data-tour="review-blueprint-theme-list" className="space-y-4">
          {themes.map((theme, idx) => {
            const isGenerating = generatingThemeId === theme.id;
            const themeStudies = theme.reviewItemIds
              .map((id) => itemById.get(id))
              .filter((x): x is ReviewScreeningItem => Boolean(x));

            return (
              <div
                key={theme.id}
                className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="px-2.5 py-0.5 rounded-lg bg-sky-50 text-primary border border-sky-200 font-semibold tabular-nums">
                        Theme {idx + 1}
                      </span>
                      <span className="font-mono font-normal tabular-nums text-slate-500">
                        {themeStudies.length} study(ies)
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-primary">{theme.name}</h4>
                    {theme.description && (
                      <p className="text-xs text-slate-600">{theme.description}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <StandardButton
                      variant="primary"
                      size="compact"
                      disabled={isGenerating || themeStudies.length === 0}
                      onClick={() => void handleGenerateBlueprint(theme)}
                      icon={
                        isGenerating ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <Sparkles className="w-4 h-4 shrink-0" />
                        )
                      }
                    >
                      {isGenerating
                        ? 'Synthesizing...'
                        : theme.isGenerated
                        ? 'Regenerate Blueprint'
                        : 'Generate Blueprint'}
                    </StandardButton>
                    <StandardButton
                      variant="danger"
                      size="compact"
                      onClick={() => handleDeleteTheme(theme.id)}
                      icon={<Trash2 className="w-4 h-4 shrink-0" />}
                    >
                      Delete
                    </StandardButton>
                  </div>
                </div>

                {/* Assigned Studies list with Reassignment dropdown */}
                {themeStudies.length > 0 && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
                    <div className="text-xs font-semibold text-primary">Assigned Studies</div>
                    <div className="space-y-1.5">
                      {themeStudies.map((study) => (
                        <div
                          key={study.id}
                          className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 text-xs bg-white p-2.5 rounded-xl border border-slate-100"
                        >
                          <span className="font-normal text-slate-800 truncate flex-1 min-w-0">
                            {study.authors?.[0] || 'Unknown'} (
                            <span className="font-mono tabular-nums">{study.year || 'n.d.'}</span>
                            ) — {study.title}
                          </span>
                          {themes.length > 1 && (
                            <div className="w-full sm:w-52 shrink-0">
                              <CompactDropdown
                                value={theme.id}
                                onChange={(targetId) =>
                                  handleReassignItemTheme(study.id, String(targetId))
                                }
                                options={themes.map((t) => ({ value: t.id, label: t.name }))}
                                allowCustom={false}
                                isMulti={false}
                                placeholder="Move to theme"
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {theme.isGenerated && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100 text-xs">
                    <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-2">
                      <div className="font-bold text-emerald-800">Consensus Findings</div>
                      <ul className="space-y-1.5 list-disc pl-4 text-slate-700 leading-relaxed">
                        {theme.consensusPoints.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200 space-y-2">
                      <div className="font-bold text-amber-800">Contradictions &amp; Tensions</div>
                      <ul className="space-y-1.5 list-disc pl-4 text-slate-700 leading-relaxed">
                        {theme.contradictionPoints.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="p-3.5 rounded-xl bg-rose-50/40 border border-rose-200 space-y-2">
                      <div className="font-bold text-rose-800">Methodological Gaps</div>
                      <ul className="space-y-1.5 list-disc pl-4 text-slate-700 leading-relaxed">
                        {theme.methodologyGaps.map((pt, i) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>

                    {theme.blueprintOutline.length > 0 && (
                      <div className="md:col-span-3 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                        <div className="font-bold text-primary">
                          Manuscript Writing Outline Blueprint
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {theme.blueprintOutline.map((sec, sIdx) => (
                            <div
                              key={sIdx}
                              className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5"
                            >
                              <div className="font-bold text-primary">{sec.heading}</div>
                              <ul className="space-y-1 list-disc pl-4 text-slate-700">
                                {sec.bulletPoints.map((b, bIdx) => (
                                  <li key={bIdx}>{b}</li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {theme.synthesisNarrative && (
                      <div className="md:col-span-3 p-4 rounded-xl bg-white border border-slate-200 space-y-1.5">
                        <div className="font-bold text-primary">Evidence Synthesis Notes</div>
                        <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                          {theme.synthesisNarrative}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Deterministic Export & Bibliography Section */}
      <div
        data-tour="review-blueprint-export"
        className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-primary shrink-0" />
            <div>
              <h3 className="text-base font-bold text-primary">
                Export Package &amp; Deterministic Bibliography ({project.citationStyle})
              </h3>
              <p className="text-xs text-slate-500">
                100% client-side exports formatted via bundled CSL engine.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StandardButton
              variant="primary"
              size="compact"
              disabled={isExporting}
              onClick={() => void handleExport('xlsx')}
              icon={<Download className="w-4 h-4 shrink-0" />}
            >
              Workbook (.xlsx)
            </StandardButton>
            <StandardButton
              variant="secondary"
              size="compact"
              disabled={isExporting}
              onClick={() => void handleExport('csv')}
              icon={<Download className="w-4 h-4 shrink-0" />}
            >
              Matrix (.csv)
            </StandardButton>
            <StandardButton
              variant="secondary"
              size="compact"
              disabled={isExporting}
              onClick={() => void handleExport('docx')}
              icon={<Download className="w-4 h-4 shrink-0" />}
            >
              Blueprint (.docx)
            </StandardButton>
            <StandardButton
              variant="secondary"
              size="compact"
              disabled={isExporting}
              onClick={() => void handleExport('pdf')}
              icon={<Download className="w-4 h-4 shrink-0" />}
            >
              Blueprint (.pdf)
            </StandardButton>
            <StandardButton
              variant="secondary"
              size="compact"
              disabled={isExporting}
              onClick={() => void handleExport('md')}
              icon={<Download className="w-4 h-4 shrink-0" />}
            >
              Markdown (.md)
            </StandardButton>
            <StandardButton
              variant="outline"
              size="compact"
              disabled={isExporting || includedItems.length === 0}
              onClick={() => void handleExport('ris')}
              icon={<Download className="w-4 h-4 shrink-0" />}
            >
              Export .ris
            </StandardButton>
            <StandardButton
              variant="outline"
              size="compact"
              disabled={isExporting || includedItems.length === 0}
              onClick={() => void handleExport('bib')}
              icon={<Download className="w-4 h-4 shrink-0" />}
            >
              Export .bib
            </StandardButton>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 max-h-72 overflow-y-auto">
          {isBuildingBib ? (
            <div className="text-xs text-slate-500">Formatting deterministic references...</div>
          ) : bibliography.length === 0 ? (
            <div className="text-xs text-slate-500">
              Include studies in the Screening tab to preview formatted references.
            </div>
          ) : (
            bibliography.map((entry, i) => (
              <div key={i} className="text-xs text-slate-700 leading-relaxed">
                <span className="font-mono font-normal tabular-nums text-slate-400 mr-2">
                  {i + 1}.
                </span>
                {entry}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default ReviewBlueprintTab;
