import React, { useState, useMemo, useEffect } from 'react';
// @ts-ignore
import { useNavigate, useParams } from 'react-router-dom';
import Swal from 'sweetalert2';
import { LibraryItem, LibraryType } from '@logic/types';
import {
  saveLibraryItemWithShard,
  fetchLibraryItemByIdFromSupabase,
} from '@logic/services/LibrarySupabaseService';
import { hydrateLibraryItemFromStorage } from '@logic/services/unifiedStorageService';
import { showXeenapsAlert, XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { sanitizeAndDeduplicateKeyqueries } from '@logic/utils/keyqueriesUtils';
import { 
  FormPageContainer, 
  FormStickyHeader, 
  FormContentArea, 
  FormField, 
  FormDropdown,
  FormAutoTextarea
} from '@ui/components/common/FormComponents';
import LibraryAbstractEditor from './components/LibraryAbstractEditor';

interface LibraryEditFormProps {
  onComplete: () => void;
  items: LibraryItem[];
}

const EMPTY_LIBRARY_ITEMS: LibraryItem[] = [];

const LibraryEditForm: React.FC<LibraryEditFormProps> = ({ onComplete, items = EMPTY_LIBRARY_ITEMS }) => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingItem, setIsLoadingItem] = useState(true);
  const [resolvedItem, setResolvedItem] = useState<LibraryItem | null>(null);

  const CATEGORY_OPTIONS = [
    "Algorithm", "Blog Post", "Book", "Book Chapter", "Business Report", "Case Report", "Case Series", 
    "Checklist", "Checklist Model", "Clinical Guideline", "Conference Paper", "Course Module", "Dataset", 
    "Dissertation", "Exam Bank", "Form", "Framework", "Guideline (Non-Clinical)", "Idea Draft", "Image", 
    "Infographic", "Journal Entry", "Lecture Note", "Magazine Article", "Manual", "Meeting Note", "Memo", 
    "Meta-analysis", "Mindmap", "Model", "Newspaper Article", "Original Research", "Podcast", "Policy Brief", 
    "Preprint", "Presentation Slide", "Proceedings", "Project Document", "Proposal", "Protocol", "Rapid Review", 
    "Reflection", "Review Article", "Scoping Review", "Standard Operating Procedure (SOP)", "Study Guide", 
    "Syllabus", "Summary", "Systematic Review", "Teaching Material", "Technical Report", "Template", "Thesis", 
    "Toolkit", "Video", "Web Article", "Webpage Snapshot", "White Paper", "Working Paper", "Other"
  ];
  
  const [formData, setFormData] = useState({
    type: LibraryType.LITERATURE, 
    category: '',
    topic: '',
    subTopic: '',
    title: '',
    authors: [] as string[],
    publisher: '',
    journalName: '',
    volume: '',
    issue: '',
    pages: '',
    year: '',
    fullDate: '',
    doi: '',
    issn: '',
    isbn: '',
    pmid: '',
    arxivId: '',
    bibcode: '',
    abstract: '',
    mainInfo: '', 
    keywords: [] as string[],
    labels: [] as string[],
    keyqueries: [] as string[],
    url: '',
    fileId: '',
    imageView: '',
    extractedText: '' 
  });

  useEffect(() => {
    let cancelled = false;

    const populateFormFromItem = (target: LibraryItem) => {
      setResolvedItem(target);
      setFormData({
        type: target.type,
        category: target.category || '',
        topic: target.topic || '',
        subTopic: target.subTopic || '',
        title: target.title || '',
        authors: target.authors || [],
        publisher: target.publisher || '',
        journalName: target.pubInfo?.journal || '',
        volume: target.pubInfo?.vol || '',
        issue: target.pubInfo?.issue || '',
        pages: target.pubInfo?.pages || '',
        year: target.year || '',
        fullDate: target.fullDate || '',
        doi: target.identifiers?.doi || '',
        issn: target.identifiers?.issn || '',
        isbn: target.identifiers?.isbn || '',
        pmid: target.identifiers?.pmid || '',
        arxivId: target.identifiers?.arxiv || '',
        bibcode: target.identifiers?.bibcode || '',
        abstract: target.abstract || '',
        mainInfo: target.mainInfo || '',
        keywords: target.tags?.keywords || [],
        labels: target.tags?.labels || [],
        keyqueries: target.tags?.keyqueries || [],
        url: target.url || '',
        fileId: target.fileId || '',
        imageView: target.imageView || '',
        extractedText: ''
      });
      setIsLoadingItem(false);
    };

    const existingItem = items.find(i => i.id === id);
    if (existingItem && existingItem._detailHydrated) {
      populateFormFromItem(existingItem);
      return;
    }

    if (id) {
      fetchLibraryItemByIdFromSupabase(id, { knownItem: existingItem }).then(async (remoteItem) => {
        if (cancelled) return;
        if (remoteItem) {
          const finalItem = remoteItem._detailHydrated
            ? remoteItem
            : await hydrateLibraryItemFromStorage(remoteItem);
          if (!cancelled) {
            populateFormFromItem(finalItem);
          }
        } else if (existingItem) {
          populateFormFromItem(existingItem);
        } else if (items.length > 0) {
          showXeenapsAlert({ icon: 'error', title: 'Not Found', text: 'Collection item not found in library.' });
          navigate('/library');
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [id, items, navigate]);

  const existingValues = useMemo(() => ({
    topics: Array.from(new Set(items.map(i => i.topic).filter(Boolean))),
    subTopics: Array.from(new Set(items.map(i => i.subTopic).filter(Boolean))),
    publishers: Array.from(new Set(items.map(i => i.publisher).filter(Boolean))),
    journalNames: Array.from(new Set(items.map(i => i.pubInfo?.journal || i.journalName).filter(Boolean))) as string[],
    allAuthors: Array.from(new Set(items.flatMap(i => i.authors || []).filter(Boolean))),
    allKeywords: Array.from(new Set(items.flatMap(i => i.tags?.keywords || []).filter(Boolean))),
    allLabels: Array.from(new Set(items.flatMap(i => i.tags?.labels || []).filter(Boolean))),
  }), [items]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    Swal.fire({ title: 'Updating Item...', allowOutsideClick: false, didOpen: () => Swal.showLoading(), ...XEENAPS_SWAL_CONFIG });
    
    try {
      const existingItem = resolvedItem || items.find(i => i.id === id);
      const isAbstractModified =
        (existingItem?.abstract || '').trim() !== (formData.abstract || '').trim();
      const updatedSupportingReferences = isAbstractModified && existingItem?.supportingReferences?.abstractTranslations
        ? {
            ...existingItem.supportingReferences,
            abstractTranslations: {},
          }
        : existingItem?.supportingReferences;

      const updatedItem: any = { 
        ...existingItem,
        ...formData, 
        id: id,
        updatedAt: new Date().toISOString(), 
        pubInfo: { journal: formData.journalName, vol: formData.volume, issue: formData.issue, pages: formData.pages }, 
        identifiers: { doi: formData.doi, issn: formData.issn, isbn: formData.isbn, pmid: formData.pmid, arxiv: formData.arxivId, bibcode: formData.bibcode }, 
        tags: (() => {
          const cleanKeyqueries = sanitizeAndDeduplicateKeyqueries(formData.keyqueries, {
            title: formData.title,
            authors: formData.authors,
            year: formData.year,
            topic: formData.topic,
            subTopic: formData.subTopic,
            publisher: formData.publisher,
            journalName: formData.journalName,
            category: formData.category,
            doi: formData.doi,
            issn: formData.issn,
            isbn: formData.isbn,
            pmid: formData.pmid,
            arxivId: formData.arxivId,
            bibcode: formData.bibcode,
            keywords: formData.keywords || [],
            labels: formData.labels || [],
          });
          return {
            keywords: formData.keywords,
            labels: formData.labels,
            ...(cleanKeyqueries.length > 0 ? { keyqueries: cleanKeyqueries } : {}),
          };
        })(),
        supportingReferences: updatedSupportingReferences,
      };

      // SANITIZE DATA FOR DATABASE REGISTRY
      const fieldsToRemove = ['extractedText', 'journalName', 'volume', 'issue', 'pages', 'doi', 'issn', 'isbn', 'pmid', 'arxivId', 'bibcode', 'keywords', 'labels', 'keyqueries'];
      fieldsToRemove.forEach(f => delete updatedItem[f]);

      const saveRes = await saveLibraryItemWithShard(updatedItem, { skipShardUpload: true });

      Swal.close();
      
      if (saveRes.success) { 
        window.dispatchEvent(new CustomEvent('xeenaps-library-updated', { detail: saveRes.item }));
        onComplete(); 
        navigate('/library', { state: { openItem: saveRes.item }, replace: true }); 
        showXeenapsToast('success', 'Update successful');
      } else {
        showXeenapsAlert({ icon: 'error', title: 'Update Failed', text: 'Supabase synchronization failed.' });
      }
    } catch (err) {
      Swal.close();
      showXeenapsAlert({ icon: 'error', title: 'Connection Error', text: 'Failed to update item on server.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value; 
    if (!val) { setFormData(prev => ({ ...prev, fullDate: '' })); return; }
    const d = new Date(val);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const formatted = `${d.getDate().toString().padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
    setFormData(prev => ({ ...prev, fullDate: formatted }));
  };

  const getHtmlDateValue = (fullDate: string) => {
    if (!fullDate) return "";
    try {
      const parts = fullDate.split(' ');
      if (parts.length === 3) {
        const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const m = months.indexOf(parts[1]);
        if (m === -1) return "";
        const d = new Date(parseInt(parts[2]), m, parseInt(parts[0]));
        const offset = d.getTimezoneOffset();
        const adjustedDate = new Date(d.getTime() - (offset * 60 * 1000));
        return adjustedDate.toISOString().split('T')[0];
      }
    } catch(e) {}
    return "";
  };

  if (isLoadingItem) return null;

  return (
    <FormPageContainer>
      <FormStickyHeader
        title="Update Collection"
        onBack={() => {
          const item = resolvedItem || items.find(i => i.id === id);
          navigate('/library', { state: { openItem: item }, replace: true });
        }}
      />
      <FormContentArea>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* CLASSIFICATION (4 COLUMNS ON DESKTOP) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <FormField label="Type" required>
              <FormDropdown value={formData.type} onChange={(v) => setFormData({...formData, type: v as LibraryType})} options={Object.values(LibraryType)} placeholder="Select type..." disabled={isSubmitting} allowCustom={false} />
            </FormField>
            <FormField label="Category" required>
              <FormDropdown value={formData.category} onChange={(v) => setFormData({...formData, category: v})} options={CATEGORY_OPTIONS} placeholder="Select category..." disabled={isSubmitting} />
            </FormField>
            <FormField label="Topic">
              <FormDropdown value={formData.topic} onChange={(v) => setFormData({...formData, topic: v})} options={existingValues.topics} placeholder="Scientific topic..." disabled={isSubmitting} allowCustom={true} />
            </FormField>
            <FormField label="Sub Topic">
              <FormDropdown value={formData.subTopic} onChange={(v) => setFormData({...formData, subTopic: v})} options={existingValues.subTopics} placeholder="Specific area..." disabled={isSubmitting} allowCustom={true} />
            </FormField>
          </div>

          {/* CORE IDENTITY: TITLE & AUTHOR(S) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
            <FormField label="Title" className="lg:col-span-7">
              <FormAutoTextarea
                value={formData.title}
                onChange={(val) => setFormData({...formData, title: val})}
                placeholder="Enter title..."
                disabled={isSubmitting}
              />
            </FormField>
            <FormField label="Author(s)" className="lg:col-span-5">
              <FormDropdown
                isMulti
                allowCustom={true}
                multiValues={formData.authors}
                onAddMulti={(v) => setFormData({...formData, authors: [...formData.authors, v]})}
                onRemoveMulti={(v) => setFormData({...formData, authors: formData.authors.filter(a => a !== v)})}
                options={existingValues.allAuthors}
                placeholder="Identify authors..."
                value=""
                onChange={() => {}}
                disabled={isSubmitting}
              />
            </FormField>
          </div>

          {/* COMPACT PUBLICATION & DATE PANEL */}
          <div className="bg-slate-50/50 p-4 rounded-2xl border border-slate-200/70 space-y-3.5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <FormField label="Publisher">
                <FormDropdown value={formData.publisher} onChange={(v) => setFormData({...formData, publisher: v})} options={existingValues.publishers} placeholder="Publisher name..." disabled={isSubmitting} allowCustom={true} />
              </FormField>
              <FormField label="Journal">
                <FormDropdown value={formData.journalName} onChange={(v) => setFormData({...formData, journalName: v})} options={existingValues.journalNames} placeholder="Journal name..." disabled={isSubmitting} allowCustom={true} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <FormField label="Volume">
                <input className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 text-base md:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="Volume" value={formData.volume} onChange={(e) => setFormData({...formData, volume: e.target.value})} disabled={isSubmitting} />
              </FormField>
              <FormField label="Issue">
                <input className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 text-base md:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="Issue" value={formData.issue} onChange={(e) => setFormData({...formData, issue: e.target.value})} disabled={isSubmitting} />
              </FormField>
              <FormField label="Pages">
                <input className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 text-base md:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="Pages" value={formData.pages} onChange={(e) => setFormData({...formData, pages: e.target.value})} disabled={isSubmitting} />
              </FormField>
              <FormField label="Year">
                <input type="number" className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 text-base md:text-sm font-mono font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="YYYY" value={formData.year} onChange={(e) => setFormData({...formData, year: e.target.value.substring(0, 4)})} disabled={isSubmitting} />
              </FormField>
              <FormField label="Date" className="col-span-2 sm:col-span-1">
                <input type="date" className="w-full px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 text-base md:text-sm font-mono font-semibold text-slate-800 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" value={getHtmlDateValue(formData.fullDate)} onChange={handleDateChange} disabled={isSubmitting} />
              </FormField>
            </div>
          </div>

          {/* IDENTIFIERS (5 COMPACT COLUMNS ON DESKTOP) */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            <FormField label="DOI">
              <input className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="10.xxxx/..." value={formData.doi} onChange={(e) => setFormData({...formData, doi: e.target.value})} disabled={isSubmitting} />
            </FormField>
            <FormField label="ISBN">
              <input className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="ISBN" value={formData.isbn} onChange={(e) => setFormData({...formData, isbn: e.target.value})} disabled={isSubmitting} />
            </FormField>
            <FormField label="ISSN">
              <input className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="ISSN" value={formData.issn} onChange={(e) => setFormData({...formData, issn: e.target.value})} disabled={isSubmitting} />
            </FormField>
            <FormField label="PMID">
              <input className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="PMID" value={formData.pmid} onChange={(e) => setFormData({...formData, pmid: e.target.value})} disabled={isSubmitting} />
            </FormField>
            <FormField label="arXiv ID" className="col-span-2 md:col-span-1">
              <input className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base md:text-sm font-mono text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all disabled:opacity-50" placeholder="arXiv ID" value={formData.arxivId} onChange={(e) => setFormData({...formData, arxivId: e.target.value})} disabled={isSubmitting} />
            </FormField>
          </div>

          {/* KEYWORDS & LABELS */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <FormField label="Keyword(s)">
              <FormDropdown isMulti allowCustom={true} multiValues={formData.keywords} onAddMulti={(v) => setFormData({...formData, keywords: [...formData.keywords, v]})} onRemoveMulti={(v) => setFormData({...formData, keywords: formData.keywords.filter(k => k !== v)})} options={existingValues.allKeywords} placeholder="Select or type..." value="" onChange={() => {}} disabled={isSubmitting} />
            </FormField>
            <FormField label="Label(s)">
              <FormDropdown isMulti allowCustom={true} multiValues={formData.labels} onAddMulti={(v) => setFormData({...formData, labels: [...formData.labels, v]})} onRemoveMulti={(v) => setFormData({...formData, labels: formData.labels.filter(l => l !== v)})} options={existingValues.allLabels} placeholder="Thematic labels..." value="" onChange={() => {}} disabled={isSubmitting} />
            </FormField>
          </div>

          <FormField label="Abstract / Brief Summary">
            <LibraryAbstractEditor value={formData.abstract} onChange={(val) => setFormData({...formData, abstract: val})} disabled={isSubmitting} />
          </FormField>

          {/* COMPACT PROPORTIONAL FOOTER ACTIONS */}
          <div className="pt-3 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                const item = resolvedItem || items.find(i => i.id === id);
                navigate('/library', { state: { openItem: item }, replace: true });
              }}
              disabled={isSubmitting}
              className="w-full sm:w-auto px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold text-sm transition-all cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-8 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Updating Data...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </FormContentArea>
    </FormPageContainer>
  );
};

export default LibraryEditForm;
