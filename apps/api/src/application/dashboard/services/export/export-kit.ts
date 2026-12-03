// Both packages are CommonJS with `export =`; default imports compile to
// `require(...).default`, which does not exist in the Nest runtime.
import ExcelJS = require('exceljs');
import PDFDocument = require('pdfkit');

/**
 * Format the download endpoints understand. Kept in one place so the report
 * export, the transaction export and their controllers cannot drift apart.
 */
export type ExportFormat = 'pdf' | 'excel';

/**
 * Locale set we actively render labels for. Keep this list aligned with
 * `apps/webClient/src/infrastructure/i18n/i18n.ts` `SUPPORTED_LOCALES`.
 * Controllers fall back to `en-US` for anything outside the set, so a
 * download always renders.
 */
export type ExportLocale = 'en-US' | 'es-CO';

export interface ExportPayload {
  filename: string;
  contentType: string;
  buffer: Buffer;
}

/**
 * Coerces the client locale to one we render labels for. Any Spanish variant
 * maps to `es-CO`, matching the client's `es` UI language; everything else
 * falls back to English so a download always renders.
 */
export function resolveExportLocale(input?: string): ExportLocale {
  return (input ?? '').toLowerCase().startsWith('es') ? 'es-CO' : 'en-US';
}

export const EXPORT_CONTENT_TYPE: Record<ExportFormat, string> = {
  pdf: 'application/pdf',
  excel: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/** File extension per format, so filenames stay consistent across exports. */
export const EXPORT_EXTENSION: Record<ExportFormat, string> = {
  pdf: 'pdf',
  excel: 'xlsx',
};

/**
 * Number-locale per currency for the money strings rendered into the PDF.
 * EUR keeps the historical `es-ES` rendering (`1.234,56 €`), while USD / COP
 * follow the same currency → locale mapping the web client uses
 * (`CURRENCY_LOCALE_MAP` in `currencyService.ts`) so the download matches
 * what the user sees on screen. Values are never converted — only the label
 * changes.
 */
const CURRENCY_LOCALES: Record<SupportedCurrency, string> = {
  USD: 'en-US',
  EUR: 'es-ES',
  COP: 'es-CO',
};

/** Currencies the PDF can label; mirrors the user-settings set. */
export type SupportedCurrency = 'USD' | 'EUR' | 'COP';

export function formatMoney(value: number, currency: SupportedCurrency): string {
  // Label-only: the number is never converted, and exports always show two
  // decimals regardless of the currency's usual precision.
  const safe = Number(value) || 0;
  return safe.toLocaleString(CURRENCY_LOCALES[currency] ?? 'es-ES', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Runs a PDFKit document build and resolves once the document is flushed.
 *
 * PDFKit writes to a Node stream; we collect chunks into a Buffer so the
 * controller can return it through Nest's response pipeline.
 *
 * IMPORTANT: `doc.end()` MUST be called even if the render throws
 * synchronously. If a document method (text/roundedRect/addPage) raises, the
 * promise would otherwise neither resolve nor reject — control returns before
 * `doc.end()` runs, no `end`/`error` event fires, and the request hangs. The
 * try/finally guarantees flush.
 */
export function toPdfBuffer(
  render: (doc: PDFKit.PDFDocument) => void,
  options: PDFKit.PDFDocumentOptions = {},
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument(options);
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', (err) => reject(err));

    try {
      render(doc);
    } finally {
      doc.end();
    }
  });
}

/**
 * Phased: simple line-shrink table that fits an A4 width without overflow.
 * Adds a page break whenever the next row would land past the bottom margin.
 */
export function drawPdfTable(
  doc: PDFKit.PDFDocument,
  headers: string[],
  rows: string[][],
  opts: { startX: number; columnWidths: number[] },
): void {
  const rowHeight = 22;
  // `doc.y` can be missing before the document has drawn any text (or after a
  // page change). A NaN here would reach every cell and the footer below, so
  // fall back to the top margin instead of poisoning the coordinates.
  const currentY = Number.isFinite(doc.y) ? doc.y : doc.page.margins.top;
  const startY = currentY + 4;
  let y = startY;

  const drawRow = (cells: string[], isHeader: boolean): void => {
    let cellX = opts.startX;
    cells.forEach((cell, idx) => {
      const width = opts.columnWidths[idx] ?? 80;
      if (isHeader) {
        doc
          .rect(cellX, y, width, rowHeight)
          .fillAndStroke('#f3f4f6', '#e5e7eb');
        doc
          .fillColor('#374151')
          .font('Helvetica-Bold')
          .fontSize(10)
          .text(cell, cellX + 8, y + 6, { width: width - 16, align: 'left' });
      } else {
        doc
          .rect(cellX, y, width, rowHeight)
          .strokeColor('#e5e7eb')
          .lineWidth(0.5)
          .stroke();
        doc
          .fillColor('#111827')
          .font('Helvetica')
          .fontSize(10)
          .text(cell, cellX + 8, y + 6, { width: width - 16, align: 'left' });
      }
      cellX += width;
    });
    y += rowHeight;
  };

  drawRow(headers, true);
  rows.forEach((row) => {
    // Insert a page break if we run out of vertical space.
    // PDFPage exposes its margins as `margins: { top, left, right, bottom }`.
    if (y > doc.page.height - doc.page.margins.bottom - rowHeight) {
      doc.addPage();
      y = doc.page.margins.top;
    }
    drawRow(row, false);
  });

  doc.y = Number.isFinite(y) ? y + 4 : doc.page.margins.top;
}

/** Purple header row shared by every Excel workbook we generate. */
export function styleExcelHeaderRow(row: ExcelJS.Row): void {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF7C3AED' },
  };
  row.alignment = { vertical: 'middle', horizontal: 'left' };
}
