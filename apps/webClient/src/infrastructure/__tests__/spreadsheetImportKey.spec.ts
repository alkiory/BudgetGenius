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
    const first = await spreadsheetImportKey(new File([bytes], "extracto.xlsx"), "EUR");
    const second = await spreadsheetImportKey(new File([bytes], "extracto.xlsx"), "EUR");

    expect(second).toBe(first);
  });

  it("keeps the key equal for an ArrayBuffer and a Blob of the same bytes", async () => {
    const bytes = xlsxBytes(BANK_ROWS);
    const fromBuffer = await spreadsheetImportKey(bytes, "EUR");
    const fromBlob = await spreadsheetImportKey(new Blob([bytes]), "EUR");

    expect(fromBlob).toBe(fromBuffer);
  });

  it("separates a different file from the original", async () => {
    const original = await spreadsheetImportKey(xlsxBytes(BANK_ROWS), "EUR");
    const other = await spreadsheetImportKey(
      xlsxBytes([...BANK_ROWS, ["22/11/2026", "FRUTERIA ANA", "Resto", 6.25]]),
      "EUR",
    );

    expect(other).not.toBe(original);
  });

  it("treats the same file imported in another currency as a new import", async () => {
    const bytes = xlsxBytes(BANK_ROWS);

    expect(await spreadsheetImportKey(bytes, "USD")).not.toBe(
      await spreadsheetImportKey(bytes, "EUR"),
    );
  });

  it("stays within the key format the API accepts", async () => {
    const key = await spreadsheetImportKey(xlsxBytes(BANK_ROWS), "EUR");

    // `POST /transactions/import` rejects anything outside this shape.
    expect(key).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
  });
});
