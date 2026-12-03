import { PDFDocument, PDFFont, PDFImage, PDFPage, StandardFonts, rgb } from 'pdf-lib';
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
  A4_HEIGHT_PT,
  A4_WIDTH_PT,
  buildPaginatedCVLayout,
  wrapTextToLines,
} from './cvLayoutEngine';

export interface ExportCVPdfParams {
  documentTitle: string;
  theme: CVTemplateType;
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

const sanitizeFilename = (raw: string): string => {
  return (
    String(raw || 'xeenaps-cv')
      .trim()
      .replace(/[^a-zA-Z0-9_\-\s]/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 64) || 'xeenaps-cv'
  );
};

// Preserve WinAnsi-safe punctuation (en-dash, em-dash, middle dot, Latin-1 accents) while preventing WinAnsi encoding exceptions
const toWinAnsiSafe = (text: string): string => {
  return String(text || '')
    .replace(/\u2018|\u2019/g, "'")
    .replace(/\u201C|\u201D/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014]/g, ' ');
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

const loadImageElement = (src: string): Promise<HTMLImageElement | null> => {
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
};

const normalizeImageBlob = async (blob: Blob): Promise<Blob> => {
  if (blob.type && blob.type.startsWith('image/')) {
    return blob;
  }
  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  let mime = 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    mime = 'image/png';
  } else if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45
  ) {
    mime = 'image/webp';
  } else if (bytes[0] === 0x3c) {
    mime = 'image/svg+xml';
  }
  return new Blob([blob], { type: mime });
};

const fetchImageBlobUrl = async (photoUrl: string): Promise<string | null> => {
  if (!photoUrl) return null;
  if (photoUrl.startsWith('data:') || photoUrl.startsWith('blob:')) return photoUrl;

  try {
    const directRes = await fetch(photoUrl);
    if (directRes.ok) {
      const rawBlob = await directRes.blob();
      if (rawBlob.size > 0) {
        const cleanBlob = await normalizeImageBlob(rawBlob);
        return URL.createObjectURL(cleanBlob);
      }
    }
  } catch {
    // Fallback to server proxy below
  }

  if (/^https?:\/\//i.test(photoUrl)) {
    try {
      const proxyRes = await fetch(
        `/api/download-image?url=${encodeURIComponent(photoUrl)}&inline=1`
      );
      if (proxyRes.ok) {
        const rawBlob = await proxyRes.blob();
        if (rawBlob.size > 0) {
          const cleanBlob = await normalizeImageBlob(rawBlob);
          return URL.createObjectURL(cleanBlob);
        }
      }
    } catch {
      // Ignore proxy errors
    }
  }

  return null;
};

const tryEmbedFormattedPhoto = async (
  pdfDoc: PDFDocument,
  photoUrl: string,
  shape: 'circle-ring' | 'rect',
  targetW: number,
  targetH: number
): Promise<PDFImage | null> => {
  if (!photoUrl) return null;
  const blobUrl = await fetchImageBlobUrl(photoUrl);
  if (!blobUrl) return null;

  try {
    const img = await loadImageElement(blobUrl);
    if (!img || typeof document === 'undefined') return null;

    const scale = 3;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(targetW * scale);
    canvas.height = Math.round(targetH * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const w = canvas.width;
    const h = canvas.height;

    if (shape === 'circle-ring') {
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(w, h) / 2;
      const ringW = 3.5 * scale;

      // White outer ring
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.restore();

      // Inner clipped portrait
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r - ringW, 0, Math.PI * 2);
      ctx.clip();

      const imgRatio = img.width / Math.max(1, img.height);
      const boxRatio = w / h;
      let drawW = w;
      let drawH = h;
      let dx = 0;
      let dy = 0;
      if (imgRatio > boxRatio) {
        drawW = h * imgRatio;
        dx = (w - drawW) / 2;
      } else {
        drawH = w / imgRatio;
        dy = (h - drawH) / 2;
      }
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.restore();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      const imgRatio = img.width / Math.max(1, img.height);
      const boxRatio = w / h;
      let drawW = w;
      let drawH = h;
      let dx = 0;
      let dy = 0;
      if (imgRatio > boxRatio) {
        drawW = h * imgRatio;
        dx = (w - drawW) / 2;
      } else {
        drawH = w / imgRatio;
        dy = (h - drawH) / 2;
      }
      ctx.drawImage(img, dx, dy, drawW, drawH);
    }

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (pngBlob) {
      const bytes = await pngBlob.arrayBuffer();
      return await pdfDoc.embedPng(bytes);
    }

    const fallbackDataUrl = canvas.toDataURL('image/png');
    const base64 = fallbackDataUrl.split(',')[1] || '';
    if (!base64) return null;
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return await pdfDoc.embedPng(bytes);
  } catch {
    return null;
  } finally {
    if (blobUrl.startsWith('blob:') && !photoUrl.startsWith('blob:')) {
      URL.revokeObjectURL(blobUrl);
    }
  }
};

