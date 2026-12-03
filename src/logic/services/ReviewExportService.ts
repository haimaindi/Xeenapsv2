import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import {
  LibraryItem,
  LibraryStudyCard,
  ReviewPrismaStats,
  ReviewProject,
  ReviewScreeningItem,
  ReviewThemeGroup,
} from '@logic/types';
import { generateDeterministicCitations } from './csl/cslEngineService';
import {
  computePrismaStats,
  exportReviewItemsToBibtex,
  exportReviewItemsToRis,
} from '../utils/reviewCitationFileParser';

const sanitizeFilename = (raw: string): string => {
  return (
    String(raw || 'xeenaps-review')
      .trim()
      .replace(/[^a-zA-Z0-9_\-\s]/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 64) || 'xeenaps-review'
  );
};

const triggerBlobDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
};

const escapeXml = (str: string): string =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const sanitizeAsciiForPdf = (text: string): string =>
  String(text || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E\n]/g, ' ');

export const buildBibliographyForIncludedItems = async (
  includedItems: ReviewScreeningItem[],
  libraryMap: Map<string, LibraryItem>,
  citationStyle: string
): Promise<string[]> => {
  const results: string[] = [];
  for (const item of includedItems) {
    const lib = item.libraryItemId ? libraryMap.get(item.libraryItemId) : undefined;
    const pseudoLib = (lib || {
      id: item.id,
      title: item.title,
      authors: item.authors,
      year: item.year,
      journalName: item.journalName,
      publisher: item.journalName,
      doi: item.doi,
      url: item.url,
      pubInfo: { journal: item.journalName || '', vol: '', issue: '', pages: '' },
    }) as LibraryItem;
    const res = await generateDeterministicCitations(pseudoLib, citationStyle || 'APA 7th Edition');
    if (res.bibliography) {
      results.push(res.bibliography);
    }
  }
  return results;
};

