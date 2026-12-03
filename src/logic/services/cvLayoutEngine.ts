import {
  ActivityItem,
  CVColorThemeId,
  CVFontStyle,
  CVTemplateType,
  CareerEntry,
  EducationEntry,
  PublicationItem,
} from '@logic/types';
import { SmartCvIdentity } from './CVService';
import {
  CVColorTheme,
  CVFontOption,
  resolveCVColorTheme,
  resolveCVFontOption,
} from './cvStyleConfig';

export const A4_WIDTH_PT = 595.28;
export const A4_HEIGHT_PT = 841.89;

export type CVFlowBlock =
  | {
      kind: 'section-header';
      sectionKey: 'statement' | 'education' | 'career' | 'publications' | 'activities' | 'credentials';
      title: string;
      style: 'modern' | 'academic' | 'professional';
      hasRuleAbove?: boolean;
    }
  | {
      kind: 'statement';
      lines: string[];
      text: string;
      centered?: boolean;
    }
  | {
      kind: 'credentials-grid';
      items: Array<{ label: string; value: string }>;
    }
  | {
      kind: 'career-entry';
      company: string;
      position: string;
      meta: string;
      period: string;
      descriptionLines: string[];
      description: string;
    }
  | {
      kind: 'education-entry';
      degreeLine: string;
      institutionLine: string;
      period: string;
    }
  | {
      kind: 'publication-entry';
      index: number;
      authorsText: string;
      yearText: string;
      titleText: string;
      venueText: string;
      doiText: string;
      fullLines: string[];
    }
  | {
      kind: 'activity-entry';
      eventName: string;
      metaLine: string;
      period: string;
      descriptionLines: string[];
      description: string;
    }
  | {
      kind: 'academic-split';
      leftTitle: string;
      rightTitle: string;
      leftItems: Array<{ title: string; subtitle: string; period: string }>;
      rightItems: Array<{ title: string; subtitle: string; period: string }>;
      height: number;
    }
  | {
      kind: 'table-segment';
      sectionTitle: string;
      showSectionTitle: boolean;
      columns: Array<{ label: string; width: number; align?: 'left' | 'center' }>;
      rows: Array<{
        cells: Array<{
          lines: string[];
          subLines?: string[];
          bold?: boolean;
        }>;
        height: number;
        shaded: boolean;
      }>;
    };

export interface ModernSidebarSection {
  title: string;
  kind: 'contact' | 'academic-ids' | 'education';
  entries: Array<{
    primary: string;
    secondary?: string;
    period?: string;
    icon?: 'phone' | 'mail' | 'pin' | 'globe' | 'id';
  }>;
}

export interface CVPageHeaderModel {
  kind: 'modern-banner' | 'academic-hero' | 'professional-hero' | 'continuation';
  fullName: string;
  subtitle: string;
  contactLines: string[];
  academicIds: Array<{ label: string; value: string }>;
  photoUrl: string;
  includePhoto: boolean;
  bannerHeight: number;
  personalInfoRows: Array<{ label: string; value: string }>;
}

export interface CVRenderedPage {
  pageNumber: number;
  totalPages: number;
  template: CVTemplateType;
  header: CVPageHeaderModel;
  modernSidebar?: {
    width: number;
    topY: number;
    sections: ModernSidebarSection[];
  };
  mainArea: {
    x: number;
    y: number;
    width: number;
    blocks: Array<CVFlowBlock & { y: number; height: number }>;
  };
}

export interface PaginatedCVLayout {
  template: CVTemplateType;
  fontOption: CVFontOption;
  colorTheme: CVColorTheme;
  pages: CVRenderedPage[];
}

export interface BuildCVLayoutParams {
  documentTitle: string;
  template: CVTemplateType;
  fontStyle?: CVFontStyle;
  colorTheme?: CVColorThemeId;
  identity: SmartCvIdentity;
  includePhoto: boolean;
  professionalStatement: string;
  education: EducationEntry[];
  career: CareerEntry[];
  publications: PublicationItem[];
  activities: ActivityItem[];
}

export const stripRichText = (html?: string): string => {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
};

export const normalizeCVTypographyText = (raw: string): string => {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
};

// Cached Canvas 2D context for fast, deterministic text width measurement
let cachedMeasureCtx: CanvasRenderingContext2D | null = null;
const getMeasureCtx = (): CanvasRenderingContext2D | null => {
  if (typeof document === 'undefined') return null;
  if (!cachedMeasureCtx) {
    const canvas = document.createElement('canvas');
    cachedMeasureCtx = canvas.getContext('2d');
  }
  return cachedMeasureCtx;
};

export const measureTextWidth = (
  text: string,
  sizePt: number,
  family: 'helvetica' | 'times',
  weight: 'normal' | 'bold' | 'italic' = 'normal'
): number => {
  const ctx = getMeasureCtx();
  if (!ctx) {
    const avgFactor = family === 'times' ? 0.47 : 0.51;
    const boldBoost = weight === 'bold' ? 1.06 : 1;
    return text.length * sizePt * avgFactor * boldBoost;
  }
  const fontName =
    family === 'times' ? '"Times New Roman", Times, serif' : 'Helvetica, Arial, sans-serif';
  const stylePrefix = weight === 'bold' ? 'bold ' : weight === 'italic' ? 'italic ' : '';
  ctx.font = `${stylePrefix}${sizePt}px ${fontName}`;
  // 1.03 safety factor ensures WinAnsi Helvetica/Times in pdf-lib never wraps tighter than preview
  return ctx.measureText(text).width * 1.03;
};

