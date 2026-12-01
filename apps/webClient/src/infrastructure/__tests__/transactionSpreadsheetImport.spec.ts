import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  readTransactionSpreadsheet,
  readTransactionSpreadsheetDetailed,
} from "../transactionSpreadsheetImport";

// The user's bank export: no category column, no type column, dd/mm/yyyy dates
// and positive amounts that all describe spending.
const BANK_ROWS: unknown[][] = [
  ["Fecha", "Establecimiento/concepto", "Estado", "Importe"],
  ["30/11/2026", "DIA 7814", "Resto", 19.84],
  ["28/11/2026", "DIA 7814", "Resto", 22.17],
  ["26/11/2026", "LA TAHONA DE NAVA", "Resto", 1.25],
  ["24/11/2026", "DIA 7814", "Resto", 7.18],
  ["23/11/2026", "FRUTERIA ANA", "Resto", 7.1],
  ["22/11/2026", "ALIMENTACION LIN", "Resto", 6.25],
  ["21/11/2026", "MI HELADO FAVORITO SL", "Resto", 11.8],
  ["21/11/2026", "HM ES0113", "Resto", 67.24],
];

const xlsxFile = (rows: unknown[][]) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Movimientos");
  const buffer = XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new File([buffer], "movimientos.xlsx");
};