export const exportReviewMatrixWorkbook = (
  project: ReviewProject,
  items: ReviewScreeningItem[],
  cardByItemId: Map<string, LibraryStudyCard>,
  format: 'xlsx' | 'csv' = 'xlsx'
): void => {
  const prisma: ReviewPrismaStats = computePrismaStats(items);
  const included = items.filter((i) => i.screeningStatus === 'Include');

  const matrixRows = included.map((item, idx) => {
    const card = cardByItemId.get(item.id);
    const verifiedQuotes = (card?.evidenceQuotes || [])
      .map((q) => `[p.${q.pageNumber ?? '?'}|${q.verified ? 'verified' : 'unverified'}] "${q.quote}"`)
      .join(' || ');

    return {
      No: idx + 1,
      Title: item.title,
      Authors: (item.authors || []).join('; '),
      Year: item.year || '',
      Journal: item.journalName || '',
      DOI: item.doi || '',
      SourceOrigin: item.sourceOrigin,
      PdfEligibility: item.pdfEligibility,
      CoverageMode: card?.coverageType || 'not_extracted',
      Confidence: card?.confidenceLevel || '',
      ResearchQuestion: card?.researchQuestion || 'Not reported',
      StudyDesign: card?.studyDesign || 'Not reported',
      Methodology: card?.methodology || 'Not reported',
      SampleScope: card?.sampleScope || 'Not reported',
      ContextCountry: card?.contextCountry || 'Not reported',
      VariablesIntervention: card?.variablesOrIntervention || 'Not reported',
      KeyFindings: (card?.keyFindings || []).join('; ') || 'Not extracted',
      Limitations: (card?.limitations || []).join('; ') || 'Not reported',
      FutureResearch: card?.futureResearch || 'Not reported',
      QualityAppraisal: card?.qualityAppraisal || 'Not reported',
      EvidenceQuotes: verifiedQuotes,
      ManualLocked: card?.manualLocked ? 'Yes' : 'No',
    };
  });

  if (format === 'csv') {
    const ws = XLSX.utils.json_to_sheet(matrixRows);
    const csv = XLSX.utils.sheet_to_csv(ws);
    triggerBlobDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `${sanitizeFilename(project.title)}_matrix.csv`
    );
    return;
  }

  const wb = XLSX.utils.book_new();
  const matrixWs = XLSX.utils.json_to_sheet(matrixRows);
  XLSX.utils.book_append_sheet(wb, matrixWs, 'Study Matrix');

  const screeningRows = items.map((item, idx) => ({
    No: idx + 1,
    ScreeningStatus: item.screeningStatus,
    ExclusionReason: item.exclusionReason || '',
    IsDuplicate: item.isDuplicate ? 'Yes' : 'No',
    SourceOrigin: item.sourceOrigin,
    PdfEligibility: item.pdfEligibility,
    Title: item.title,
    Authors: (item.authors || []).join('; '),
    Year: item.year || '',
    DOI: item.doi || '',
    ReviewerNotes: item.reviewerNotes || '',
  }));
  const screeningWs = XLSX.utils.json_to_sheet(screeningRows);
  XLSX.utils.book_append_sheet(wb, screeningWs, 'Screening Log');

  const prismaRows = [
    { Metric: 'Total Identified', Count: prisma.totalIdentified },
    { Metric: 'Duplicates Flagged', Count: prisma.duplicatesFlagged },
    { Metric: 'Screened', Count: prisma.screenedCount },
    { Metric: 'Undecided', Count: prisma.undecidedCount },
    { Metric: 'Maybe', Count: prisma.maybeCount },
    { Metric: 'Excluded', Count: prisma.excludedCount },
    { Metric: 'Included', Count: prisma.includedCount },
    { Metric: 'Included - Full Text PDF Ready', Count: prisma.fullTextReadyCount },
    { Metric: 'Included - Abstract Only', Count: prisma.abstractOnlyCount },
    ...prisma.exclusionBreakdown.map((b) => ({
      Metric: `Exclusion Reason: ${b.reason}`,
      Count: b.count,
    })),
  ];
  const prismaWs = XLSX.utils.json_to_sheet(prismaRows);
  XLSX.utils.book_append_sheet(wb, prismaWs, 'PRISMA Summary');

  const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  triggerBlobDownload(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${sanitizeFilename(project.title)}_workbook.xlsx`
  );
};

export const exportReviewCitationsFile = (
  project: ReviewProject,
  includedItems: ReviewScreeningItem[],
  format: 'ris' | 'bib'
): void => {
  if (format === 'ris') {
    const content = exportReviewItemsToRis(includedItems);
    triggerBlobDownload(
      new Blob([content], { type: 'application/x-research-info-systems;charset=utf-8;' }),
      `${sanitizeFilename(project.title)}_included.ris`
    );
    return;
  }
  const content = exportReviewItemsToBibtex(includedItems);
  triggerBlobDownload(
    new Blob([content], { type: 'application/x-bibtex;charset=utf-8;' }),
    `${sanitizeFilename(project.title)}_included.bib`
  );
};

export const exportReviewBlueprintMarkdown = async (
  project: ReviewProject,
  items: ReviewScreeningItem[],
  themes: ReviewThemeGroup[],
  cardByItemId: Map<string, LibraryStudyCard>,
  libraryMap: Map<string, LibraryItem>
): Promise<void> => {
  const prisma = computePrismaStats(items);
  const included = items.filter((i) => i.screeningStatus === 'Include');
  const bibLines = await buildBibliographyForIncludedItems(included, libraryMap, project.citationStyle);

  const lines: string[] = [
    `# ${project.title}`,
    `**Review Type:** ${project.reviewType} Review | **Citation Style:** ${project.citationStyle.toUpperCase()}`,
    project.centralQuestion ? `**Central Research Question:** ${project.centralQuestion}` : '',
    '',
    '## 1. PRISMA Screening Summary',
    `- Total Identified: ${prisma.totalIdentified}`,
    `- Duplicates Flagged: ${prisma.duplicatesFlagged}`,
    `- Excluded: ${prisma.excludedCount}`,
    `- Included: ${prisma.includedCount} (Full-Text PDF: ${prisma.fullTextReadyCount} | Abstract-Only: ${prisma.abstractOnlyCount})`,
    '',
    '## 2. Thematic Blueprint & Evidence Synthesis',
  ];

  themes.forEach((theme, idx) => {
    lines.push(`### Theme ${idx + 1}: ${theme.name}`);
    if (theme.description) lines.push(theme.description);
    if (theme.consensusPoints.length > 0) {
      lines.push('**Consensus Findings:**');
      theme.consensusPoints.forEach((p) => lines.push(`- ${p}`));
    }
    if (theme.contradictionPoints.length > 0) {
      lines.push('**Contradictions & Tensions:**');
      theme.contradictionPoints.forEach((p) => lines.push(`- ${p}`));
    }
    if (theme.methodologyGaps.length > 0) {
      lines.push('**Methodological Gaps:**');
      theme.methodologyGaps.forEach((p) => lines.push(`- ${p}`));
    }
    if (theme.blueprintOutline.length > 0) {
      lines.push('**Writing Outline:**');
      theme.blueprintOutline.forEach((sec) => {
        lines.push(`#### ${sec.heading}`);
        sec.bulletPoints.forEach((b) => lines.push(`- ${b}`));
      });
    }
    if (theme.synthesisNarrative) {
      lines.push('**Synthesis Notes:**');
      lines.push(theme.synthesisNarrative);
    }
    lines.push('');
  });

  lines.push('## 3. Study Characteristics Overview');
  included.forEach((item, idx) => {
    const card = cardByItemId.get(item.id);
    lines.push(
      `${idx + 1}. **${item.title}** (${item.authors.join(', ') || 'Unknown'}, ${item.year || 'n.d.'}) — Design: ${card?.studyDesign || 'Not reported'} | Sample: ${card?.sampleScope || 'Not reported'} | Coverage: ${card?.coverageType || 'not_extracted'}`
    );
  });

  lines.push('', `## 4. Bibliography (${project.citationStyle.toUpperCase()})`);
  bibLines.forEach((b, idx) => lines.push(`${idx + 1}. ${b}`));

  triggerBlobDownload(
    new Blob([lines.filter((l) => l !== undefined).join('\n')], { type: 'text/markdown;charset=utf-8;' }),
    `${sanitizeFilename(project.title)}_blueprint.md`
  );
};