export const wrapTextToLines = (
  text: string,
  maxWidthPt: number,
  sizePt: number,
  family: 'helvetica' | 'times',
  weight: 'normal' | 'bold' | 'italic' = 'normal'
): string[] => {
  const cleaned = normalizeCVTypographyText(text);
  if (!cleaned) return [];
  const safeMaxW = Math.max(24, maxWidthPt);
  const paragraphs = cleaned.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let currentLine = '';
    for (const word of words) {
      const candidate = currentLine ? `${currentLine} ${word}` : word;
      if (measureTextWidth(candidate, sizePt, family, weight) <= safeMaxW) {
        currentLine = candidate;
      } else {
        if (currentLine) {
          lines.push(currentLine);
          currentLine = word;
        } else {
          // Hard split an extra-long unbreakable token (e.g., long DOI/URL)
          let slice = '';
          for (const ch of word) {
            if (measureTextWidth(slice + ch, sizePt, family, weight) > safeMaxW && slice) {
              lines.push(slice);
              slice = ch;
            } else {
              slice += ch;
            }
          }
          currentLine = slice;
        }
      }
    }
    if (currentLine) lines.push(currentLine);
  }
  return lines;
};

const formatPublicationParts = (pub: PublicationItem) => {
  const authorsText = (pub.authors || []).join(', ');
  const yearText = pub.year ? `(${pub.year})` : '';
  const titleText = pub.title || '';
  const venueText = [
    pub.publisherName,
    pub.volume ? `Vol. ${pub.volume}` : '',
    pub.issue ? `No. ${pub.issue}` : '',
    pub.pages ? `pp. ${pub.pages}` : '',
    pub.indexing,
    pub.quartile,
  ]
    .filter(Boolean)
    .join(', ');
  const doiText = pub.doi ? `DOI: ${pub.doi}` : '';
  return { authorsText, yearText, titleText, venueText, doiText };
};