describe("bank export import", () => {
  it("reads the composite header and imports every row as an expense", async () => {
    const result = await readTransactionSpreadsheet(xlsxFile(BANK_ROWS), "EUR");

    expect(result).toHaveLength(8);
    expect(result[0]).toEqual({
      date: "2026-11-30",
      description: "DIA 7814",
      category: "Other",
      amount: -19.84,
      currency: "EUR",
      recurrence: null,
    });
    expect(result.map((row) => row.date)).toEqual([
      "2026-11-30",
      "2026-11-28",
      "2026-11-26",
      "2026-11-24",
      "2026-11-23",
      "2026-11-22",
      "2026-11-21",
      "2026-11-21",
    ]);
    expect(result.every((row) => row.amount < 0)).toBe(true);
    expect(result.at(-1)).toMatchObject({ description: "HM ES0113", amount: -67.24 });
  });

  it("imports the same shape from a csv with decimal commas", async () => {
    const csv = [
      "Fecha;Establecimiento/concepto;Estado;Importe",
      "26/11/2026;LA TAHONA DE NAVA;Resto;1,25",
      "21/11/2026;HM ES0113;Resto;67,24",
    ].join("\n");
    const result = await readTransactionSpreadsheet(new File([csv], "movimientos.csv"), "EUR");

    expect(result.map((row) => [row.date, row.description, row.amount])).toEqual([
      ["2026-11-26", "LA TAHONA DE NAVA", -1.25],
      ["2026-11-21", "HM ES0113", -67.24],
    ]);
  });

  it("keeps the sign the type column asks for when the sheet has one", async () => {
    const rows = [
      ["Fecha", "Descripción", "Categoría", "Importe", "Tipo"],
      ["01/11/2026", "Nomina", "Salary", 1800, "Ingreso"],
      ["02/11/2026", "Alquiler", "Housing", 750, "Gasto"],
    ];
    const result = await readTransactionSpreadsheet(xlsxFile(rows), "EUR");

    expect(result.map((row) => [row.category, row.amount])).toEqual([
      ["Salary", 1800],
      ["Housing", -750],
    ]);
  });

  it("reads a type column whose header joins both labels", async () => {
    const rows = [
      ["Fecha", "Descripción", "Categoría", "Importe", "Ingreso/Gasto"],
      ["01/11/2026", "Nomina", "Salary", 1800, "Ingreso"],
      ["02/11/2026", "Alquiler", "Housing", 750, "Gasto"],
    ];
    const result = await readTransactionSpreadsheet(xlsxFile(rows), "EUR");

    expect(result.map((row) => [row.category, row.amount])).toEqual([
      ["Salary", 1800],
      ["Housing", -750],
    ]);
  });

  it("reads the English slashed type header as well", async () => {
    const rows = [
      ["Date", "Description", "Category", "Amount", "Income/Expense"],
      ["2026-11-01", "Salary", "Salary", 1800, "Income"],
      ["2026-11-02", "Rent", "Housing", 750, "Expense"],
    ];
    const result = await readTransactionSpreadsheet(xlsxFile(rows), "EUR");

    expect(result.map((row) => row.amount)).toEqual([1800, -750]);
  });

  it("does not read an exchange-rate column as the direction column", async () => {
    // "Tipo de cambio" only starts like a type header: the rates are numbers,
    // not directions. Reading it as the type column would stop the spending
    // fallback and turn every purchase into income.
    const csv = [
      "Fecha;Establecimiento;Importe;Tipo de cambio",
      "02/11/2026;Supermercado;75;1,09",
      "03/11/2026;Farmacia;12,50;1,09",
    ].join("\n");
    const result = await readTransactionSpreadsheet(new File([csv], "extracto.csv"), "EUR");

    expect(result.map((row) => row.amount)).toEqual([-75, -12.5]);
  });

  it("reads an annotated type header and keeps its directions", async () => {
    const rows = [
      ["Fecha", "Descripción", "Categoría", "Importe", "Tipo (Ingreso o gasto)"],
      ["02/11/2026", "Supermercado", "Groceries", 75, "Gasto"],
      ["03/11/2026", "Nomina", "Salary", 1800, "Ingreso"],
    ];
    const result = await readTransactionSpreadsheet(xlsxFile(rows), "EUR");

    expect(result.map((row) => [row.category, row.amount])).toEqual([
      ["Groceries", -75],
      ["Salary", 1800],
    ]);
  });

  it("reads debit and credit as directions on a statement", async () => {
    const csv = [
      "Date;Merchant;Amount;Transaction Type",
      "2026-11-02;Groceries;75;Debit",
      "2026-11-03;Salary;1800;Credit",
    ].join("\n");
    const result = await readTransactionSpreadsheet(new File([csv], "statement.csv"), "EUR");

    expect(result.map((row) => [row.description, row.amount])).toEqual([
      ["Groceries", -75],
      ["Salary", 1800],
    ]);
  });

  it("keeps a signed statement's deposit as income", async () => {
    // The file already says which side is which through the sign; the type
    // column only names the operation, and "Direct Deposit" is not something to
    // turn into spending.
    const csv = [
      "Date;Merchant;Amount;Transaction Type",
      "2026-11-02;Payroll;1800;Direct Deposit",
      "2026-11-02;Groceries;-75;POS",
    ].join("\n");
    const result = await readTransactionSpreadsheet(new File([csv], "statement.csv"), "EUR");

    expect(result.map((row) => [row.description, row.amount])).toEqual([
      ["Payroll", 1800],
      ["Groceries", -75],
    ]);
  });

  it("asks which side a positive amount is on when the file has no type column", async () => {
    // Same shape, opposite meaning: a bank statement puts deposits on the
    // positive side, a card statement puts charges there. Nothing in the file
    // says which, so the caller has to ask before the signs reach the ledger.
    const bank = ["Date,Description,Amount", "2026-11-02,Payroll,1800", "2026-11-04,Groceries,-75"].join("\n");
    const card = ["Date,Description,Amount", "2026-11-02,Groceries,75", "2026-11-04,Merchandise refund,-20"].join("\n");

    for (const csv of [bank, card]) {
      const parsed = await readTransactionSpreadsheetDetailed(new File([csv], "statement.csv"), "EUR");
      expect(parsed.needsSignChoice).toBe(true);
    }
  });

  it("does not ask when the amounts already say which side they are on", async () => {
    const unsignedBank = [
      "Date,Description,Amount",
      "2026-11-02,Groceries,75",
      "2026-11-04,Coffee,3",
    ].join("\n");
    const labelled = [
      "Date;Description;Amount;Transaction Type",
      "2026-11-02;Payroll;1800;Deposit",
      "2026-11-04;Groceries;-75;POS",
    ].join("\n");

    const unsigned = await readTransactionSpreadsheetDetailed(new File([unsignedBank], "bank.csv"), "EUR");
    expect(unsigned.needsSignChoice).toBe(false);
    expect(unsigned.rows.map((row) => row.amount)).toEqual([-75, -3]);

    const typed = await readTransactionSpreadsheetDetailed(new File([labelled], "bank.csv"), "EUR");
    expect(typed.needsSignChoice).toBe(false);
    expect(typed.rows.map((row) => row.amount)).toEqual([1800, -75]);
  });

  it("uses the chosen convention for an unlabelled signed statement", async () => {
    const bank = ["Date,Description,Amount", "2026-11-02,Payroll,1800", "2026-11-04,Groceries,-75"].join("\n");
    const card = ["Date,Description,Amount", "2026-11-02,Groceries,75", "2026-11-04,Merchandise refund,-20"].join("\n");

    const asBank = await readTransactionSpreadsheet(
      new File([bank], "bank.csv"),
      "EUR",
      { positiveSign: "income" },
    );
    expect(asBank.map((row) => [row.description, row.amount])).toEqual([
      ["Payroll", 1800],
      ["Groceries", -75],
    ]);

    // The card side mirrors both ends of the statement: the charge becomes an
    // expense and the refund becomes money coming back, not more spending.
    const asCard = await readTransactionSpreadsheet(
      new File([card], "card.csv"),
      "EUR",
      { positiveSign: "expense" },
    );
    expect(asCard.map((row) => [row.description, row.amount])).toEqual([
      ["Groceries", -75],
      ["Merchandise refund", 20],
    ]);
  });

  it("keeps card charges as spending even when the file carries a refund", async () => {
    // Card statements put charges on the positive side and refunds on the
    // negative one. A negative row is not evidence that positives are income.
    const csv = ["Date,Description,Amount", "2026-11-02,Groceries,75", "2026-11-04,Merchandise refund,-20"].join("\n");
    const result = await readTransactionSpreadsheet(new File([csv], "card.csv"), "EUR");

    expect(result.map((row) => [row.description, row.amount])).toEqual([
      ["Groceries", -75],
      ["Merchandise refund", -20],
    ]);
  });

  it("reads card direction labels as evidence", async () => {
    const csv = [
      "Date;Description;Amount;Type",
      "2026-11-02;Groceries;75;Purchase",
      "2026-11-04;Merchandise refund;20;Refund",
    ].join("\n");
    const result = await readTransactionSpreadsheet(new File([csv], "card.csv"), "EUR");

    expect(result.map((row) => row.amount)).toEqual([-75, 20]);
  });

  it("keeps the spending fallback when a statement's type cell names no direction", async () => {
    const csv = [
      "Date;Merchant;Amount;Transaction Type",
      "2026-11-02;Groceries;75;Pending",
    ].join("\n");
    const result = await readTransactionSpreadsheet(new File([csv], "statement.csv"), "EUR");

    expect(result.map((row) => row.amount)).toEqual([-75]);
  });

  it("reads a qualified type header and keeps its directions", async () => {
    const rows = [
      ["Fecha", "Descripción", "Categoría", "Importe", "Tipo de movimiento"],
      ["01/11/2026", "Alquiler", "Housing", 750, "Gasto"],
      ["02/11/2026", "Nomina", "Salary", 1800, "Ingreso"],
    ];
    const result = await readTransactionSpreadsheet(xlsxFile(rows), "EUR");

    expect(result.map((row) => row.amount)).toEqual([-750, 1800]);
  });

  it("keeps the sign of a categorized sheet with no type column", async () => {
    // A categorized sheet already encodes the direction in the amount: the
    // spending-export rule (positive means expense) only applies to sheets
    // without a category column.
    const rows = [
      ["Fecha", "Descripción", "Categoría", "Importe"],
      ["01/11/2026", "Nomina", "Salary", 1800],
      ["02/11/2026", "Alquiler", "Housing", -750],
    ];
    const result = await readTransactionSpreadsheet(xlsxFile(rows), "EUR");

    expect(result.map((row) => [row.category, row.amount])).toEqual([
      ["Salary", 1800],
      ["Housing", -750],
    ]);
  });
});