export const exportReviewBlueprintDocx = async (
  project: ReviewProject,
  items: ReviewScreeningItem[],
  themes: ReviewThemeGroup[],
  cardByItemId: Map<string, LibraryStudyCard>,
  libraryMap: Map<string, LibraryItem>
): Promise<void> => {
  const prisma = computePrismaStats(items);
  const included = items.filter((i) => i.screeningStatus === 'Include');
  const bibLines = await buildBibliographyForIncludedItems(included, libraryMap, project.citationStyle);

  const paragraphs: Array<{ text: string; bold?: boolean; sizeHalfPt?: number }> = [
    { text: project.title, bold: true, sizeHalfPt: 32 },
    {
      text: `${project.reviewType} Review Blueprint | Citation Style: ${project.citationStyle.toUpperCase()}`,
      sizeHalfPt: 20,
    },
    ...(project.centralQuestion
      ? [{ text: `Central Focus: ${project.centralQuestion}`, sizeHalfPt: 22 }]
      : []),
    { text: '1. PRISMA Screening Audit', bold: true, sizeHalfPt: 26 },
    {
      text: `Total Candidates: ${prisma.totalIdentified} | Duplicates: ${prisma.duplicatesFlagged} | Excluded: ${prisma.excludedCount} | Included: ${prisma.includedCount} (Full-Text: ${prisma.fullTextReadyCount}, Abstract-Only: ${prisma.abstractOnlyCount})`,
      sizeHalfPt: 20,
    },
    { text: '2. Thematic Blueprints & Evidence Synthesis', bold: true, sizeHalfPt: 26 },
  ];

  themes.forEach((theme, idx) => {
    paragraphs.push({ text: `Theme ${idx + 1}: ${theme.name}`, bold: true, sizeHalfPt: 24 });
    if (theme.description) paragraphs.push({ text: theme.description, sizeHalfPt: 20 });
    if (theme.consensusPoints.length) {
      paragraphs.push({ text: 'Consensus Points:', bold: true, sizeHalfPt: 20 });
      theme.consensusPoints.forEach((p) => paragraphs.push({ text: `- ${p}`, sizeHalfPt: 20 }));
    }
    if (theme.contradictionPoints.length) {
      paragraphs.push({ text: 'Contradictions & Tensions:', bold: true, sizeHalfPt: 20 });
      theme.contradictionPoints.forEach((p) => paragraphs.push({ text: `- ${p}`, sizeHalfPt: 20 }));
    }
    if (theme.methodologyGaps.length) {
      paragraphs.push({ text: 'Methodological Gaps:', bold: true, sizeHalfPt: 20 });
      theme.methodologyGaps.forEach((p) => paragraphs.push({ text: `- ${p}`, sizeHalfPt: 20 }));
    }
    if (theme.blueprintOutline.length) {
      paragraphs.push({ text: 'Writing Outline:', bold: true, sizeHalfPt: 20 });
      theme.blueprintOutline.forEach((sec) => {
        paragraphs.push({ text: sec.heading, bold: true, sizeHalfPt: 20 });
        sec.bulletPoints.forEach((b) => paragraphs.push({ text: `  * ${b}`, sizeHalfPt: 20 }));
      });
    }
    if (theme.synthesisNarrative) {
      paragraphs.push({ text: 'Synthesis Notes:', bold: true, sizeHalfPt: 20 });
      paragraphs.push({ text: theme.synthesisNarrative, sizeHalfPt: 20 });
    }
  });

  paragraphs.push({ text: '3. Included Study Characteristics', bold: true, sizeHalfPt: 26 });
  included.forEach((item, idx) => {
    const card = cardByItemId.get(item.id);
    paragraphs.push({
      text: `${idx + 1}. ${item.title} (${item.authors.join(', ') || 'Unknown'}, ${item.year || 'n.d.'}) | Design: ${card?.studyDesign || 'Not reported'} | Sample: ${card?.sampleScope || 'Not reported'} | Coverage: ${card?.coverageType || 'not_extracted'}`,
      sizeHalfPt: 20,
    });
  });

  paragraphs.push({ text: `4. References (${project.citationStyle.toUpperCase()})`, bold: true, sizeHalfPt: 26 });
  bibLines.forEach((b, idx) => paragraphs.push({ text: `${idx + 1}. ${b}`, sizeHalfPt: 20 }));

  const bodyXml = paragraphs
    .map((p) => {
      const rPr = `<w:rPr>${p.bold ? '<w:b/>' : ''}<w:sz w:val="${p.sizeHalfPt || 20}"/><w:szCs w:val="${p.sizeHalfPt || 20}"/></w:rPr>`;
      return `<w:p><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr><w:r>${rPr}<w:t xml:space="preserve">${escapeXml(p.text)}</w:t></w:r></w:p>`;
    })
    .join('');

  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`
  );
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyXml}<w:sectPr/></w:body>
</w:document>`
  );

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  triggerBlobDownload(blob, `${sanitizeFilename(project.title)}_blueprint.docx`);
};

