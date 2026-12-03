import type { NewTransactionInput } from "@domain/dashboard/transactions/transaction.entity";

type Cell = string | number | Date | null;
type Row = Cell[];

const normalize = (value: Cell) => String(value ?? "").trim().toLocaleLowerCase();
const HEADER_NAMES: Record<string, string[]> = {
  date: ["fecha", "date", "transaction date", "fecha movimiento"],
  description: ["descripción", "descripcion", "description", "concepto", "detalle", "merchant", "establecimiento"],
  category: ["categoría", "categoria", "category", "categoría del movimiento"],
  amount: ["importe", "monto", "cantidad", "amount", "value", "valor"],
  type: [
    "tipo",
    "type",
    "tipo de movimiento",
    "tipo movimiento",
    "tipo de transacción",
    "tipo de transaccion",
    "type of movement",
    "transaction type",
    "ingreso/gasto",
    "income/expense",
    "ingreso",
    "gasto",
    "egreso",
    "income",
    "expense",
  ],
};

// Bank exports often merge two labels into one header, e.g.
// "Establecimiento/concepto". Each side is checked on its own so the header
// resolves to the column the app needs.
const splitHeader = (name: string) =>
  name
    .split(/[/|]/)
    .map((part) => part.trim())
    .filter(Boolean);

// The whole header is checked too: a composite one can be a single alias by
// itself ("ingreso/gasto"), so splitting it into halves would leave neither
// side matching anything.
const matchesHeader = (name: string, aliases: Set<string>) =>
  [name, ...splitHeader(name)].some((part) =>
    [...aliases].some(
      (alias) => part === alias || part.startsWith(`${alias} `) || part.startsWith(`${alias} (`),
    ),
  );

// The direction column is named by a bare label ("Tipo", "Type") or by one of
// the qualified forms listed in the aliases ("Tipo de movimiento", "Type of
// movement"). Only those count, and only as the whole header or one side of a
// composite one: any other wording that merely starts the same way — "Tipo de
// cambio", an exchange rate — must not be read as a direction column, because
// finding one stops the spending-export fallback that turns positive amounts
// into expenses.
// Exports also annotate the label: "Tipo (Ingreso o gasto)". The trailing
// parenthetical is a hint for the reader, so it is dropped before matching;
// what is left still has to be a known label, which keeps "Tipo de cambio"
// out.
const withoutAnnotation = (part: string) => part.replace(/\s*\([^)]*\)\s*$/, "").trim();

const matchesTypeHeader = (name: string, aliases: Set<string>) =>
  [name, ...splitHeader(name)].some(
    (part) => aliases.has(part) || aliases.has(withoutAnnotation(part)),
  );

// Direction words a type cell can carry. Debit and credit are the same
// directions under another name, and the accented Spanish forms are folded
// before the lookup.
const EXPENSE_KINDS = new Set([
  "gasto",
  "gastos",
  "expense",
  "expenses",
  "egreso",
  "debit",
  "debito",
  "purchase",
  "purchases",
  "compra",
  "compras",
  "charge",
  "cargo",
]);
const INCOME_KINDS = new Set([
  "ingreso",
  "ingresos",
  "income",
  "credit",
  "credito",
  "abono",
  // Bank exports name an incoming transfer a deposit.
  "deposit",
  "deposits",
  "direct deposit",
  "deposito",
  "refund",
  "refunds",
  "reembolso",
  "devolucion",
]);

const foldAccents = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// A transaction always needs a category, but not every export has one. Rows
// from spreadsheets without a category column land in the generic bucket the
// user can reassign later, instead of failing the whole import.
const FALLBACK_CATEGORY = "Other";

function parseCsv(text: string): Row[] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [";", ",", "\t"].sort((a, b) =>
    firstLine.split(b).length - firstLine.split(a).length,
  )[0];
  const rows: Row[] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') { value += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) { row.push(value); value = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(value); value = "";
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = [];
    } else value += char;
  }
  row.push(value);
  if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

function parseExcelXml(text: string): Row[] {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("XML inválido.");
  const rows: Row[] = [];
  for (const xmlRow of Array.from(doc.getElementsByTagName("Row"))) {
    const cells: Row = [];
    let nextIndex = 0;
    for (const xmlCell of Array.from(xmlRow.getElementsByTagName("Cell"))) {
      const index = Number(xmlCell.getAttribute("ss:Index") ?? xmlCell.getAttribute("Index"));
      if (index > 0) nextIndex = index - 1;
      const data = xmlCell.getElementsByTagName("Data")[0];
      cells[nextIndex++] = data?.textContent?.trim() ?? null;
    }
    rows.push(cells);
  }
  return rows;
}