export const buildPaginatedCVLayout = (params: BuildCVLayoutParams): PaginatedCVLayout => {
  const {
    documentTitle,
    template,
    fontStyle,
    colorTheme: colorThemeId,
    identity,
    includePhoto,
    professionalStatement,
    education,
    career,
    publications,
    activities,
  } = params;

  const fontOption = resolveCVFontOption(fontStyle);
  const colorTheme = resolveCVColorTheme(colorThemeId);
  const hasPhoto = Boolean(includePhoto && identity.photoUrl);

  const displayName = identity.fullName || documentTitle || 'Curriculum Vitae';
  const roleAffiliation = [identity.jobTitle, identity.affiliation].filter(Boolean).join(' · ');

  const bottomLimit = A4_HEIGHT_PT - 38; // Safe bottom margin leaving space for subtle page number

  // =========================================================================
  // 1. MODERN TEMPLATE (Image 1: Top Dark Banner + Left Tinted Sidebar + Right Timeline)
  // =========================================================================
  if (template === CVTemplateType.MODERN) {
    const sidebarW = 196;
    const bannerH = hasPhoto ? 114 : 94;
    const mainXPage1 = sidebarW + 24;
    const mainWPage1 = A4_WIDTH_PT - mainXPage1 - 30;
    const mainXCont = 38;
    const mainWCont = A4_WIDTH_PT - mainXCont * 2;

    // Build Left Sidebar Sections (Contact, Academic Profiles, Education)
    const sidebarSections: ModernSidebarSection[] = [];

    const contactEntries: ModernSidebarSection['entries'] = [];
    if (identity.phone) contactEntries.push({ primary: identity.phone, icon: 'phone' });
    if (identity.email) contactEntries.push({ primary: identity.email, icon: 'mail' });
    if (identity.address) contactEntries.push({ primary: identity.address, icon: 'pin' });
    if (identity.socialMedia) contactEntries.push({ primary: identity.socialMedia, icon: 'globe' });
    if (contactEntries.length > 0) {
      sidebarSections.push({ title: 'CONTACT', kind: 'contact', entries: contactEntries });
    }

    if (identity.academicIds.length > 0) {
      sidebarSections.push({
        title: 'ACADEMIC PROFILES',
        kind: 'academic-ids',
        entries: identity.academicIds.map((id) => ({
          primary: id.value,
          secondary: id.label,
          icon: 'id',
        })),
      });
    }

    // Fit Education into Left Sidebar if space allows; overflow goes to Main Column
    const sidebarTopY = hasPhoto ? 170 : bannerH + 22;
    let sidebarY = sidebarTopY;
    const sidebarInnerW = sidebarW - 36;
    const estimateSidebarHeight = () => {
      let h = 0;
      for (const sec of sidebarSections) {
        h += 24;
        for (const e of sec.entries) {
          const lines = wrapTextToLines(e.primary, sidebarInnerW - 16, 8.2, fontOption.pdfBody);
          h += lines.length * 11 + (e.secondary ? 10 : 0) + 6;
        }
        h += 12;
      }
      return h;
    };
    sidebarY += estimateSidebarHeight();

    const sidebarEduEntries: ModernSidebarSection['entries'] = [];
    const overflowEducation: EducationEntry[] = [];

    if (education.length > 0) {
      const eduHeaderH = 26;
      if (sidebarY + eduHeaderH + 40 <= bottomLimit) {
        sidebarY += eduHeaderH;
        for (const edu of education) {
          const degreeText =
            [edu.level, edu.degree, edu.major].filter(Boolean).join(' · ') || 'Academic Degree';
          const instText = [edu.institution, edu.status].filter(Boolean).join(' · ');
          const period = [edu.startYear, edu.endYear || 'Present'].filter(Boolean).join(' – ');
          const degLines = wrapTextToLines(degreeText, sidebarInnerW, 8.3, fontOption.pdfBody, 'bold');
          const instLines = wrapTextToLines(instText, sidebarInnerW, 8, fontOption.pdfBody);
          const itemH = degLines.length * 10.5 + instLines.length * 10 + (period ? 11 : 0) + 8;

          if (sidebarY + itemH <= bottomLimit && overflowEducation.length === 0) {
            sidebarEduEntries.push({
              primary: degreeText,
              secondary: instText,
              period,
            });
            sidebarY += itemH;
          } else {
            overflowEducation.push(edu);
          }
        }
        if (sidebarEduEntries.length > 0) {
          sidebarSections.push({
            title: 'EDUCATION',
            kind: 'education',
            entries: sidebarEduEntries,
          });
        }
      } else {
        overflowEducation.push(...education);
      }
    }

    // Build Main Column Flow Items (for Page 1 width first, then Continuation width if overflow)
    interface FlowUnit {
      sectionKey: 'statement' | 'career' | 'education' | 'publications' | 'activities';
      sectionTitle: string;
      buildBlock: (w: number) => { block: CVFlowBlock; height: number };
    }

    const units: FlowUnit[] = [];

    if (professionalStatement.trim()) {
      units.push({
        sectionKey: 'statement',
        sectionTitle: 'PROFILE',
        buildBlock: (w) => {
          const lines = wrapTextToLines(professionalStatement.trim(), w - 20, 9.2, fontOption.pdfBody);
          return {
            block: { kind: 'statement', lines, text: professionalStatement.trim() },
            height: lines.length * 13 + 10,
          };
        },
      });
    }

    for (const item of career) {
      units.push({
        sectionKey: 'career',
        sectionTitle: 'CAREER & EXPERIENCE',
        buildBlock: (w) => {
          const timelineW = w - 20;
          const period = [item.startDate, item.endDate || 'Present'].filter(Boolean).join(' – ');
          const periodW = period ? measureTextWidth(period, 8, fontOption.pdfBody, 'bold') + 10 : 0;
          const companyLines = wrapTextToLines(
            item.company || item.position || 'Organization',
            timelineW - periodW,
            9.5,
            fontOption.pdfBody,
            'bold'
          );
          const subText = [item.position, item.type, item.location].filter(Boolean).join(' · ');
          const subLines = wrapTextToLines(subText, timelineW, 8.6, fontOption.pdfBody, 'italic');
          const cleanDesc = stripRichText(item.description);
          const descLines = cleanDesc
            ? wrapTextToLines(cleanDesc, timelineW, 8.6, fontOption.pdfBody)
            : [];
          const h =
            companyLines.length * 12.5 +
            subLines.length * 11.5 +
            (descLines.length > 0 ? 3 + descLines.length * 11.8 : 0) +
            12;
          return {
            block: {
              kind: 'career-entry',
              company: item.company || 'Organization',
              position: item.position || 'Position',
              meta: [item.type, item.location].filter(Boolean).join(' · '),
              period,
              descriptionLines: descLines,
              description: cleanDesc,
            },
            height: h,
          };
        },
      });
    }

    for (const edu of overflowEducation) {
      units.push({
        sectionKey: 'education',
        sectionTitle: sidebarEduEntries.length > 0 ? 'EDUCATION (CONTINUED)' : 'EDUCATION',
        buildBlock: (w) => {
          const timelineW = w - 20;
          const period = [edu.startYear, edu.endYear || 'Present'].filter(Boolean).join(' – ');
          const degreeLine =
            [edu.level, edu.degree, edu.major].filter(Boolean).join(' · ') || 'Academic Degree';
          const instLine = [edu.institution, edu.status].filter(Boolean).join(' · ');
          const dLines = wrapTextToLines(degreeLine, timelineW - 85, 9.5, fontOption.pdfBody, 'bold');
          const iLines = wrapTextToLines(instLine, timelineW, 8.6, fontOption.pdfBody);
          return {
            block: {
              kind: 'education-entry',
              degreeLine,
              institutionLine: instLine,
              period,
            },
            height: dLines.length * 12.5 + iLines.length * 11.5 + 10,
          };
        },
      });
    }

    publications.forEach((pub, idx) => {
      units.push({
        sectionKey: 'publications',
        sectionTitle: 'SELECTED PUBLICATIONS',
        buildBlock: (w) => {
          const timelineW = w - 20;
          const parts = formatPublicationParts(pub);
          const fullStr = `${idx + 1}. ${[
            parts.authorsText ? `${parts.authorsText}.` : '',
            parts.yearText ? `${parts.yearText}.` : '',
            parts.titleText ? `${parts.titleText}.` : '',
            parts.venueText ? `${parts.venueText}.` : '',
            parts.doiText,
          ]
            .filter(Boolean)
            .join(' ')}`;
          const fullLines = wrapTextToLines(fullStr, timelineW, 8.8, fontOption.pdfBody);
          return {
            block: {
              kind: 'publication-entry',
              index: idx + 1,
              ...parts,
              fullLines,
            },
            height: fullLines.length * 12.2 + 8,
          };
        },
      });
    });

    for (const act of activities) {
      units.push({
        sectionKey: 'activities',
        sectionTitle: 'ACTIVITIES & ENGAGEMENTS',
        buildBlock: (w) => {
          const timelineW = w - 20;
          const period = [
            act.startDate,
            act.endDate && act.endDate !== act.startDate ? act.endDate : '',
          ]
            .filter(Boolean)
            .join(' – ');
          const periodW = period ? measureTextWidth(period, 8, fontOption.pdfBody, 'bold') + 10 : 0;
          const titleLines = wrapTextToLines(
            act.eventName,
            timelineW - periodW,
            9.3,
            fontOption.pdfBody,
            'bold'
          );
          const metaLine = [act.role, act.type, act.level, act.organizer, act.location]
            .filter(Boolean)
            .join(' · ');
          const metaLines = wrapTextToLines(metaLine, timelineW, 8.4, fontOption.pdfBody);
          const cleanDesc = stripRichText(act.description);
          const descLines = cleanDesc
            ? wrapTextToLines(cleanDesc, timelineW, 8.5, fontOption.pdfBody)
            : [];
          return {
            block: {
              kind: 'activity-entry',
              eventName: act.eventName,
              metaLine,
              period,
              descriptionLines: descLines,
              description: cleanDesc,
            },
            height:
              titleLines.length * 12 +
              metaLines.length * 11 +
              (descLines.length > 0 ? 3 + descLines.length * 11.5 : 0) +
              10,
          };
        },
      });
    }

    // Paginate Units cleanly with Keep-With-Next for Section Headers
    const pages: CVRenderedPage[] = [];
    const headerHeightModernSection = 32;

    const createModernPage = (pageNum: number): CVRenderedPage => {
      const isFirst = pageNum === 1;
      return {
        pageNumber: pageNum,
        totalPages: 1,
        template,
        header: isFirst
          ? {
              kind: 'modern-banner',
              fullName: displayName,
              subtitle: roleAffiliation,
              contactLines: [],
              academicIds: identity.academicIds,
              photoUrl: identity.photoUrl,
              includePhoto: hasPhoto,
              bannerHeight: bannerH,
              personalInfoRows: [],
            }
          : {
              kind: 'continuation',
              fullName: displayName,
              subtitle: roleAffiliation,
              contactLines: [],
              academicIds: [],
              photoUrl: '',
              includePhoto: false,
              bannerHeight: 46,
              personalInfoRows: [],
            },
        modernSidebar: isFirst
          ? {
              width: sidebarW,
              topY: bannerH,
              sections: sidebarSections,
            }
          : undefined,
        mainArea: {
          x: isFirst ? mainXPage1 : mainXCont,
          y: isFirst ? bannerH + 22 : 62,
          width: isFirst ? mainWPage1 : mainWCont,
          blocks: [],
        },
      };
    };

    let currentPage = createModernPage(1);
    let cursorY = currentPage.mainArea.y;
    let lastSectionKey: string | null = null;

    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      const needHeader = unit.sectionKey !== lastSectionKey;
      const built = unit.buildBlock(currentPage.mainArea.width);
      const neededH = (needHeader ? headerHeightModernSection : 0) + built.height;

      if (cursorY + neededH > bottomLimit && currentPage.mainArea.blocks.length > 0) {
        pages.push(currentPage);
        currentPage = createModernPage(pages.length + 1);
        cursorY = currentPage.mainArea.y;
        lastSectionKey = null;
      }

      const rebuilt = unit.buildBlock(currentPage.mainArea.width);
      const emitHeader = unit.sectionKey !== lastSectionKey;

      if (emitHeader) {
        currentPage.mainArea.blocks.push({
          kind: 'section-header',
          sectionKey: unit.sectionKey,
          title: unit.sectionTitle,
          style: 'modern',
          y: cursorY,
          height: headerHeightModernSection,
        });
        cursorY += headerHeightModernSection;
        lastSectionKey = unit.sectionKey;
      }

      currentPage.mainArea.blocks.push({
        ...rebuilt.block,
        y: cursorY,
        height: rebuilt.height,
      });
      cursorY += rebuilt.height;
    }

    pages.push(currentPage);
    pages.forEach((p, idx) => {
      p.pageNumber = idx + 1;
      p.totalPages = pages.length;
    });

    return { template, fontOption, colorTheme, pages };
  }

  // =========================================================================
  // 2. ACADEMIC TEMPLATE (Image 2: Editorial Rule-Separated + 3-Col Grid + 2-Col Bottom Split)
  // =========================================================================
  if (template === CVTemplateType.ACADEMIC) {
    const marginX = 40;
    const contentW = A4_WIDTH_PT - marginX * 2;
    const contactLine1 = [identity.phone, identity.email, identity.socialMedia]
      .filter(Boolean)
      .join(' · ');
    const contactLine2 = [identity.jobTitle, identity.affiliation, identity.address]
      .filter(Boolean)
      .join(' · ');
    const contactLines = [contactLine1, contactLine2].filter(Boolean);

    const nameW = hasPhoto ? contentW - 76 : contentW;
    const nameLines = wrapTextToLines(displayName, nameW, 21, fontOption.pdfHeading, 'bold');
    const heroH = Math.max(hasPhoto ? 74 : 46, nameLines.length * 25 + contactLines.length * 13 + 18);

    interface AcademicUnit {
      sectionKey: 'statement' | 'credentials' | 'career' | 'publications' | 'education' | 'activities';
      sectionTitle: string;
      block: CVFlowBlock;
      height: number;
    }

    const units: AcademicUnit[] = [];

    if (professionalStatement.trim()) {
      const lines = wrapTextToLines(professionalStatement.trim(), contentW, 9.2, fontOption.pdfBody);
      units.push({
        sectionKey: 'statement',
        sectionTitle: 'PROFESSIONAL SUMMARY',
        block: { kind: 'statement', lines, text: professionalStatement.trim() },
        height: lines.length * 13 + 10,
      });
    }

    if (identity.academicIds.length > 0) {
      const rows = Math.ceil(identity.academicIds.length / 3);
      units.push({
        sectionKey: 'credentials',
        sectionTitle: 'ACADEMIC CREDENTIALS & PROFILES',
        block: { kind: 'credentials-grid', items: identity.academicIds },
        height: rows * 28 + 10,
      });
    }

    for (const item of career) {
      const period = [item.startDate, item.endDate || 'Present'].filter(Boolean).join(' – ');
      const periodW = period ? measureTextWidth(period, 8.5, fontOption.pdfBody, 'bold') + 12 : 0;
      const companyLines = wrapTextToLines(
        item.company || 'Organization',
        contentW - periodW,
        9.5,
        fontOption.pdfBody,
        'bold'
      );
      const subText = [item.position, item.type, item.location].filter(Boolean).join(' · ');
      const subLines = wrapTextToLines(subText, contentW, 8.8, fontOption.pdfBody, 'bold');
      const cleanDesc = stripRichText(item.description);
      const descLines = cleanDesc
        ? wrapTextToLines(cleanDesc, contentW, 8.8, fontOption.pdfBody)
        : [];
      const h =
        companyLines.length * 12.5 +
        subLines.length * 11.5 +
        (descLines.length > 0 ? 3 + descLines.length * 12 : 0) +
        11;
      units.push({
        sectionKey: 'career',
        sectionTitle: 'PROFESSIONAL & ACADEMIC EXPERIENCE',
        block: {
          kind: 'career-entry',
          company: item.company || 'Organization',
          position: item.position || 'Position',
          meta: [item.type, item.location].filter(Boolean).join(' · '),
          period,
          descriptionLines: descLines,
          description: cleanDesc,
        },
        height: h,
      });
    }

    publications.forEach((pub, idx) => {
      const parts = formatPublicationParts(pub);
      const fullStr = `${idx + 1}. ${[
        parts.authorsText ? `${parts.authorsText}.` : '',
        parts.yearText ? `${parts.yearText}.` : '',
        parts.titleText ? `${parts.titleText}.` : '',
        parts.venueText ? `${parts.venueText}.` : '',
        parts.doiText,
      ]
        .filter(Boolean)
        .join(' ')}`;
      const fullLines = wrapTextToLines(fullStr, contentW - 8, 8.8, fontOption.pdfBody);
      units.push({
        sectionKey: 'publications',
        sectionTitle: 'SELECTED PUBLICATIONS',
        block: {
          kind: 'publication-entry',
          index: idx + 1,
          ...parts,
          fullLines,
        },
        height: fullLines.length * 12.2 + 8,
      });
    });

    // Check if Education & Activities can fit cleanly in Image 2's 2-column split with vertical divider
    const splitColW = (contentW - 28) / 2;
    const splitLeftItems = education.map((edu) => ({
      title: [edu.level, edu.degree, edu.major].filter(Boolean).join(' · ') || 'Academic Degree',
      subtitle: [edu.institution, edu.status].filter(Boolean).join(' · '),
      period: [edu.startYear, edu.endYear || 'Present'].filter(Boolean).join(' – '),
    }));
    const splitRightItems = activities.map((act) => ({
      title: act.eventName,
      subtitle: [act.role, act.type, act.organizer].filter(Boolean).join(' · '),
      period: [
        act.startDate,
        act.endDate && act.endDate !== act.startDate ? act.endDate : '',
      ]
        .filter(Boolean)
        .join(' – '),
    }));

    const calcSplitColH = (items: typeof splitLeftItems) => {
      let h = 24;
      for (const it of items) {
        const tLines = wrapTextToLines(it.title, splitColW, 8.8, fontOption.pdfBody, 'bold');
        const sLines = wrapTextToLines(it.subtitle, splitColW, 8.2, fontOption.pdfBody);
        h += tLines.length * 11.5 + sLines.length * 10.5 + (it.period ? 10.5 : 0) + 8;
      }
      return h;
    };

    const canUseSplitFooter =
      (splitLeftItems.length > 0 || splitRightItems.length > 0) &&
      splitLeftItems.length > 0 &&
      splitRightItems.length > 0 &&
      Math.max(calcSplitColH(splitLeftItems), calcSplitColH(splitRightItems)) <= 280;

    if (!canUseSplitFooter) {
      for (const edu of education) {
        const period = [edu.startYear, edu.endYear || 'Present'].filter(Boolean).join(' – ');
        const degreeLine =
          [edu.level, edu.degree, edu.major].filter(Boolean).join(' · ') || 'Academic Degree';
        const instLine = [edu.institution, edu.status].filter(Boolean).join(' · ');
        const dLines = wrapTextToLines(degreeLine, contentW - 90, 9.3, fontOption.pdfBody, 'bold');
        const iLines = wrapTextToLines(instLine, contentW, 8.6, fontOption.pdfBody);
        units.push({
          sectionKey: 'education',
          sectionTitle: 'EDUCATION & CERTIFICATIONS',
          block: { kind: 'education-entry', degreeLine, institutionLine: instLine, period },
          height: dLines.length * 12 + iLines.length * 11 + 9,
        });
      }

      for (const act of activities) {
        const period = [
          act.startDate,
          act.endDate && act.endDate !== act.startDate ? act.endDate : '',
        ]
          .filter(Boolean)
          .join(' – ');
        const titleLines = wrapTextToLines(
          act.eventName,
          contentW - 90,
          9.2,
          fontOption.pdfBody,
          'bold'
        );
        const metaLine = [act.role, act.type, act.level, act.organizer, act.location]
          .filter(Boolean)
          .join(' · ');
        const metaLines = wrapTextToLines(metaLine, contentW, 8.5, fontOption.pdfBody);
        const cleanDesc = stripRichText(act.description);
        const descLines = cleanDesc
          ? wrapTextToLines(cleanDesc, contentW, 8.5, fontOption.pdfBody)
          : [];
        units.push({
          sectionKey: 'activities',
          sectionTitle: 'ACTIVITIES & ENGAGEMENTS',
          block: {
            kind: 'activity-entry',
            eventName: act.eventName,
            metaLine,
            period,
            descriptionLines: descLines,
            description: cleanDesc,
          },
          height:
            titleLines.length * 12 +
            metaLines.length * 11 +
            (descLines.length > 0 ? 3 + descLines.length * 11.5 : 0) +
            10,
        });
      }
    }

    const pages: CVRenderedPage[] = [];
    const headerH = 28;

    const createAcademicPage = (pageNum: number): CVRenderedPage => {
      const isFirst = pageNum === 1;
      const topStart = isFirst ? 36 + heroH + 14 : 62;
      return {
        pageNumber: pageNum,
        totalPages: 1,
        template,
        header: isFirst
          ? {
              kind: 'academic-hero',
              fullName: displayName,
              subtitle: roleAffiliation,
              contactLines,
              academicIds: identity.academicIds,
              photoUrl: identity.photoUrl,
              includePhoto: hasPhoto,
              bannerHeight: heroH,
              personalInfoRows: [],
            }
          : {
              kind: 'continuation',
              fullName: displayName,
              subtitle: roleAffiliation,
              contactLines: [],
              academicIds: [],
              photoUrl: '',
              includePhoto: false,
              bannerHeight: 46,
              personalInfoRows: [],
            },
        mainArea: {
          x: marginX,
          y: topStart,
          width: contentW,
          blocks: [],
        },
      };
    };

    let currentPage = createAcademicPage(1);
    let cursorY = currentPage.mainArea.y;
    let lastSectionKey: string | null = null;
    let sectionIndex = 0;

    for (const unit of units) {
      const needHeader = unit.sectionKey !== lastSectionKey;
      const neededH = (needHeader ? headerH : 0) + unit.height;

      if (cursorY + neededH > bottomLimit && currentPage.mainArea.blocks.length > 0) {
        pages.push(currentPage);
        currentPage = createAcademicPage(pages.length + 1);
        cursorY = currentPage.mainArea.y;
        lastSectionKey = null;
      }

      const emitHeader = unit.sectionKey !== lastSectionKey;
      if (emitHeader) {
        currentPage.mainArea.blocks.push({
          kind: 'section-header',
          sectionKey: unit.sectionKey,
          title: unit.sectionTitle,
          style: 'academic',
          hasRuleAbove: sectionIndex > 0,
          y: cursorY,
          height: headerH,
        });
        cursorY += headerH;
        lastSectionKey = unit.sectionKey;
        sectionIndex += 1;
      }

      currentPage.mainArea.blocks.push({
        ...unit.block,
        y: cursorY,
        height: unit.height,
      });
      cursorY += unit.height;
    }

    if (canUseSplitFooter) {
      const splitH = Math.max(calcSplitColH(splitLeftItems), calcSplitColH(splitRightItems)) + 16;
      if (cursorY + splitH > bottomLimit && currentPage.mainArea.blocks.length > 0) {
        pages.push(currentPage);
        currentPage = createAcademicPage(pages.length + 1);
        cursorY = currentPage.mainArea.y;
      }
      currentPage.mainArea.blocks.push({
        kind: 'academic-split',
        leftTitle: 'EDUCATION & CERTIFICATIONS',
        rightTitle: 'ACTIVITIES & ENGAGEMENTS',
        leftItems: splitLeftItems,
        rightItems: splitRightItems,
        height: splitH,
        y: cursorY,
      });
    }

    pages.push(currentPage);
    pages.forEach((p, idx) => {
      p.pageNumber = idx + 1;
      p.totalPages = pages.length;
    });

    return { template, fontOption, colorTheme, pages };
  }

  // =========================================================================
  // 3. PROFESSIONAL TEMPLATE (File PDF: Formal Centered Headings + Personal Info + Bordered Tables)
  // =========================================================================
  const marginX = 42;
  const contentW = A4_WIDTH_PT - marginX * 2;

  const personalInfoRows: Array<{ label: string; value: string }> = [];
  if (identity.fullName) personalInfoRows.push({ label: 'Name', value: identity.fullName });
  if (identity.jobTitle) personalInfoRows.push({ label: 'Role / Position', value: identity.jobTitle });
  if (identity.affiliation) personalInfoRows.push({ label: 'Workplace', value: identity.affiliation });
  if (identity.address) personalInfoRows.push({ label: 'Address', value: identity.address });
  if (identity.phone) personalInfoRows.push({ label: 'Phone', value: identity.phone });
  if (identity.email) personalInfoRows.push({ label: 'E-mail', value: identity.email });
  if (identity.socialMedia) personalInfoRows.push({ label: 'Website / Social', value: identity.socialMedia });
  if (identity.academicIds.length > 0) {
    personalInfoRows.push({
      label: 'Academic IDs',
      value: identity.academicIds.map((a) => `${a.label}: ${a.value}`).join(' · '),
    });
  }

  const infoValueW = hasPhoto ? contentW - 108 - 102 : contentW - 106;
  let infoTotalH = 0;
  for (const row of personalInfoRows) {
    const valLines = wrapTextToLines(row.value, infoValueW, 9.2, fontOption.pdfBody);
    infoTotalH += Math.max(1, valLines.length) * 12.5 + 3;
  }
  const heroH = 56 + Math.max(hasPhoto ? 118 : 40, infoTotalH + 14);

  const pages: CVRenderedPage[] = [];
  const createProfessionalPage = (pageNum: number): CVRenderedPage => {
    const isFirst = pageNum === 1;
    return {
      pageNumber: pageNum,
      totalPages: 1,
      template,
      header: isFirst
        ? {
            kind: 'professional-hero',
            fullName: displayName,
            subtitle: roleAffiliation,
            contactLines: [],
            academicIds: identity.academicIds,
            photoUrl: identity.photoUrl,
            includePhoto: hasPhoto,
            bannerHeight: heroH,
            personalInfoRows,
          }
        : {
            kind: 'continuation',
            fullName: displayName,
            subtitle: roleAffiliation,
            contactLines: [],
            academicIds: [],
            photoUrl: '',
            includePhoto: false,
            bannerHeight: 46,
            personalInfoRows: [],
          },
      mainArea: {
        x: marginX,
        y: isFirst ? 36 + heroH + 12 : 62,
        width: contentW,
        blocks: [],
      },
    };
  };

  let currentPage = createProfessionalPage(1);
  let cursorY = currentPage.mainArea.y;

  const ensureNewPage = () => {
    pages.push(currentPage);
    currentPage = createProfessionalPage(pages.length + 1);
    cursorY = currentPage.mainArea.y;
  };

  // Optional Professional Statement
  if (professionalStatement.trim()) {
    const titleH = 22;
    const lines = wrapTextToLines(professionalStatement.trim(), contentW, 9.3, fontOption.pdfBody);
    const bodyH = lines.length * 13.2 + 12;
    if (cursorY + titleH + bodyH > bottomLimit && currentPage.mainArea.blocks.length > 0) {
      ensureNewPage();
    }
    currentPage.mainArea.blocks.push({
      kind: 'section-header',
      sectionKey: 'statement',
      title: 'Professional Statement',
      style: 'professional',
      y: cursorY,
      height: titleH,
    });
    cursorY += titleH;
    currentPage.mainArea.blocks.push({
      kind: 'statement',
      lines,
      text: professionalStatement.trim(),
      centered: false,
      y: cursorY,
      height: bodyH,
    });
    cursorY += bodyH;
  }

  // Helper to paginate bordered tables cleanly with repeated headers across page breaks
  const appendPaginatedTable = (
    sectionTitle: string,
    columns: Array<{ label: string; width: number; align?: 'left' | 'center' }>,
    rawRows: Array<{
      cells: Array<{ text: string; subText?: string; bold?: boolean }>;
    }>
  ) => {
    if (rawRows.length === 0) return;

    const sectionTitleH = 22;
    const tableHeaderH = 22;

    const preparedRows = rawRows.map((raw, idx) => {
      let maxLinesH = 0;
      const builtCells = raw.cells.map((cell, cIdx) => {
        const colW = columns[cIdx].width - 12;
        const lines = wrapTextToLines(
          cell.text,
          colW,
          8.8,
          fontOption.pdfBody,
          cell.bold ? 'bold' : 'normal'
        );
        const subLines = cell.subText
          ? wrapTextToLines(cell.subText, colW, 8.2, fontOption.pdfBody)
          : [];
        const cellH =
          lines.length * 11.8 + (subLines.length > 0 ? 2 + subLines.length * 10.8 : 0) + 10;
        if (cellH > maxLinesH) maxLinesH = cellH;
        return {
          lines: lines.length > 0 ? lines : ['—'],
          subLines: subLines.length > 0 ? subLines : undefined,
          bold: cell.bold,
        };
      });
      return {
        cells: builtCells,
        height: Math.max(22, maxLinesH),
        shaded: idx % 2 === 1,
      };
    });

    let rowIdx = 0;
    let isFirstSegment = true;

    while (rowIdx < preparedRows.length) {
      const topHeaderCost = (isFirstSegment ? sectionTitleH : 0) + tableHeaderH;
      const firstRowCost = preparedRows[rowIdx].height;

      if (
        cursorY + topHeaderCost + firstRowCost > bottomLimit &&
        currentPage.mainArea.blocks.length > 0
      ) {
        ensureNewPage();
      }

      const segmentRows: typeof preparedRows = [];
      let segmentHeight = topHeaderCost;

      while (rowIdx < preparedRows.length) {
        const row = preparedRows[rowIdx];
        if (cursorY + segmentHeight + row.height > bottomLimit && segmentRows.length > 0) {
          break;
        }
        segmentRows.push(row);
        segmentHeight += row.height;
        rowIdx += 1;
      }

      currentPage.mainArea.blocks.push({
        kind: 'table-segment',
        sectionTitle: isFirstSegment ? sectionTitle : `${sectionTitle} (Continued)`,
        showSectionTitle: true,
        columns,
        rows: segmentRows,
        y: cursorY,
        height: segmentHeight + 12,
      });

      cursorY += segmentHeight + 12;
      isFirstSegment = false;

      if (rowIdx < preparedRows.length) {
        ensureNewPage();
      }
    }
  };

  // Education Table
  if (education.length > 0) {
    appendPaginatedTable(
      'Education',
      [
        { label: 'Period', width: contentW * 0.19, align: 'left' },
        { label: 'Degree', width: contentW * 0.43, align: 'left' },
        { label: 'Institution', width: contentW * 0.38, align: 'left' },
      ],
      education.map((edu) => ({
        cells: [
          {
            text: [edu.startYear, edu.endYear || 'Present'].filter(Boolean).join('–') || '—',
          },
          {
            text: [edu.level, edu.degree, edu.major].filter(Boolean).join(' · ') || 'Academic Degree',
            subText: edu.status ? `Status: ${edu.status}` : undefined,
          },
          {
            text: edu.institution || '—',
          },
        ],
      }))
    );
  }

  // Professional Experience Table
  if (career.length > 0) {
    appendPaginatedTable(
      'Professional Experience',
      [
        { label: 'Period', width: contentW * 0.19, align: 'left' },
        { label: 'Position', width: contentW * 0.41, align: 'left' },
        { label: 'Institution / Organization', width: contentW * 0.4, align: 'left' },
      ],
      career.map((item) => ({
        cells: [
          {
            text: [item.startDate, item.endDate || 'Present'].filter(Boolean).join('–') || '—',
          },
          {
            text: item.position || 'Position',
            subText: stripRichText(item.description) || undefined,
          },
          {
            text: [item.company, item.type, item.location].filter(Boolean).join(' · ') || '—',
          },
        ],
      }))
    );
  }

  // Selected Publications Table
  if (publications.length > 0) {
    appendPaginatedTable(
      'Selected Publications',
      [
        { label: 'Year', width: contentW * 0.12, align: 'left' },
        { label: 'Title & Authors', width: contentW * 0.54, align: 'left' },
        { label: 'Venue & Indexing', width: contentW * 0.34, align: 'left' },
      ],
      publications.map((pub, idx) => {
        const parts = formatPublicationParts(pub);
        return {
          cells: [
            { text: pub.year || '—' },
            {
              text: `${idx + 1}. ${pub.title}`,
              subText: [parts.authorsText, parts.doiText].filter(Boolean).join(' · ') || undefined,
            },
            {
              text: [pub.publisherName, pub.type].filter(Boolean).join(' · ') || '—',
              subText: [pub.indexing, pub.quartile].filter(Boolean).join(' · ') || undefined,
            },
          ],
        };
      })
    );
  }

  // Academic & Professional Activities Table
  if (activities.length > 0) {
    appendPaginatedTable(
      'Academic & Professional Activities',
      [
        { label: 'Period', width: contentW * 0.19, align: 'left' },
        { label: 'Activity / Event', width: contentW * 0.43, align: 'left' },
        { label: 'Role & Organizer', width: contentW * 0.38, align: 'left' },
      ],
      activities.map((act) => ({
        cells: [
          {
            text:
              [
                act.startDate,
                act.endDate && act.endDate !== act.startDate ? act.endDate : '',
              ]
                .filter(Boolean)
                .join('–') || '—',
          },
          {
            text: act.eventName || '—',
            subText: stripRichText(act.description) || undefined,
          },
          {
            text: [act.role, act.organizer].filter(Boolean).join(' · ') || '—',
            subText: [act.type, act.level, act.location].filter(Boolean).join(' · ') || undefined,
          },
        ],
      }))
    );
  }

  pages.push(currentPage);
  pages.forEach((p, idx) => {
    p.pageNumber = idx + 1;
    p.totalPages = pages.length;
  });

  return { template, fontOption, colorTheme, pages };
};