export const exportReviewBlueprintPdf = async (
  project: ReviewProject,
  items: ReviewScreeningItem[],
  themes: ReviewThemeGroup[],
  cardByItemId: Map<string, LibraryStudyCard>,
  libraryMap: Map<string, LibraryItem>
): Promise<void> => {
  const prisma = computePrismaStats(items);
  const included = items.filter((i) => i.screeningStatus === 'Include');
  const bibLines = await buildBibliographyForIncludedItems(included, libraryMap, project.citationStyle);

  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  const drawWrapped = (rawText: string, size: number, isBold: boolean = false, gapAfter: number = 6) => {
    const activeFont = isBold ? boldFont : font;
    const text = sanitizeAsciiForPdf(rawText);
    const words = text.split(/\s+/).filter(Boolean);
    let line = '';
    const lineHeight = size * 1.38;

    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (activeFont.widthOfTextAtSize(candidate, size) > maxWidth && line) {
        ensureSpace(lineHeight);
        page.drawText(line, {
          x: margin,
          y,
          size,
          font: activeFont,
          color: rgb(0.08, 0.14, 0.22),
        });
        y -= lineHeight;
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) {
      ensureSpace(lineHeight);
      page.drawText(line, {
        x: margin,
        y,
        size,
        font: activeFont,
        color: rgb(0.08, 0.14, 0.22),
      });
      y -= lineHeight;
    }
    y -= gapAfter;
  };

  drawWrapped(project.title, 16, true, 4);
  drawWrapped(`${project.reviewType} Review Blueprint | Style: ${project.citationStyle.toUpperCase()}`, 10, false, 8);
  if (project.centralQuestion) drawWrapped(`Focus: ${project.centralQuestion}`, 10, false, 10);

  drawWrapped('1. PRISMA Screening Summary', 12, true, 4);
  drawWrapped(
    `Identified: ${prisma.totalIdentified} | Duplicates: ${prisma.duplicatesFlagged} | Excluded: ${prisma.excludedCount} | Included: ${prisma.includedCount} (Full-Text: ${prisma.fullTextReadyCount}, Abstract-Only: ${prisma.abstractOnlyCount})`,
    9.5,
    false,
    10
  );

  drawWrapped('2. Thematic Blueprints', 12, true, 6);
  themes.forEach((theme, idx) => {
    drawWrapped(`Theme ${idx + 1}: ${theme.name}`, 11, true, 3);
    if (theme.consensusPoints.length) {
      drawWrapped('Consensus:', 9.5, true, 2);
      theme.consensusPoints.forEach((p) => drawWrapped(`- ${p}`, 9, false, 2));
    }
    if (theme.contradictionPoints.length) {
      drawWrapped('Contradictions:', 9.5, true, 2);
      theme.contradictionPoints.forEach((p) => drawWrapped(`- ${p}`, 9, false, 2));
    }
    if (theme.methodologyGaps.length) {
      drawWrapped('Methodological Gaps:', 9.5, true, 2);
      theme.methodologyGaps.forEach((p) => drawWrapped(`- ${p}`, 9, false, 2));
    }
    if (theme.synthesisNarrative) {
      drawWrapped(`Synthesis Notes: ${theme.synthesisNarrative}`, 9, false, 8);
    }
  });

  drawWrapped('3. Study Matrix Overview', 12, true, 4);
  included.forEach((item, idx) => {
    const card = cardByItemId.get(item.id);
    drawWrapped(
      `${idx + 1}. ${item.title} (${item.year || 'n.d.'}) - Design: ${card?.studyDesign || 'Not reported'} | Sample: ${card?.sampleScope || 'Not reported'}`,
      9,
      false,
      3
    );
  });

  drawWrapped(`4. References (${project.citationStyle.toUpperCase()})`, 12, true, 4);
  bibLines.forEach((b, idx) => drawWrapped(`${idx + 1}. ${b}`, 9, false, 3));

  const bytes = await pdfDoc.save();
  triggerBlobDownload(
    new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
    `${sanitizeFilename(project.title)}_blueprint.pdf`
  );
};