function dateValue(value: Cell): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "number" && value > 0) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    return date.toISOString().slice(0, 10);
  }
  const text = String(value ?? "").trim();
  const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  const local = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  if (local) return `${local[3]}-${local[2].padStart(2, "0")}-${local[1].padStart(2, "0")}`;
  return null;
}

function amountValue(value: Cell): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const raw = String(value ?? "").replace(/[^\d,.-]/g, "").trim();
  if (!raw) return null;
  const normalized = raw.includes(",") && raw.includes(".")
    ? (raw.lastIndexOf(",") > raw.lastIndexOf(".") ? raw.replace(/\./g, "").replace(",", ".") : raw.replace(/,/g, ""))
    : raw.includes(",") ? raw.replace(",", ".") : raw;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Which side a positive amount is on, when the file does not say. */
export type PositiveSign = "expense" | "income";

export interface TransactionSpreadsheet {
  rows: NewTransactionInput[];
  /**
   * True when the file does not say which side its positive amounts are on:
   * no category column, at least one negative row, and at least one positive
   * row whose type cell names no direction.
   *
   * A bank statement puts money coming in on the positive side and a card
   * statement puts purchases there, and both can carry negative rows (spending
   * and refunds). Neither the missing category nor the presence of a negative
   * row tells them apart, so the caller has to ask before the signs are
   * written to the ledger. `rows` already holds the default (positive means
   * spending) so a caller that cannot ask still imports something sane.
   */
  needsSignChoice: boolean;
}

function rowsToTransactions(
  rows: Row[],
  currency: NewTransactionInput["currency"],
  positiveSign?: PositiveSign,
): TransactionSpreadsheet {
  const aliases = Object.fromEntries(Object.entries(HEADER_NAMES).map(([key, names]) => [key, new Set(names)]));
  let headerIndex = -1;
  let columns: Record<string, number> = {};
  for (let i = 0; i < rows.length; i++) {
    const candidate: Record<string, number> = {};
    rows[i].forEach((cell, index) => {
      const name = normalize(cell);
      for (const [key, names] of Object.entries(aliases)) {
        const matches = key === "type" ? matchesTypeHeader(name, names) : matchesHeader(name, names);
        if (matches) {
          candidate[key] = index;
        }
      }
    });
    // `category` is optional: some exports (bank statements, for instance)
    // only carry date, establishment/concept and amount.
    if (["date", "description", "amount"].every((key) => key in candidate)) { headerIndex = i; columns = candidate; break; }
  }
  if (headerIndex < 0) {
    const isCategorySummary = rows.some((row) =>
      Array.from(row, (cell) => normalize(cell ?? null)).some((cell) =>
        /(?:gastos?|ingresos?|expenses?|income) por categor[ií]a|by categor(?:y|ies)/.test(cell),
      ),
    );
    throw new Error(
      isCategorySummary
        ? "CATEGORY_SUMMARY_NOT_TRANSACTION_ROWS"
        : "TRANSACTION_COLUMNS_NOT_FOUND",
    );
  }
  const parsedRows: Array<{
    date: string;
    description: string;
    category: string;
    amount: number;
    kind: string;
  }> = [];
  for (const row of rows.slice(headerIndex + 1)) {
    const date = dateValue(row[columns.date]);
    const description = String(row[columns.description] ?? "").trim();
    const category =
      (columns.category !== undefined ? String(row[columns.category] ?? "").trim() : "") ||
      FALLBACK_CATEGORY;
    const amount = amountValue(row[columns.amount]);
    if (!date || !description || amount === null || amount === 0) continue;
    const kind =
      columns.type !== undefined
        ? foldAccents(normalize(row[columns.type])).replace(/\s+/g, " ")
        : "";
    parsedRows.push({ date, description, category, amount, kind });
  }


  // The sign alone is not evidence of a convention: a bank statement uses
  // positive amounts for deposits and a card statement uses them for charges,
  // and both can carry negative rows. Only the type cell says which side a
  // positive amount is on, so a file where it does not is ambiguous.
  const uncategorized = columns.category === undefined;
  const hasNegative = parsedRows.some((row) => row.amount < 0);
  const hasUnlabelledPositive = parsedRows.some(
    (row) =>
      row.amount > 0 && !EXPENSE_KINDS.has(row.kind) && !INCOME_KINDS.has(row.kind),
  );
  const needsSignChoice =
    uncategorized &&
    hasNegative &&
    hasUnlabelledPositive &&
    positiveSign === undefined;

  const result: NewTransactionInput[] = [];
  for (const row of parsedRows) {
    let amount = row.amount;
    const labelledExpense = EXPENSE_KINDS.has(row.kind);
    const labelledIncome = INCOME_KINDS.has(row.kind);
    if (uncategorized && !labelledExpense && !labelledIncome) {
      // The file names no direction, so the convention decides both sides of
      // it: a card statement puts charges on the positive side and refunds on
      // the negative one, a bank statement does the opposite. Picking the card
      // side therefore mirrors every unlabelled amount, refunds included;
      // leaving a negative alone would book the refund as more spending. When
      // nobody chose — an unsigned spending export — only the positive side is
      // spending and a negative row keeps the sign it was written with.
      if (positiveSign === "expense") amount = -amount;
      else if (positiveSign === undefined && amount > 0) amount = -amount;
    } else if (amount > 0 && labelledExpense) {
      // A type cell that names a direction decides its row on its own, and a
      // sheet with a category column is the older mixed-sign format, which
      // already encodes the direction in the amount.
      amount = -amount;
    }
    result.push({
      date: row.date,
      description: row.description,
      category: row.category,
      amount,
      currency,
      recurrence: null,
    });
  }
  if (!result.length) throw new Error("No se encontraron movimientos válidos en la hoja.");
  return { rows: result, needsSignChoice };
}

