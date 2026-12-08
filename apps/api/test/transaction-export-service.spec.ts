import { Test } from '@nestjs/testing';
import { TransactionExportService } from '@application/dashboard/services/transaction-export.service';
import { TransactionService } from '@application/dashboard/services/transaction.service';
import { UserSettingsService } from '@application/user/user-settings.service';
import ExcelJS = require('exceljs');
import { inflateSync } from 'zlib';

const USER_ID = 7;

const rows = [
  {
    id: 2,
    date: '2026-12-02',
    description: 'Coffee',
    category: 'Dining',
    amount: -4.5,
    owner: { userId: USER_ID, name: 'Alkiory Smith' },
  },
  {
    id: 1,
    date: '2026-12-01',
    description: 'Payroll',
    category: 'Salary',
    amount: 2400,
    owner: { userId: 9, name: 'Ada Lovelace' },
  },
];

/**
 * The text lines of the PDF, decompressed.
 *
 * PDFKit writes each line as hex chunks interleaved with kerning numbers
 * (`[<4d79> 20 <...>] TJ`), so the chunks are decoded and the numbers dropped
 * to recover whole words.
 */
function pdfText(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const streams: string[] = [];
  let index = raw.indexOf('stream');
  while (index !== -1) {
    let start = index + 'stream'.length;
    if (raw[start] === '\r') start += 1;
    if (raw[start] === '\n') start += 1;
    const end = raw.indexOf('endstream', start);
    if (end === -1) break;
    try {
      streams.push(inflateSync(buffer.subarray(start, end)).toString('latin1'));
    } catch {
      streams.push(raw.slice(start, end));
    }
    index = raw.indexOf('stream', end + 'endstream'.length);
  }

  const lines: string[] = [];
  for (const stream of streams) {
    const show = /\[([^\]]*)\]\s*TJ/g;
    let match: RegExpExecArray | null;
    while ((match = show.exec(stream)) !== null) {
      lines.push(
        match[1]
          .replace(/<([0-9a-fA-F]+)>/g, (_chunk, hex: string) =>
            Buffer.from(hex, 'hex').toString('latin1'),
          )
          .replace(/-?\d+(\.\d+)?/g, ''),
      );
    }
  }
  return lines.join('\n');
}

async function setup() {
  const transactionService = {
    getTransactionsForExport: jest.fn().mockResolvedValue(rows),
  };
  const userSettings = {
    getCurrencyForUser: jest.fn().mockResolvedValue('EUR'),
  };

  const moduleRef = await Test.createTestingModule({
    providers: [
      TransactionExportService,
      { provide: TransactionService, useValue: transactionService },
      { provide: UserSettingsService, useValue: userSettings },
    ],
  }).compile();

  return {
    service: moduleRef.get(TransactionExportService),
    transactionService,
    userSettings,
  };
}

describe('TransactionExportService', () => {
  it('forwards the panel filters and builds the filename from the format', async () => {
    const { service, transactionService } = await setup();
    const filters = {
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
      categories: ['Dining'],
      minAmount: -100,
      maxAmount: 0,
    };

    const payload = await service.export(USER_ID, filters, 'excel', 'es-CO');

    expect(transactionService.getTransactionsForExport).toHaveBeenCalledWith(
      USER_ID,
      filters,
      'personal',
    );
    expect(payload.filename).toMatch(/^transactions-\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(payload.contentType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
  });

  it('writes one Excel row per transaction with its amount and owner', async () => {
    const { service } = await setup();

    const payload = await service.export(USER_ID, {}, 'excel', 'es-CO');

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(payload.buffer);
    const sheet = workbook.getWorksheet('Movimientos');

    expect(sheet).toBeDefined();
    expect(sheet.getRow(1).values).toEqual([
      undefined,
      'Fecha',
      'Descripción',
      'Categoría',
      'Miembro',
      'Importe',
    ]);
    expect(sheet.getRow(2).values).toEqual([
      undefined,
      '2026-12-02',
      'Coffee',
      'Dining',
      'Alkiory Smith',
      -4.5,
    ]);
    expect(sheet.getRow(3).getCell(4).value).toBe('Ada Lovelace');
    expect(sheet.getRow(3).getCell(5).value).toBe(2400);
  });

  it('still generates a PDF when no transaction matches the filters', async () => {
    const { service, transactionService } = await setup();
    transactionService.getTransactionsForExport.mockResolvedValue([]);

    const payload = await service.export(
      USER_ID,
      { dateFrom: '2030-01-01' },
      'pdf',
      'es-CO',
    );

    expect(payload.buffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(payload.buffer.length).toBeGreaterThan(0);
    // An undefined `doc.y` used to reach the footer as NaN and leave invalid
    // coordinates in the content stream. Every stream must stay numeric.
    const raw = payload.buffer.toString('latin1');
    let index = raw.indexOf('stream');
    while (index !== -1) {
      let start = index + 'stream'.length;
      if (raw[start] === '\r') start += 1;
      if (raw[start] === '\n') start += 1;
      const end = raw.indexOf('endstream', start);
      if (end === -1) break;
      const content = inflateSync(
        payload.buffer.subarray(start, end),
      ).toString('latin1');
      expect(content).not.toContain('NaN');
      index = raw.indexOf('stream', end + 'endstream'.length);
    }
  });

  it('forwards the family scope and names the shared ledger in the footer', async () => {
    const { service, transactionService } = await setup();

    const payload = await service.export(USER_ID, {}, 'pdf', 'en-US', 'group');

    expect(transactionService.getTransactionsForExport).toHaveBeenCalledWith(
      USER_ID,
      {},
      'group',
    );
    // The footer is the only place the file says where the rows came from; a
    // family download must not claim they are the reader's own movements.
    expect(pdfText(payload.buffer)).toContain('shared');
  });

  it('keeps the personal footer on a personal export', async () => {
    const { service } = await setup();

    const payload = await service.export(USER_ID, {}, 'pdf', 'en-US');

    expect(pdfText(payload.buffer)).not.toContain('shared');
  });

  it('renders a PDF scoped to the user currency', async () => {
    const { service, userSettings } = await setup();

    const payload = await service.export(USER_ID, {}, 'pdf', 'en-US');

    expect(userSettings.getCurrencyForUser).toHaveBeenCalledWith(USER_ID);
    expect(payload.contentType).toBe('application/pdf');
    expect(payload.filename).toMatch(/\.pdf$/);
    expect(payload.buffer.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