const toPdfY = (topY: number): number => A4_HEIGHT_PT - topY;

export const exportCVToPdf = async (params: ExportCVPdfParams): Promise<void> => {
  const layout = buildPaginatedCVLayout({
    documentTitle: params.documentTitle,
    template: params.theme,
    fontStyle: params.fontStyle,
    colorTheme: params.colorTheme,
    identity: params.identity,
    includePhoto: params.includePhoto,
    professionalStatement: params.professionalStatement,
    education: params.education,
    career: params.career,
    publications: params.publications,
    activities: params.activities,
  });

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(toWinAnsiSafe(params.documentTitle || 'Curriculum Vitae'));

  const helvReg = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helvBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const helvObl = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);
  const timesReg = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const timesBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const timesItal = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

  const headingBold: PDFFont =
    layout.fontOption.pdfHeading === 'times' ? timesBold : helvBold;
  const bodyReg: PDFFont =
    layout.fontOption.pdfBody === 'times' ? timesReg : helvReg;
  const bodyBold: PDFFont =
    layout.fontOption.pdfBody === 'times' ? timesBold : helvBold;
  const bodyItal: PDFFont =
    layout.fontOption.pdfBody === 'times' ? timesItal : helvObl;

  const primaryColor = rgb(...layout.colorTheme.primaryRgb);
  const primaryDarkColor = rgb(...layout.colorTheme.primaryDarkRgb);
  const sidebarBgColor = rgb(...layout.colorTheme.sidebarBgRgb);
  const tintBgColor = rgb(...layout.colorTheme.tintBgRgb);
  const borderColor = rgb(...layout.colorTheme.borderRgb);
  const white = rgb(1, 1, 1);
  const darkInk = rgb(0.09, 0.13, 0.2);
  const bodyInk = rgb(0.2, 0.25, 0.33);
  const mutedInk = rgb(0.39, 0.45, 0.53);
  const ruleInk = rgb(0.45, 0.5, 0.58);

  const embeddedPhoto =
    params.includePhoto && params.identity.photoUrl
      ? await tryEmbedFormattedPhoto(
          pdfDoc,
          params.identity.photoUrl,
          layout.template === CVTemplateType.MODERN ? 'circle-ring' : 'rect',
          layout.template === CVTemplateType.MODERN
            ? 92
            : layout.template === CVTemplateType.ACADEMIC
              ? 60
              : 88,
          layout.template === CVTemplateType.MODERN
            ? 92
            : layout.template === CVTemplateType.ACADEMIC
              ? 72
              : 108
        )
      : null;

  const drawTextLines = (
    page: PDFPage,
    lines: string[],
    opts: {
      x: number;
      topY: number;
      size: number;
      lineHeight: number;
      font: PDFFont;
      color: ReturnType<typeof rgb>;
      alignRightAtX?: number;
      centeredInWidth?: number;
    }
  ) => {
    lines.forEach((line, idx) => {
      const safe = toWinAnsiSafe(line);
      const y = toPdfY(opts.topY + idx * opts.lineHeight + opts.size * 0.82);
      let x = opts.x;
      if (typeof opts.alignRightAtX === 'number') {
        const w = opts.font.widthOfTextAtSize(safe, opts.size);
        x = opts.alignRightAtX - w;
      } else if (typeof opts.centeredInWidth === 'number') {
        const w = opts.font.widthOfTextAtSize(safe, opts.size);
        x = opts.x + (opts.centeredInWidth - w) / 2;
      }
      page.drawText(safe, {
        x,
        y,
        size: opts.size,
        font: opts.font,
        color: opts.color,
      });
    });
  };

  for (const pageModel of layout.pages) {
    const page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
    const { header, modernSidebar, mainArea } = pageModel;

    // -------------------------------------------------------------------
    // A. PAGE HEADER RENDERING
    // -------------------------------------------------------------------
    if (header.kind === 'modern-banner') {
      // Sidebar background full height below banner
      if (modernSidebar) {
        page.drawRectangle({
          x: 0,
          y: 0,
          width: modernSidebar.width,
          height: A4_HEIGHT_PT - header.bannerHeight,
          color: sidebarBgColor,
        });
      }

      // Top dark theme banner
      page.drawRectangle({
        x: 0,
        y: toPdfY(header.bannerHeight),
        width: A4_WIDTH_PT,
        height: header.bannerHeight,
        color: primaryColor,
      });

      // Circular overlapping portrait
      if (embeddedPhoto && header.includePhoto) {
        const photoDiameter = 92;
        const photoX = 52;
        const photoTopY = header.bannerHeight - 48;
        page.drawImage(embeddedPhoto, {
          x: photoX,
          y: toPdfY(photoTopY + photoDiameter),
          width: photoDiameter,
          height: photoDiameter,
        });
      }

      const textX = header.includePhoto && modernSidebar ? modernSidebar.width + 24 : 36;
      const textMaxW = A4_WIDTH_PT - textX - 30;
      const nameUpper = header.fullName.toUpperCase();
      const nameLines = wrapTextToLines(
        nameUpper,
        textMaxW,
        19,
        layout.fontOption.pdfHeading,
        'bold'
      );
      const nameBlockH = nameLines.length * 22;
      const subLines = header.subtitle
        ? wrapTextToLines(header.subtitle, textMaxW, 10, layout.fontOption.pdfBody)
        : [];
      const totalBannerTextH = nameBlockH + (subLines.length > 0 ? 4 + subLines.length * 13 : 0);
      const startTextY = Math.max(22, (header.bannerHeight - totalBannerTextH) / 2);

      drawTextLines(page, nameLines, {
        x: textX,
        topY: startTextY,
        size: 19,
        lineHeight: 22,
        font: headingBold,
        color: white,
      });

      if (subLines.length > 0) {
        drawTextLines(page, subLines, {
          x: textX,
          topY: startTextY + nameBlockH + 4,
          size: 10,
          lineHeight: 13,
          font: bodyReg,
          color: rgb(0.9, 0.93, 0.96),
        });
      }

      // Modern Left Sidebar Sections
      if (modernSidebar) {
        let sY = header.includePhoto ? 170 : header.bannerHeight + 22;
        const padX = 18;
        const sideInnerW = modernSidebar.width - padX * 2;

        for (const sec of modernSidebar.sections) {
          drawTextLines(page, [sec.title], {
            x: padX,
            topY: sY,
            size: 9.8,
            lineHeight: 12,
            font: headingBold,
            color: primaryDarkColor,
          });
          page.drawLine({
            start: { x: padX, y: toPdfY(sY + 14.5) },
            end: { x: modernSidebar.width - padX, y: toPdfY(sY + 14.5) },
            thickness: 0.9,
            color: ruleInk,
          });
          sY += 22;

          for (const entry of sec.entries) {
            if (sec.kind === 'contact') {
              // Subtle solid dot / square marker on left
              page.drawCircle({
                x: padX + 3.5,
                y: toPdfY(sY + 4.5),
                size: 2.2,
                color: primaryColor,
              });
              const lines = wrapTextToLines(
                entry.primary,
                sideInnerW - 14,
                8.2,
                layout.fontOption.pdfBody
              );
              drawTextLines(page, lines, {
                x: padX + 12,
                topY: sY,
                size: 8.2,
                lineHeight: 11,
                font: bodyReg,
                color: bodyInk,
              });
              sY += lines.length * 11 + 6;
            } else if (sec.kind === 'academic-ids') {
              if (entry.secondary) {
                drawTextLines(page, [entry.secondary], {
                  x: padX,
                  topY: sY,
                  size: 7.8,
                  lineHeight: 10,
                  font: bodyBold,
                  color: primaryDarkColor,
                });
                sY += 10.5;
              }
              const valLines = wrapTextToLines(
                entry.primary,
                sideInnerW,
                8.2,
                layout.fontOption.pdfBody
              );
              drawTextLines(page, valLines, {
                x: padX,
                topY: sY,
                size: 8.2,
                lineHeight: 11,
                font: bodyReg,
                color: bodyInk,
              });
              sY += valLines.length * 11 + 6;
            } else {
              // Education in sidebar
              const degLines = wrapTextToLines(
                entry.primary,
                sideInnerW,
                8.3,
                layout.fontOption.pdfBody,
                'bold'
              );
              drawTextLines(page, degLines, {
                x: padX,
                topY: sY,
                size: 8.3,
                lineHeight: 10.5,
                font: bodyBold,
                color: darkInk,
              });
              sY += degLines.length * 10.5 + 1;

              if (entry.secondary) {
                const secLines = wrapTextToLines(
                  entry.secondary,
                  sideInnerW,
                  8,
                  layout.fontOption.pdfBody
                );
                drawTextLines(page, secLines, {
                  x: padX,
                  topY: sY,
                  size: 8,
                  lineHeight: 10,
                  font: bodyReg,
                  color: bodyInk,
                });
                sY += secLines.length * 10 + 1;
              }
              if (entry.period) {
                drawTextLines(page, [entry.period], {
                  x: padX,
                  topY: sY,
                  size: 7.8,
                  lineHeight: 10,
                  font: bodyReg,
                  color: mutedInk,
                });
                sY += 10.5;
              }
              sY += 6;
            }
          }
          sY += 10;
        }
      }
    } else if (header.kind === 'academic-hero') {
      const startY = 36;
      const nameMaxW = embeddedPhoto && header.includePhoto ? mainArea.width - 76 : mainArea.width;
      const nameLines = wrapTextToLines(
        header.fullName,
        nameMaxW,
        21,
        layout.fontOption.pdfHeading,
        'bold'
      );

      if (embeddedPhoto && header.includePhoto) {
        const pW = 58;
        const pH = 70;
        page.drawImage(embeddedPhoto, {
          x: mainArea.x + mainArea.width - pW,
          y: toPdfY(startY + pH),
          width: pW,
          height: pH,
        });
        page.drawRectangle({
          x: mainArea.x + mainArea.width - pW,
          y: toPdfY(startY + pH),
          width: pW,
          height: pH,
          borderWidth: 0.6,
          borderColor,
        });
      }

      drawTextLines(page, nameLines, {
        x: mainArea.x,
        topY: startY,
        size: 21,
        lineHeight: 24,
        font: headingBold,
        color: primaryDarkColor,
      });

      let metaY = startY + nameLines.length * 24 + 4;
      for (const cLine of header.contactLines) {
        const wrapped = wrapTextToLines(cLine, nameMaxW, 8.8, layout.fontOption.pdfBody);
        drawTextLines(page, wrapped, {
          x: mainArea.x,
          topY: metaY,
          size: 8.8,
          lineHeight: 12.5,
          font: bodyReg,
          color: mutedInk,
        });
        metaY += wrapped.length * 12.5;
      }

      const ruleY = startY + header.bannerHeight;
      page.drawLine({
        start: { x: mainArea.x, y: toPdfY(ruleY) },
        end: { x: mainArea.x + mainArea.width, y: toPdfY(ruleY) },
        thickness: 1.3,
        color: primaryColor,
      });
    } else if (header.kind === 'professional-hero') {
      const startY = 34;
      // Centered CURRICULUM VITAE
      drawTextLines(page, ['CURRICULUM VITAE'], {
        x: mainArea.x,
        topY: startY,
        size: 13,
        lineHeight: 16,
        font: headingBold,
        color: primaryDarkColor,
        centeredInWidth: mainArea.width,
      });
      page.drawLine({
        start: { x: mainArea.x, y: toPdfY(startY + 20) },
        end: { x: mainArea.x + mainArea.width, y: toPdfY(startY + 20) },
        thickness: 1.2,
        color: darkInk,
      });

      drawTextLines(page, ['Personal Information'], {
        x: mainArea.x,
        topY: startY + 28,
        size: 10.5,
        lineHeight: 14,
        font: headingBold,
        color: primaryDarkColor,
        centeredInWidth: mainArea.width,
      });

      const infoTopY = startY + 50;
      const hasPhotoBox = Boolean(embeddedPhoto && header.includePhoto);
      if (embeddedPhoto && header.includePhoto) {
        const pW = 88;
        const pH = 108;
        const pX = mainArea.x + 4;
        page.drawImage(embeddedPhoto, {
          x: pX,
          y: toPdfY(infoTopY + pH),
          width: pW,
          height: pH,
        });
        page.drawRectangle({
          x: pX,
          y: toPdfY(infoTopY + pH),
          width: pW,
          height: pH,
          borderWidth: 0.6,
          borderColor: borderColor,
        });
        // Signature bottom underline under photo from PDF reference
        page.drawLine({
          start: { x: mainArea.x, y: toPdfY(infoTopY + pH + 5) },
          end: { x: pX + pW + 6, y: toPdfY(infoTopY + pH + 5) },
          thickness: 0.8,
          color: darkInk,
        });
      }

      const labelX = hasPhotoBox ? mainArea.x + 108 : mainArea.x;
      const colonX = labelX + 94;
      const valX = colonX + 10;
      const valW = mainArea.x + mainArea.width - valX;

      let rY = infoTopY;
      for (const row of header.personalInfoRows) {
        drawTextLines(page, [row.label], {
          x: labelX,
          topY: rY,
          size: 9.2,
          lineHeight: 12.5,
          font: bodyBold,
          color: darkInk,
        });
        drawTextLines(page, [':'], {
          x: colonX,
          topY: rY,
          size: 9.2,
          lineHeight: 12.5,
          font: bodyBold,
          color: darkInk,
        });
        const vLines = wrapTextToLines(row.value, valW, 9.2, layout.fontOption.pdfBody);
        drawTextLines(page, vLines, {
          x: valX,
          topY: rY,
          size: 9.2,
          lineHeight: 12.5,
          font: bodyReg,
          color: darkInk,
        });
        rY += Math.max(1, vLines.length) * 12.5 + 3;
      }
    } else {
      // Continuation page running header
      page.drawRectangle({
        x: 0,
        y: toPdfY(5),
        width: A4_WIDTH_PT,
        height: 5,
        color: primaryColor,
      });
      drawTextLines(page, [`${header.fullName} — Curriculum Vitae`], {
        x: mainArea.x,
        topY: 22,
        size: 8.5,
        lineHeight: 11,
        font: bodyBold,
        color: mutedInk,
      });
      drawTextLines(page, [`Page ${pageModel.pageNumber} of ${pageModel.totalPages}`], {
        x: mainArea.x,
        topY: 22,
        size: 8.5,
        lineHeight: 11,
        font: bodyReg,
        color: mutedInk,
        alignRightAtX: mainArea.x + mainArea.width,
      });
      page.drawLine({
        start: { x: mainArea.x, y: toPdfY(38) },
        end: { x: mainArea.x + mainArea.width, y: toPdfY(38) },
        thickness: 0.7,
        color: borderColor,
      });
    }

    // -------------------------------------------------------------------
    // B. MODERN TIMELINE VERTICAL STEM (drawn behind items)
    // -------------------------------------------------------------------
    if (layout.template === CVTemplateType.MODERN) {
      // Group consecutive blocks per section to draw vertical stem from section header badge
      const blocks = mainArea.blocks;
      let stemX = mainArea.x + 8;
      let sectionTopY: number | null = null;
      let sectionBottomY: number | null = null;

      const flushStem = () => {
        if (sectionTopY !== null && sectionBottomY !== null && sectionBottomY > sectionTopY + 8) {
          page.drawLine({
            start: { x: stemX, y: toPdfY(sectionTopY) },
            end: { x: stemX, y: toPdfY(sectionBottomY) },
            thickness: 0.8,
            color: borderColor,
          });
        }
      };

      for (const blk of blocks) {
        if (blk.kind === 'section-header') {
          flushStem();
          sectionTopY = blk.y + 18;
          sectionBottomY = blk.y + 22;
        } else {
          sectionBottomY = Math.max(sectionBottomY ?? blk.y, blk.y + blk.height - 8);
        }
      }
      flushStem();
    }

    // -------------------------------------------------------------------
    // C. MAIN AREA FLOW BLOCKS
    // -------------------------------------------------------------------
    for (const block of mainArea.blocks) {
      if (block.kind === 'section-header') {
        if (block.style === 'modern') {
          const cx = mainArea.x + 8;
          const cy = block.y + 9;
          // Filled circular icon badge
          page.drawCircle({
            x: cx,
            y: toPdfY(cy),
            size: 8.5,
            color: primaryColor,
          });
          // Crisp minimalist inner white glyph dot/ring
          page.drawCircle({
            x: cx,
            y: toPdfY(cy),
            size: 2.8,
            color: white,
          });

          drawTextLines(page, [block.title], {
            x: mainArea.x + 22,
            topY: block.y + 2.5,
            size: 10.2,
            lineHeight: 13,
            font: headingBold,
            color: primaryDarkColor,
          });

          page.drawLine({
            start: { x: mainArea.x + 22, y: toPdfY(block.y + 19) },
            end: { x: mainArea.x + mainArea.width, y: toPdfY(block.y + 19) },
            thickness: 1.0,
            color: primaryColor,
          });
        } else if (block.style === 'academic') {
          if (block.hasRuleAbove) {
            page.drawLine({
              start: { x: mainArea.x, y: toPdfY(block.y + 2) },
              end: { x: mainArea.x + mainArea.width, y: toPdfY(block.y + 2) },
              thickness: 0.8,
              color: ruleInk,
            });
          }
          drawTextLines(page, [block.title], {
            x: mainArea.x,
            topY: block.y + (block.hasRuleAbove ? 10 : 4),
            size: 9.8,
            lineHeight: 13,
            font: headingBold,
            color: primaryDarkColor,
          });
        } else {
          // Professional centered heading
          drawTextLines(page, [block.title], {
            x: mainArea.x,
            topY: block.y + 2,
            size: 10.5,
            lineHeight: 14,
            font: headingBold,
            color: primaryDarkColor,
            centeredInWidth: mainArea.width,
          });
        }
        continue;
      }

      const contentX =
        layout.template === CVTemplateType.MODERN ? mainArea.x + 20 : mainArea.x;
      const contentW =
        layout.template === CVTemplateType.MODERN ? mainArea.width - 20 : mainArea.width;

      if (block.kind === 'statement') {
        if (layout.template === CVTemplateType.MODERN) {
          page.drawCircle({
            x: mainArea.x + 8,
            y: toPdfY(block.y + 6),
            size: 2.6,
            color: white,
            borderWidth: 1,
            borderColor: primaryColor,
          });
        }
        drawTextLines(page, block.lines, {
          x: contentX,
          topY: block.y,
          size: 9.2,
          lineHeight: 13,
          font: bodyReg,
          color: bodyInk,
        });
        continue;
      }

      if (block.kind === 'credentials-grid') {
        const colW = contentW / 3;
        block.items.forEach((item, idx) => {
          const col = idx % 3;
          const row = Math.floor(idx / 3);
          const ix = contentX + col * colW;
          const iy = block.y + row * 28;
          drawTextLines(page, [item.label], {
            x: ix,
            topY: iy,
            size: 8.2,
            lineHeight: 11,
            font: bodyBold,
            color: primaryDarkColor,
          });
          drawTextLines(page, [item.value], {
            x: ix,
            topY: iy + 11.5,
            size: 8.5,
            lineHeight: 11.5,
            font: bodyReg,
            color: bodyInk,
          });
        });
        continue;
      }

      if (block.kind === 'career-entry') {
        if (layout.template === CVTemplateType.MODERN) {
          page.drawCircle({
            x: mainArea.x + 8,
            y: toPdfY(block.y + 6),
            size: 2.8,
            color: white,
            borderWidth: 1.1,
            borderColor: primaryColor,
          });
        }
        const periodW = block.period
          ? bodyBold.widthOfTextAtSize(toWinAnsiSafe(block.period), 8) + 12
          : 0;
        const companyLines = wrapTextToLines(
          block.company,
          contentW - periodW,
          9.5,
          layout.fontOption.pdfBody,
          'bold'
        );
        drawTextLines(page, companyLines, {
          x: contentX,
          topY: block.y,
          size: 9.5,
          lineHeight: 12.5,
          font: bodyBold,
          color: darkInk,
        });
        if (block.period) {
          drawTextLines(page, [block.period], {
            x: contentX,
            topY: block.y + 1,
            size: 8.2,
            lineHeight: 11,
            font: bodyBold,
            color: mutedInk,
            alignRightAtX: contentX + contentW,
          });
        }
        let curY = block.y + companyLines.length * 12.5;
        const subText = [block.position, block.meta].filter(Boolean).join(' · ');
        const subLines = wrapTextToLines(
          subText,
          contentW,
          8.6,
          layout.fontOption.pdfBody,
          layout.template === CVTemplateType.ACADEMIC ? 'bold' : 'italic'
        );
        drawTextLines(page, subLines, {
          x: contentX,
          topY: curY,
          size: 8.6,
          lineHeight: 11.5,
          font: layout.template === CVTemplateType.ACADEMIC ? bodyBold : bodyItal,
          color: bodyInk,
        });
        curY += subLines.length * 11.5;

        if (block.descriptionLines.length > 0) {
          curY += 2.5;
          drawTextLines(page, block.descriptionLines, {
            x: contentX,
            topY: curY,
            size: 8.6,
            lineHeight: 11.8,
            font: bodyReg,
            color: bodyInk,
          });
        }
        continue;
      }

      if (block.kind === 'education-entry') {
        if (layout.template === CVTemplateType.MODERN) {
          page.drawCircle({
            x: mainArea.x + 8,
            y: toPdfY(block.y + 6),
            size: 2.8,
            color: white,
            borderWidth: 1.1,
            borderColor: primaryColor,
          });
        }
        const periodW = block.period
          ? bodyBold.widthOfTextAtSize(toWinAnsiSafe(block.period), 8) + 12
          : 0;
        const degLines = wrapTextToLines(
          block.degreeLine,
          contentW - periodW,
          9.4,
          layout.fontOption.pdfBody,
          'bold'
        );
        drawTextLines(page, degLines, {
          x: contentX,
          topY: block.y,
          size: 9.4,
          lineHeight: 12.2,
          font: bodyBold,
          color: darkInk,
        });
        if (block.period) {
          drawTextLines(page, [block.period], {
            x: contentX,
            topY: block.y + 1,
            size: 8.2,
            lineHeight: 11,
            font: bodyBold,
            color: mutedInk,
            alignRightAtX: contentX + contentW,
          });
        }
        if (block.institutionLine) {
          const instLines = wrapTextToLines(
            block.institutionLine,
            contentW,
            8.5,
            layout.fontOption.pdfBody
          );
          drawTextLines(page, instLines, {
            x: contentX,
            topY: block.y + degLines.length * 12.2,
            size: 8.5,
            lineHeight: 11.2,
            font: bodyReg,
            color: bodyInk,
          });
        }
        continue;
      }

      if (block.kind === 'publication-entry') {
        if (layout.template === CVTemplateType.MODERN) {
          page.drawCircle({
            x: mainArea.x + 8,
            y: toPdfY(block.y + 6),
            size: 2.6,
            color: white,
            borderWidth: 1,
            borderColor: primaryColor,
          });
        }
        drawTextLines(page, block.fullLines, {
          x: contentX,
          topY: block.y,
          size: 8.8,
          lineHeight: 12.2,
          font: bodyReg,
          color: darkInk,
        });
        continue;
      }

      if (block.kind === 'activity-entry') {
        if (layout.template === CVTemplateType.MODERN) {
          page.drawCircle({
            x: mainArea.x + 8,
            y: toPdfY(block.y + 6),
            size: 2.8,
            color: white,
            borderWidth: 1.1,
            borderColor: primaryColor,
          });
        }
        const periodW = block.period
          ? bodyBold.widthOfTextAtSize(toWinAnsiSafe(block.period), 8) + 12
          : 0;
        const titleLines = wrapTextToLines(
          block.eventName,
          contentW - periodW,
          9.2,
          layout.fontOption.pdfBody,
          'bold'
        );
        drawTextLines(page, titleLines, {
          x: contentX,
          topY: block.y,
          size: 9.2,
          lineHeight: 12,
          font: bodyBold,
          color: darkInk,
        });
        if (block.period) {
          drawTextLines(page, [block.period], {
            x: contentX,
            topY: block.y + 1,
            size: 8.2,
            lineHeight: 11,
            font: bodyBold,
            color: mutedInk,
            alignRightAtX: contentX + contentW,
          });
        }
        let curY = block.y + titleLines.length * 12;
        if (block.metaLine) {
          const metaLines = wrapTextToLines(
            block.metaLine,
            contentW,
            8.4,
            layout.fontOption.pdfBody
          );
          drawTextLines(page, metaLines, {
            x: contentX,
            topY: curY,
            size: 8.4,
            lineHeight: 11,
            font: bodyReg,
            color: mutedInk,
          });
          curY += metaLines.length * 11;
        }
        if (block.descriptionLines.length > 0) {
          curY += 2;
          drawTextLines(page, block.descriptionLines, {
            x: contentX,
            topY: curY,
            size: 8.5,
            lineHeight: 11.5,
            font: bodyReg,
            color: bodyInk,
          });
        }
        continue;
      }

      if (block.kind === 'academic-split') {
        const splitTop = block.y;
        // Top horizontal rule
        page.drawLine({
          start: { x: mainArea.x, y: toPdfY(splitTop + 2) },
          end: { x: mainArea.x + mainArea.width, y: toPdfY(splitTop + 2) },
          thickness: 0.8,
          color: ruleInk,
        });

        const colW = (mainArea.width - 28) / 2;
        const centerLineX = mainArea.x + colW + 14;
        const rightColX = mainArea.x + colW + 28;

        // Vertical divider line
        page.drawLine({
          start: { x: centerLineX, y: toPdfY(splitTop + 10) },
          end: { x: centerLineX, y: toPdfY(splitTop + block.height - 6) },
          thickness: 0.8,
          color: ruleInk,
        });

        const drawSplitCol = (
          title: string,
          items: Array<{ title: string; subtitle: string; period: string }>,
          x: number
        ) => {
          let cy = splitTop + 12;
          drawTextLines(page, [title], {
            x,
            topY: cy,
            size: 9.5,
            lineHeight: 12,
            font: headingBold,
            color: primaryDarkColor,
          });
          cy += 20;
          for (const it of items) {
            const tLines = wrapTextToLines(it.title, colW, 8.8, layout.fontOption.pdfBody, 'bold');
            drawTextLines(page, tLines, {
              x,
              topY: cy,
              size: 8.8,
              lineHeight: 11.5,
              font: bodyBold,
              color: darkInk,
            });
            cy += tLines.length * 11.5;

            if (it.subtitle) {
              const sLines = wrapTextToLines(it.subtitle, colW, 8.2, layout.fontOption.pdfBody);
              drawTextLines(page, sLines, {
                x,
                topY: cy,
                size: 8.2,
                lineHeight: 10.5,
                font: bodyReg,
                color: bodyInk,
              });
              cy += sLines.length * 10.5;
            }
            if (it.period) {
              drawTextLines(page, [it.period], {
                x,
                topY: cy,
                size: 8,
                lineHeight: 10.5,
                font: bodyReg,
                color: mutedInk,
              });
              cy += 10.5;
            }
            cy += 8;
          }
        };

        drawSplitCol(block.leftTitle, block.leftItems, mainArea.x);
        drawSplitCol(block.rightTitle, block.rightItems, rightColX);
        continue;
      }

      if (block.kind === 'table-segment') {
        let tY = block.y;
        if (block.showSectionTitle) {
          drawTextLines(page, [block.sectionTitle], {
            x: mainArea.x,
            topY: tY + 2,
            size: 10.5,
            lineHeight: 14,
            font: headingBold,
            color: primaryDarkColor,
            centeredInWidth: mainArea.width,
          });
          tY += 22;
        }

        const headerH = 22;
        // Draw colored header row
        let colX = mainArea.x;
        for (const col of block.columns) {
          page.drawRectangle({
            x: colX,
            y: toPdfY(tY + headerH),
            width: col.width,
            height: headerH,
            color: primaryColor,
            borderWidth: 0.6,
            borderColor: darkInk,
          });
          drawTextLines(page, [col.label], {
            x: colX,
            topY: tY + 6,
            size: 9,
            lineHeight: 12,
            font: headingBold,
            color: white,
            centeredInWidth: col.width,
          });
          colX += col.width;
        }
        tY += headerH;

        // Draw table rows
        for (const row of block.rows) {
          let cellX = mainArea.x;
          row.cells.forEach((cell, cIdx) => {
            const colW = block.columns[cIdx].width;
            page.drawRectangle({
              x: cellX,
              y: toPdfY(tY + row.height),
              width: colW,
              height: row.height,
              color: row.shaded ? tintBgColor : white,
              borderWidth: 0.6,
              borderColor: darkInk,
            });

            let cY = tY + 5;
            drawTextLines(page, cell.lines, {
              x: cellX + 6,
              topY: cY,
              size: 8.8,
              lineHeight: 11.8,
              font: cell.bold ? bodyBold : bodyReg,
              color: darkInk,
            });
            cY += cell.lines.length * 11.8;

            if (cell.subLines && cell.subLines.length > 0) {
              cY += 2;
              drawTextLines(page, cell.subLines, {
                x: cellX + 6,
                topY: cY,
                size: 8.2,
                lineHeight: 10.8,
                font: bodyReg,
                color: mutedInk,
              });
            }

            cellX += colW;
          });
          tY += row.height;
        }
      }
    }

    // -------------------------------------------------------------------
    // D. SUBTLE PAGE FOOTER
    // -------------------------------------------------------------------
    if (layout.pages.length > 1) {
      const footerLabel = `Page ${pageModel.pageNumber} of ${pageModel.totalPages}`;
      const footerX =
        layout.template === CVTemplateType.MODERN && pageModel.pageNumber === 1 && modernSidebar
          ? mainArea.x
          : 36;
      const footerW =
        layout.template === CVTemplateType.MODERN && pageModel.pageNumber === 1 && modernSidebar
          ? mainArea.width
          : A4_WIDTH_PT - 72;

      drawTextLines(page, [footerLabel], {
        x: footerX,
        topY: A4_HEIGHT_PT - 24,
        size: 8,
        lineHeight: 10,
        font: bodyReg,
        color: mutedInk,
        alignRightAtX: footerX + footerW,
      });
    }
  }

  const pdfBytes = await pdfDoc.save();
  triggerBlobDownload(
    new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' }),
    `${sanitizeFilename(params.documentTitle || params.identity.fullName || 'cv')}.pdf`
  );
};
