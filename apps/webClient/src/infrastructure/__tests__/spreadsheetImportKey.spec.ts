import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { spreadsheetImportKey } from "../spreadsheetImportKey";

const xlsxBytes = (rows: unknown[][]) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Movimientos");
  return XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
};

const BANK_ROWS: unknown[][] = [
  ["Fecha", "Establecimiento/concepto", "Estado", "Importe"],
  ["30/11/2026", "DIA 7814", "Resto", 19.84],
  ["21/11/2026", "HM ES0113", "Resto", 67.24],
];

describe("spreadsheet import idempotency key", () => {
  it("gives the same key every time the same file is uploaded", async () => {
    const bytes = xlsxBytes(BANK_ROWS);
    const first = await spreadsheetImportKey(new File([bytes], "extracto.xlsx"));
    const second = await spreadsheetImportKey(new File([bytes], "extracto.xlsx"));

    expect(second).toBe(first);
  });

  it("keeps the key equal for an ArrayBuffer and a Blob of the same bytes", async () => {
    const bytes = xlsxBytes(BANK_ROWS);
    const fromBuffer = await spreadsheetImportKey(bytes);
    const fromBlob = await spreadsheetImportKey(new Blob([bytes]));

    expect(fromBlob).toBe(fromBuffer);
  });

  it("separates a different file from the original", async () => {
    const original = await spreadsheetImportKey(xlsxBytes(BANK_ROWS));
    const other = await spreadsheetImportKey(
      xlsxBytes([...BANK_ROWS, ["22/11/2026", "FRUTERIA ANA", "Resto", 6.25]]),
    );

    expect(other).not.toBe(original);
  });

  it("derives the key from the bytes alone, so the account currency cannot split it", async () => {
    // The API's import payload carries no currency: the same file is the same
    // import whatever currency the account is displayed in.
    const key = await spreadsheetImportKey(xlsxBytes(BANK_ROWS));

    expect(key).not.toMatch(/-EUR|-USD|-COP/);
    expect(key).toMatch(/^[a-f0-9]{64}$/);
  });

  it("stays within the key format the API accepts", async () => {
    const key = await spreadsheetImportKey(xlsxBytes(BANK_ROWS));

    // `POST /transactions/import` rejects anything outside this shape.
    expect(key).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
  });
});