async function readRows(file: File): Promise<Row[]> {
  const extension = file.name.split(".").pop()?.toLowerCase();
  let rows: Row[];
  if (extension === "csv" || extension === "tsv") rows = parseCsv(await file.text());
  else if (extension === "xml") rows = parseExcelXml(await file.text());
  else if (["xlsx", "xlsm", "xls", "xlsb", "ods"].includes(extension ?? "")) {
    // Loaded on demand: the reader is ~175 KB gzipped and only these formats
    // need it, so CSV/XML imports and the transactions page never pay for it.
    const XLSX = await import("xlsx");
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    const firstSheet = workbook.SheetNames[0];
    if (!firstSheet) throw new Error("El libro no contiene hojas.");
    rows = workbook.SheetNames.flatMap((sheetName) =>
      XLSX.utils.sheet_to_json<Row>(workbook.Sheets[sheetName], {
        header: 1,
        raw: true,
        defval: null,
      }),
    );
  } else throw new Error("Formato no compatible. Usa .xls, .xlsx, .xlsm, .xlsb, .ods, .xml, .csv o .tsv.");
  return rows;
}

export async function readTransactionSpreadsheet(
  file: File,
  currency: NewTransactionInput["currency"],
  options?: { positiveSign?: PositiveSign },
): Promise<NewTransactionInput[]> {
  return (await readTransactionSpreadsheetDetailed(file, currency, options)).rows;
}

/**
 * Same read as `readTransactionSpreadsheet`, plus whether the file leaves the
 * sign convention open so the caller can ask before importing.
 */
export async function readTransactionSpreadsheetDetailed(
  file: File,
  currency: NewTransactionInput["currency"],
  options?: { positiveSign?: PositiveSign },
): Promise<TransactionSpreadsheet> {
  const rows = await readRows(file);
  return rowsToTransactions(rows, currency, options?.positiveSign);
}

export type ImportedCategory = { name: string; value: number };

export async function readCategorySpreadsheet(file: File): Promise<ImportedCategory[]> {
  const rows = await readRows(file);
  const results = new Map<string, ImportedCategory>();
  let section: "expense" | "income" | null = null;
  let categoryColumn = -1;
  let valueColumn = -1;
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex];
    // XML spreadsheets can place a cell at a later column with ss:Index,
    // leaving sparse array slots. Array.from materializes those as nullish
    // values before string matching so empty cells are safe to inspect.
    const normalized = Array.from(row, (cell) => normalize(cell ?? null));
    const sectionCell = normalized.find((cell) => cell.includes("por categoría") || cell.includes("por categoria") || cell.includes("by category"));
    if (sectionCell) {
      section = /ingreso|income/.test(sectionCell) ? "income" : /gasto|expense/.test(sectionCell) ? "expense" : null;
      categoryColumn = -1;
      valueColumn = -1;
    }
    if (!section) continue;
    const foundCategoryColumn = normalized.findIndex((cell) => /categor[ií]a|category/.test(cell));
    const foundValueColumn = normalized.findIndex((cell) => /gastos?\s*\(|ingresos?\s*\(|importe|amount|total/.test(cell));
    if (foundCategoryColumn >= 0 && foundValueColumn >= 0) {
      categoryColumn = foundCategoryColumn;
      valueColumn = foundValueColumn;
    }
    if (categoryColumn < 0 || valueColumn < 0) continue;
    // The header identifies the following rows as category totals.
    for (const dataRow of rows.slice(rowIndex + 1)) {
      const name = String(dataRow[categoryColumn] ?? "").trim();
      const value = amountValue(dataRow[valueColumn]);
      if (!name || value === null || /^(total|subtotal)\b/i.test(name)) break;
      if (!results.has(name.toLocaleLowerCase())) results.set(name.toLocaleLowerCase(), { name, value });
    }
    section = null;
  }
  if (!results.size) throw new Error("No se encontró una tabla de categorías en el archivo.");
  return [...results.values()];
}
