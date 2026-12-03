import * as XLSX from 'xlsx';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  CurrencySummaryCard,
  FinanceLedgerRow,
  formatCurrencyAmount,
  formatNumericForInput,
  formatShortDisplayDate,
} from './researchHelpers';

const WATERMARK_TEXT = 'Xeenaps | Smart Personal Learning Platform';

const toPdfSafeAscii = (input: string): string =>
  (input || '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const triggerBlobDownload = (blob: Blob, filename: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const makeExportSlug = (projectLabel: string): string =>
  (projectLabel || 'research')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'research';

export const exportFinanceToXls = (
  projectLabel: string,
  currencySummaries: CurrencySummaryCard[],
  filteredRows: FinanceLedgerRow[]
): void => {
  const wb = XLSX.utils.book_new();
  const generatedAt = new Date().toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  // Sheet 1: Ledger Summary
  const summaryRows: Array<Array<string | number>> = [
    [WATERMARK_TEXT],
    [`Research Finance Summary - ${projectLabel || 'Research Project'}`],
    [`Generated on: ${generatedAt}`],
    [],
    [
      'Ledger Currency',
      'Entries Count',
      'Total Credit (Formatted)',
      'Total Debit (Formatted)',
      'Net Balance (Formatted)',
      'Total Credit (Numeric)',
      'Total Debit (Numeric)',
      'Net Balance (Numeric)',
    ],
    ...currencySummaries.map((s) => [
      s.currency,
      s.transactionCount,
      formatCurrencyAmount(s.totalCredit, s.currency),
      formatCurrencyAmount(s.totalDebit, s.currency),
      formatCurrencyAmount(s.netBalance, s.currency),
      s.totalCredit,
      s.totalDebit,
      s.netBalance,
    ]),
    [],
    ['Watermarked by:', WATERMARK_TEXT],
  ];

  const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
  summarySheet['!cols'] = [
    { wch: 18 },
    { wch: 14 },
    { wch: 24 },
    { wch: 24 },
    { wch: 24 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Ledger Summary');

  // Sheet 2: Chronological Ledger Rows
  const orderedRows = [...filteredRows].reverse();
  const ledgerSheetData: Array<Array<string | number>> = [
    [WATERMARK_TEXT],
    [`Research Finance Ledger - ${projectLabel || 'Research Project'}`],
    [`Generated on: ${generatedAt}`, '', '', `Total Rows: ${orderedRows.length}`],
    [],
    [
      'Date',
      'Ledger Currency',
      'Category',
      'Description',
      'Credit (Formatted)',
      'Debit (Formatted)',
      'Running Balance (Formatted)',
      'Credit (Numeric)',
      'Debit (Numeric)',
      'Balance (Numeric)',
      'Transaction Currency',
      'Exchange Rate',
      'Original Amount',
    ],
    ...orderedRows.map((r) => {
      const fxCurr = (r.reportingCurrency || r.normalizedCurrency || '').trim().toUpperCase();
      const hasFx =
        Boolean(r.exchangeRate && Number(r.exchangeRate) > 0) &&
        Boolean(fxCurr) &&
        fxCurr !== r.normalizedCurrency;
      const ledgerAmt = Number(r.credit) > 0 ? Number(r.credit) : Number(r.debit);
      const origAmt =
        hasFx && r.exchangeRate
          ? Number((ledgerAmt / Number(r.exchangeRate)).toFixed(4))
          : ledgerAmt;

      return [
        (r.date || r.createdAt || '').slice(0, 10),
        r.normalizedCurrency,
        r.category || 'Other',
        r.description || '-',
        r.credit > 0 ? formatCurrencyAmount(r.credit, r.normalizedCurrency) : '-',
        r.debit > 0 ? formatCurrencyAmount(r.debit, r.normalizedCurrency) : '-',
        formatCurrencyAmount(r.computedBalance, r.normalizedCurrency),
        Number(r.credit || 0),
        Number(r.debit || 0),
        Number(r.computedBalance || 0),
        fxCurr,
        hasFx && r.exchangeRate ? formatNumericForInput(Number(r.exchangeRate)) : '-',
        formatCurrencyAmount(origAmt, fxCurr || r.normalizedCurrency),
      ];
    }),
    [],
    ['Watermarked by:', WATERMARK_TEXT],
  ];

  const ledgerSheet = XLSX.utils.aoa_to_sheet(ledgerSheetData);
  ledgerSheet['!cols'] = [
    { wch: 13 },
    { wch: 16 },
    { wch: 18 },
    { wch: 42 },
    { wch: 22 },
    { wch: 22 },
    { wch: 24 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, ledgerSheet, 'Finance Ledger');

  const binaryBuffer = XLSX.write(wb, {
    bookType: 'biff8',
    type: 'array',
  }) as ArrayBuffer;

  const blob = new Blob([binaryBuffer], {
    type: 'application/vnd.ms-excel',
  });
  triggerBlobDownload(blob, `${makeExportSlug(projectLabel)}-finance-ledger.xls`);
};

const wrapTextLines = (
  text: string,
  font: any,
  fontSize: number,
  maxWidth: number
): string[] => {
  const safe = toPdfSafeAscii(text);
  if (!safe) return ['-'];
  const words = safe.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word;
      } else {
        let chunk = '';
        for (const ch of word) {
          const nextChunk = chunk + ch;
          if (font.widthOfTextAtSize(nextChunk, fontSize) <= maxWidth) {
            chunk = nextChunk;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['-'];
};

export const exportFinanceToPdf = async (
  projectLabel: string,
  currencySummaries: CurrencySummaryCard[],
  filteredRows: FinanceLedgerRow[]
): Promise<void> => {
  const pdfDoc = await PDFDocument.create();
  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // A4 Landscape
  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;
  const bottomSafeY = 48;

  const primaryNavy = rgb(0.0, 0.29, 0.455); // #004A74
  const darkSlate = rgb(0.118, 0.161, 0.231);
  const mutedSlate = rgb(0.392, 0.455, 0.545);
  const borderGray = rgb(0.85, 0.88, 0.92);
  const softFill = rgb(0.965, 0.975, 0.99);
  const emeraldColor = rgb(0.016, 0.471, 0.341);
  const roseColor = rgb(0.882, 0.114, 0.282);
  const watermarkTint = rgb(0.91, 0.93, 0.95);

  const generatedAt = toPdfSafeAscii(
    new Date().toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  );

  const pages: Array<ReturnType<PDFDocument['addPage']>> = [];

  const drawWatermarkStamp = (page: ReturnType<PDFDocument['addPage']>) => {
    page.drawText(WATERMARK_TEXT, {
      x: 165,
      y: 195,
      size: 28,
      font: boldFont,
      color: watermarkTint,
      rotate: degrees(24),
    });
  };

  const drawTableHeader = (
    page: ReturnType<PDFDocument['addPage']>,
    topY: number
  ): number => {
    const headerH = 22;
    page.drawRectangle({
      x: marginX,
      y: topY - headerH,
      width: contentWidth,
      height: headerH,
      color: primaryNavy,
    });

    const cols = [
      { label: 'Date', x: marginX + 8, align: 'left' as const },
      { label: 'Description & Details', x: marginX + 86, align: 'left' as const },
      { label: 'Category', x: marginX + 356, align: 'left' as const },
      { label: 'Ledger', x: marginX + 448, align: 'left' as const },
      { label: 'Credit', x: marginX + 575, align: 'right' as const },
      { label: 'Debit', x: marginX + 670, align: 'right' as const },
      { label: 'Balance', x: marginX + contentWidth - 8, align: 'right' as const },
    ];

    for (const col of cols) {
      const w = boldFont.widthOfTextAtSize(col.label, 8.5);
      const drawX = col.align === 'right' ? col.x - w : col.x;
      page.drawText(col.label, {
        x: drawX,
        y: topY - 14.5,
        size: 8.5,
        font: boldFont,
        color: rgb(1, 1, 1),
      });
    }

    return topY - headerH;
  };

  const createReportPage = (isContinuation: boolean) => {
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    pages.push(page);
    drawWatermarkStamp(page);

    let cursorY = pageHeight - 36;

    // Header Title Row
    page.drawText(WATERMARK_TEXT, {
      x: marginX,
      y: cursorY,
      size: 8.5,
      font: boldFont,
      color: mutedSlate,
    });

    const rightGenWidth = regularFont.widthOfTextAtSize(`Generated: ${generatedAt}`, 8);
    page.drawText(`Generated: ${generatedAt}`, {
      x: pageWidth - marginX - rightGenWidth,
      y: cursorY,
      size: 8,
      font: regularFont,
      color: mutedSlate,
    });

    cursorY -= 18;
    const titleText = toPdfSafeAscii(
      isContinuation
        ? `Research Finance Ledger (Continued) - ${projectLabel || 'Research Project'}`
        : `Research Finance Ledger Report - ${projectLabel || 'Research Project'}`
    );
    page.drawText(titleText, {
      x: marginX,
      y: cursorY,
      size: 15,
      font: boldFont,
      color: primaryNavy,
    });

    cursorY -= 10;
    page.drawLine({
      start: { x: marginX, y: cursorY },
      end: { x: pageWidth - marginX, y: cursorY },
      thickness: 1,
      color: borderGray,
    });

    cursorY -= 14;
    return { page, cursorY };
  };

  let { page, cursorY } = createReportPage(false);

  // Per-currency Summary Cards on Page 1
  if (currencySummaries.length > 0) {
    const cardGap = 10;
    const cardsPerRow = Math.min(3, currencySummaries.length);
    const cardW = (contentWidth - cardGap * (cardsPerRow - 1)) / cardsPerRow;
    const cardH = 56;

    for (let i = 0; i < currencySummaries.length; i += cardsPerRow) {
      const rowSlice = currencySummaries.slice(i, i + cardsPerRow);
      if (cursorY - cardH < bottomSafeY + 60) {
        ({ page, cursorY } = createReportPage(true));
      }

      rowSlice.forEach((summary, idx) => {
        const cardX = marginX + idx * (cardW + cardGap);
        const cardY = cursorY - cardH;
        page.drawRectangle({
          x: cardX,
          y: cardY,
          width: cardW,
          height: cardH,
          color: softFill,
          borderColor: borderGray,
          borderWidth: 1,
        });

        page.drawText(`${summary.currency} Ledger`, {
          x: cardX + 10,
          y: cursorY - 15,
          size: 10,
          font: boldFont,
          color: primaryNavy,
        });

        const countLabel = `${summary.transactionCount} ${
          summary.transactionCount === 1 ? 'entry' : 'entries'
        }`;
        const countW = regularFont.widthOfTextAtSize(countLabel, 8);
        page.drawText(countLabel, {
          x: cardX + cardW - 10 - countW,
          y: cursorY - 15,
          size: 8,
          font: regularFont,
          color: mutedSlate,
        });

        const colSpan = cardW / 3;
        const stats = [
          {
            label: 'Credit',
            val: formatCurrencyAmount(summary.totalCredit, summary.currency),
            color: emeraldColor,
          },
          {
            label: 'Debit',
            val: formatCurrencyAmount(summary.totalDebit, summary.currency),
            color: roseColor,
          },
          {
            label: 'Balance',
            val: formatCurrencyAmount(summary.netBalance, summary.currency),
            color: summary.netBalance < 0 ? roseColor : primaryNavy,
          },
        ];

        stats.forEach((st, sIdx) => {
          const sx = cardX + 10 + sIdx * colSpan;
          page.drawText(st.label, {
            x: sx,
            y: cursorY - 31,
            size: 7.5,
            font: regularFont,
            color: mutedSlate,
          });
          page.drawText(toPdfSafeAscii(st.val), {
            x: sx,
            y: cursorY - 44,
            size: 8.5,
            font: boldFont,
            color: st.color,
          });
        });
      });

      cursorY -= cardH + 12;
    }
  }

  // Transaction Ledger Table
  cursorY = drawTableHeader(page, cursorY);

  const orderedRows = [...filteredRows].reverse();
  const descMaxWidth = 258;
  const catMaxWidth = 84;

  orderedRows.forEach((row, rowIdx) => {
    const fxCurr = (row.reportingCurrency || '').trim().toUpperCase();
    const hasCrossCurrency =
      Boolean(row.exchangeRate && Number(row.exchangeRate) > 0) &&
      Boolean(fxCurr) &&
      fxCurr !== row.normalizedCurrency;
    const ledgerAmt = Number(row.credit) > 0 ? Number(row.credit) : Number(row.debit);
    const origTxAmt =
      hasCrossCurrency && row.exchangeRate
        ? Number((ledgerAmt / Number(row.exchangeRate)).toFixed(4))
        : null;

    const descLines = wrapTextLines(row.description || '-', boldFont, 8.5, descMaxWidth);
    const fxDetailText =
      hasCrossCurrency && origTxAmt !== null && row.exchangeRate
        ? `Original: ${formatCurrencyAmount(origTxAmt, fxCurr)} | Rate: 1 ${fxCurr} = ${formatNumericForInput(Number(row.exchangeRate))} ${row.normalizedCurrency}`
        : '';
    const fxLines = fxDetailText
      ? wrapTextLines(fxDetailText, regularFont, 7.5, descMaxWidth)
      : [];
    const catLines = wrapTextLines(row.category || 'Other', regularFont, 8, catMaxWidth);

    const lineCount = Math.max(1, descLines.length + fxLines.length, catLines.length);
    const rowHeight = Math.max(24, lineCount * 11 + 10);

    if (cursorY - rowHeight < bottomSafeY) {
      ({ page, cursorY } = createReportPage(true));
      cursorY = drawTableHeader(page, cursorY);
    }

    const rowBottomY = cursorY - rowHeight;
    if (rowIdx % 2 === 1) {
      page.drawRectangle({
        x: marginX,
        y: rowBottomY,
        width: contentWidth,
        height: rowHeight,
        color: softFill,
      });
    }

    page.drawLine({
      start: { x: marginX, y: rowBottomY },
      end: { x: pageWidth - marginX, y: rowBottomY },
      thickness: 0.5,
      color: borderGray,
    });

    const firstLineY = cursorY - 13;

    // Date
    page.drawText(toPdfSafeAscii(formatShortDisplayDate(row.date || row.createdAt)), {
      x: marginX + 8,
      y: firstLineY,
      size: 8,
      font: regularFont,
      color: mutedSlate,
    });

    // Description + Optional FX Metadata
    let textCursorY = firstLineY;
    descLines.forEach((line) => {
      page.drawText(line, {
        x: marginX + 86,
        y: textCursorY,
        size: 8.5,
        font: boldFont,
        color: darkSlate,
      });
      textCursorY -= 11;
    });
    fxLines.forEach((line) => {
      page.drawText(line, {
        x: marginX + 86,
        y: textCursorY,
        size: 7.5,
        font: regularFont,
        color: primaryNavy,
      });
      textCursorY -= 10.5;
    });

    // Category
    catLines.forEach((line, idx) => {
      page.drawText(line, {
        x: marginX + 356,
        y: firstLineY - idx * 10.5,
        size: 8,
        font: regularFont,
        color: mutedSlate,
      });
    });

    // Ledger Currency
    page.drawText(toPdfSafeAscii(row.normalizedCurrency), {
      x: marginX + 448,
      y: firstLineY,
      size: 8.5,
      font: boldFont,
      color: darkSlate,
    });

    // Credit
    const creditStr =
      row.credit > 0
        ? toPdfSafeAscii(formatCurrencyAmount(row.credit, row.normalizedCurrency))
        : '-';
    const creditW = boldFont.widthOfTextAtSize(creditStr, 8.5);
    page.drawText(creditStr, {
      x: marginX + 575 - creditW,
      y: firstLineY,
      size: 8.5,
      font: row.credit > 0 ? boldFont : regularFont,
      color: row.credit > 0 ? emeraldColor : mutedSlate,
    });

    // Debit
    const debitStr =
      row.debit > 0
        ? toPdfSafeAscii(formatCurrencyAmount(row.debit, row.normalizedCurrency))
        : '-';
    const debitW = boldFont.widthOfTextAtSize(debitStr, 8.5);
    page.drawText(debitStr, {
      x: marginX + 670 - debitW,
      y: firstLineY,
      size: 8.5,
      font: row.debit > 0 ? boldFont : regularFont,
      color: row.debit > 0 ? roseColor : mutedSlate,
    });

    // Balance
    const balStr = toPdfSafeAscii(
      formatCurrencyAmount(row.computedBalance, row.normalizedCurrency)
    );
    const balW = boldFont.widthOfTextAtSize(balStr, 8.5);
    page.drawText(balStr, {
      x: marginX + contentWidth - 8 - balW,
      y: firstLineY,
      size: 8.5,
      font: boldFont,
      color: row.computedBalance < 0 ? roseColor : primaryNavy,
    });

    cursorY = rowBottomY;
  });

  // Footer Watermark & Page Numbers on every page
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: marginX, y: 34 },
      end: { x: pageWidth - marginX, y: 34 },
      thickness: 0.6,
      color: borderGray,
    });

    p.drawText(WATERMARK_TEXT, {
      x: marginX,
      y: 20,
      size: 8,
      font: boldFont,
      color: mutedSlate,
    });

    const pageStr = `Page ${idx + 1} of ${totalPages}`;
    const pageW = regularFont.widthOfTextAtSize(pageStr, 8);
    p.drawText(pageStr, {
      x: pageWidth - marginX - pageW,
      y: 20,
      size: 8,
      font: regularFont,
      color: mutedSlate,
    });
  });

  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerBlobDownload(blob, `${makeExportSlug(projectLabel)}-finance-ledger.pdf`);
};
