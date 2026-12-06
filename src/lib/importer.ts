import type {
  AppState,
  Category,
  ImportColumns,
  ImportProfile,
  Transaction,
  TxType,
} from "../types";
import { iso, parseISO } from "./format";
import { roundMoney, toCents } from "./money";
import { ruleCategoryId } from "./rules";

/**
 * Statement import. Banks export wildly different files, so this reads plain CSV
 * (with a best-effort header/column guess) plus OFX and QIF, then hands the UI
 * normalised rows it can map to categories before anything is written.
 */
export type ImportFormat = "csv" | "ofx" | "qif" | "pdf";

export interface ImportRow {
  key: string;
  date: string;
  amount: number;
  type: TxType;
  description: string;
  duplicate: boolean;
}

export interface ParsedStatement {
  format: ImportFormat;
  header: string[];
  rows: ImportRow[];
  skipped: number;
  warnings: string[];
  /** Column indexes the user can adjust before importing a CSV. */
  columns: ImportColumns;
  /** True when numeric dates were read as day/month/year. */
  dayFirst: boolean;
}

export const EMPTY_COLUMNS: ImportColumns = {
  date: -1,
  amount: -1,
  description: -1,
  type: -1,
  debit: -1,
  credit: -1,
};

export const headerKey = (header: string[]): string =>
  header.map((cell) => cell.trim().toLowerCase()).join("|");

/** Finds the saved layout that matches this exact header row, if any. */
export function profileForHeader(
  profiles: ImportProfile[],
  header: string[],
): ImportProfile | undefined {
  if (header.length === 0) return undefined;
  const key = headerKey(header);
  return profiles.find((profile) => profile.headerKey === key);
}

export function hashKey(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export const normalizePayee = (value: string): string =>
  value
    .toLowerCase()
    .replace(/\b(pos|debit|card|payment|purchase|ach|visa|mastercard)\b/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

export function transactionSignature(tx: {
  date: string;
  amount: number;
  note: string;
  type: string;
}): string {
  const amount = tx.type === "income" ? tx.amount : -tx.amount;
  return `${tx.date}|${toCents(amount)}|${normalizePayee(tx.note)}`;
}

/* ------------------------------------------------------------------ csv --- */

function parseDelimited(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === "," || char === ";" || char === "\t") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((value) => value.trim().length > 0));
}

function numeric(value: string): number | null {
  let text = value.trim();
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  text = text.replace(/[^0-9.,\-]/g, "");
  if (!text) return null;
  if (text.includes("-")) negative = negative || text.trim().startsWith("-");
  text = text.replace(/-/g, "");
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // Whichever separator comes last is the decimal point.
    if (lastComma > lastDot) text = text.replace(/\./g, "").replace(",", ".");
    else text = text.replace(/,/g, "");
  } else if (lastComma > -1) {
    const decimals = text.length - lastComma - 1;
    const thousands = (text.match(/,/g) ?? []).length > 1;
    text =
      decimals === 3 && !thousands && lastComma === text.length - 4
        ? text.replace(/,/g, "")
        : text.replace(",", ".");
  }
  const value2 = Number(text);
  if (!Number.isFinite(value2)) return null;
  return negative ? -Math.abs(value2) : value2;
}

export function parseDateValue(value: string, dayFirst = false): string | null {
  const text = value.trim();
  if (!text) return null;
  const compact = text.match(/^(\d{4})(\d{2})(\d{2})/);
  if (compact) {
    const candidate = `${compact[1]}-${compact[2]}-${compact[3]}`;
    return Number.isNaN(parseISO(candidate).getTime()) ? null : candidate;
  }
  const isoMatch = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (isoMatch) {
    const candidate = `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
    return Number.isNaN(parseISO(candidate).getTime()) ? null : candidate;
  }
  const slash = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (slash) {
    let month = Number(slash[1]);
    let day = Number(slash[2]);
    let year = Number(slash[3]);
    if (year < 100) year += year > 70 ? 1900 : 2000;
    // US month-first by default; switch when the first number can only be a day.
    if (month > 12 && day <= 12) {
      const swap = month;
      month = day;
      day = swap;
    } else if (dayFirst && month <= 12 && day <= 12) {
      const swap = month;
      month = day;
      day = swap;
    }
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const candidate = iso(new Date(year, month - 1, day));
    return Number.isNaN(parseISO(candidate).getTime()) ? null : candidate;
  }
  const parsed = Date.parse(text);
  if (Number.isFinite(parsed)) return iso(new Date(parsed));
  return null;
}

function guessColumns(header: string[]): ParsedStatement["columns"] {
  const columns = { ...EMPTY_COLUMNS };
  header.forEach((raw, index) => {
    const label = raw.toLowerCase();
    if (columns.date < 0 && /date|posted|time/.test(label)) columns.date = index;
    if (
      columns.amount < 0 &&
      /amount|value|sum|total/.test(label) &&
      !/fee|date|\bdt\b|time/.test(label)
    ) {
      columns.amount = index;
    }
    if (columns.description < 0 && /desc|payee|merchant|name|memo|detail|narrat/.test(label)) {
      columns.description = index;
    }
    if (columns.type < 0 && /^type$|dr.?cr|debit.?credit/.test(label)) columns.type = index;
    if (columns.debit < 0 && /debit|withdraw|money out|outflow/.test(label)) columns.debit = index;
    if (columns.credit < 0 && /credit|deposit|money in|inflow/.test(label)) columns.credit = index;
  });
  return columns;
}

function headerScore(row: string[]): number {
  const joined = row.join(" ").toLowerCase();
  return [
    "date",
    "amount",
    "description",
    "payee",
    "memo",
    "debit",
    "credit",
    "type",
    "narration",
    "withdraw",
    "deposit",
    "balance",
  ].filter((word) => joined.includes(word)).length;
}

function detectDayFirst(values: string[]): boolean {
  for (const value of values) {
    const match = value.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (!match) continue;
    const first = Number(match[1]);
    const second = Number(match[2]);
    if (first > 12 && second <= 12) return true;
  }
  return false;
}

/** Re-reads a CSV with a different column mapping (and optional day-first dates). */
export function parseCsvWithColumns(
  text: string,
  columns: ImportColumns,
  dayFirst: boolean,
): ParsedStatement {
  return rowsFromCsv(text, { columns, dayFirst });
}

function rowsFromCsv(
  text: string,
  override?: { columns: ImportColumns; dayFirst: boolean },
): ParsedStatement {
  const table = parseDelimited(text);
  const warnings: string[] = [];
  if (table.length === 0) {
    return {
      format: "csv",
      header: [],
      rows: [],
      skipped: 0,
      warnings: ["The file is empty."],
      columns: EMPTY_COLUMNS,
      dayFirst: false,
    };
  }
  const hasHeader = override ? true : headerScore(table[0]) >= 2;
  const header = hasHeader ? table[0].map((cell) => cell.trim()) : [];
  let columns = override
    ? { ...override.columns }
    : hasHeader
      ? guessColumns(header)
      : { ...EMPTY_COLUMNS, date: 0, description: 1, amount: 2 };
  const body = hasHeader ? table.slice(1) : table;
  if (columns.date < 0) columns.date = 0;
  if (columns.description < 0) columns.description = Math.min(1, (body[0]?.length ?? 1) - 1);
  if (columns.amount < 0 && columns.debit < 0 && columns.credit < 0) {
    columns.amount = Math.min(2, (body[0]?.length ?? 1) - 1);
  }

  const dateValues = body.map((cells) => cells[columns.date] ?? "");
  const dayFirst = override?.dayFirst ?? detectDayFirst(dateValues);

  const rows: ImportRow[] = [];
  let skipped = 0;
  for (const cells of body) {
    const date = parseDateValue(cells[columns.date] ?? "", dayFirst);
    let signed: number | null = null;
    if (columns.amount >= 0) signed = numeric(cells[columns.amount] ?? "");
    if (signed === null && (columns.debit >= 0 || columns.credit >= 0)) {
      const debit = numeric(cells[columns.debit] ?? "");
      const credit = numeric(cells[columns.credit] ?? "");
      if (credit !== null && credit !== 0) signed = Math.abs(credit);
      else if (debit !== null && debit !== 0) signed = -Math.abs(debit);
    }
    if (!date || signed === null || signed === 0) {
      skipped += 1;
      continue;
    }
    const description =
      (cells[columns.description] ?? "").trim() ||
      (columns.type >= 0 ? (cells[columns.type] ?? "").trim() : "") ||
      "Imported transaction";
    const typeHint = columns.type >= 0 ? (cells[columns.type] ?? "").toLowerCase() : "";
    // "Payment" is ambiguous (Chase uses it for a card payment received), so only
    // explicit credit/debit wording overrides the sign of the amount.
    const creditHint = /credit|deposit|money in|income|refund/.test(typeHint);
    const debitHint = /debit|withdraw|purchase|money out/.test(typeHint);
    const type: TxType = creditHint
      ? "income"
      : debitHint
        ? "expense"
        : signed > 0
          ? "income"
          : "expense";
    const amount = roundMoney(Math.abs(signed));
    rows.push({
      key: hashKey(`${date}|${toCents(signed)}|${normalizePayee(description)}`),
      date,
      amount,
      type,
      description,
      duplicate: false,
    });
  }
  if (rows.length === 0) warnings.push("No rows with a date and an amount were found.");
  return { format: "csv", header, rows, skipped, warnings, columns, dayFirst };
}

/* ------------------------------------------------------------------ pdf --- */

const PDF_DATE_AT_START =
  /^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\.?\s+\d{4})/;

const PDF_MONEY = /-?\s?[$€£₹¥]?\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})|-?\s?[$€£₹¥]?\s?\d+\.\d{2}/g;

/**
 * Best-effort parsing of text extracted from a statement PDF. Layouts vary, so
 * this looks for a date at the start of a line and the last money token on it;
 * scanned (image-only) PDFs cannot be read and are reported as such.
 */
export function parseStatementText(text: string): ParsedStatement {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const dayFirst = detectDayFirst(lines);
  const rows: ImportRow[] = [];
  let skipped = 0;

  for (const line of lines) {
    const dateMatch = line.match(PDF_DATE_AT_START);
    if (!dateMatch) continue;
    const date = parseDateValue(dateMatch[1], dayFirst);
    const money = [...line.matchAll(PDF_MONEY)];
    const amountMatch = money[money.length - 1];
    if (!date || !amountMatch) {
      skipped += 1;
      continue;
    }
    const amountValue = numeric(amountMatch[0]);
    if (amountValue === null || amountValue === 0) {
      skipped += 1;
      continue;
    }
    const description = line
      .slice(dateMatch[0].length, amountMatch.index)
      .replace(/^[\s|·•-]+/, "")
      .replace(/[\s|·•-]+$/, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    const trailing = line.slice((amountMatch.index ?? 0) + amountMatch[0].length);
    const income =
      /\bcr\b|credit/i.test(trailing) ||
      (!/\bdr\b|debit/i.test(trailing) && amountValue > 0);
    rows.push({
      key: hashKey(`${date}|${toCents(amountValue)}|${normalizePayee(description || "statement")}`),
      date,
      amount: roundMoney(Math.abs(amountValue)),
      type: income ? "income" : "expense",
      description: description || "Imported transaction",
      duplicate: false,
    });
  }

  const warnings: string[] = [];
  if (rows.length === 0) {
    warnings.push(
      "No dated rows were found. Scanned PDFs need a CSV or OFX export from your bank instead.",
    );
  }
  return { format: "pdf", header: [], rows, skipped, warnings, columns: EMPTY_COLUMNS, dayFirst };
}

/* ------------------------------------------------------------------ ofx --- */

function tag(block: string, name: string): string {
  const match = block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, "i"));
  return match ? match[1].trim() : "";
}

function rowsFromOfx(text: string): ParsedStatement {
  const warnings: string[] = [];
  const blocks = text.match(/<STMTTRN>[\s\S]*?(?=<\/STMTTRN>)/gi) ?? [];
  const rows: ImportRow[] = [];
  let skipped = 0;
  for (const block of blocks) {
    const rawDate = tag(block, "DTPOSTED") || tag(block, "DTUSER");
    const date = rawDate ? parseDateValue(rawDate.slice(0, 8)) ?? parseDateValue(rawDate) : null;
    const amount = numeric(tag(block, "TRNAMT"));
    if (!date || amount === null || amount === 0) {
      skipped += 1;
      continue;
    }
    const description = tag(block, "NAME") || tag(block, "MEMO") || tag(block, "PAYEE") || "Imported transaction";
    const income = amount > 0;
    rows.push({
      key: hashKey(`${date}|${toCents(amount)}|${normalizePayee(description)}`),
      date,
      amount: roundMoney(Math.abs(amount)),
      type: income ? "income" : "expense",
      description,
      duplicate: false,
    });
  }
  if (blocks.length === 0) warnings.push("No <STMTTRN> records were found in this OFX file.");
  return { format: "ofx", header: [], rows, skipped, warnings, columns: EMPTY_COLUMNS, dayFirst: false };
}

/* ------------------------------------------------------------------ qif --- */

function rowsFromQif(text: string): ParsedStatement {
  const warnings: string[] = [];
  const rows: ImportRow[] = [];
  let skipped = 0;
  const records = text.split(/\n\^/);
  for (const record of records) {
    let date: string | null = null;
    let amount: number | null = null;
    let description = "";
    let payee = "";
    for (const line of record.split(/\r?\n/)) {
      const code = line[0];
      const value = line.slice(1).trim();
      if (code === "D") date = parseDateValue(value);
      else if (code === "T") amount = numeric(value);
      else if (code === "P") payee = value;
      else if (code === "M") description = value;
      else if (code === "L" && !description) description = value;
    }
    if (!date || amount === null || amount === 0) {
      if (payee || description) skipped += 1;
      continue;
    }
    const label = payee || description || "Imported transaction";
    rows.push({
      key: hashKey(`${date}|${toCents(amount)}|${normalizePayee(label)}`),
      date,
      amount: roundMoney(Math.abs(amount)),
      type: amount > 0 ? "income" : "expense",
      description: label,
      duplicate: false,
    });
  }
  if (rows.length === 0) warnings.push("No dated QIF entries were found.");
  return { format: "qif", header: [], rows, skipped, warnings, columns: EMPTY_COLUMNS, dayFirst: false };
}

export function parseStatement(text: string, fileName = ""): ParsedStatement {
  const clean = text.replace(/^\uFEFF/, "");
  const lower = fileName.toLowerCase();
  if (/<ofx/i.test(clean) || lower.endsWith(".ofx")) return rowsFromOfx(clean);
  if (/^\s*!type:/im.test(clean) || lower.endsWith(".qif")) return rowsFromQif(clean);
  return rowsFromCsv(clean);
}

/* -------------------------------------------------------- classification --- */

const KEYWORDS: { match: RegExp; categories: string[] }[] = [
  { match: /coffee|cafe|starbucks|blue bottle|roaster/i, categories: ["coffee"] },
  { match: /restaurant|dining|pizza|sushi|taco|bar |grill|kitchen|doordash|uber eats|deliveroo/i, categories: ["food"] },
  { match: /grocer|market|whole foods|trader joe|safeway|aldi|kroger|tesco/i, categories: ["groceries"] },
  { match: /uber|lyft|taxi|metro|transit|shell|chevron|fuel|petrol|parking/i, categories: ["transport"] },
  { match: /amazon|target|walmart|uniqlo|ikea|nike|store|shop/i, categories: ["shopping"] },
  { match: /rent|landlord|mortgage|apartment/i, categories: ["housing"] },
  { match: /electric|water|gas bill|internet|utility|comcast|verizon|at&?t/i, categories: ["utilities"] },
  { match: /netflix|spotify|icloud|hulu|disney|subscription|adobe|github|notion/i, categories: ["subscriptions"] },
  { match: /pharmacy|cvs|walgreens|clinic|dentist|doctor|gym|fitness/i, categories: ["health"] },
  { match: /airline|hotel|airbnb|flight|expedia|booking/i, categories: ["travel"] },
  { match: /cinema|theatre|theater|steam|playstation|xbox|ticketmaster|live nation/i, categories: ["entertainment"] },
  { match: /salary|payroll|paycheck|deposit from employer/i, categories: ["salary"] },
  { match: /interest|dividend/i, categories: ["interest"] },
];

export function guessCategoryId(description: string, categories: Category[], type: TxType): string {
  const pool = categories.filter((category) => category.type === type);
  for (const rule of KEYWORDS) {
    if (!rule.match.test(description)) continue;
    for (const id of rule.categories) {
      const hit = pool.find((category) => category.id === id);
      if (hit) return hit.id;
    }
  }
  return pool.find((category) => category.id === "other")?.id ?? pool[0]?.id ?? "";
}

/** Marks rows that already exist in the ledger (same date, amount and payee). */
export function markDuplicates(rows: ImportRow[], state: AppState): ImportRow[] {
  const existing = new Map<string, number>();
  for (const tx of state.transactions) {
    const key = transactionSignature(tx);
    existing.set(key, (existing.get(key) ?? 0) + 1);
  }
  return rows.map((row) => {
    const key = transactionSignature({
      date: row.date,
      amount: row.amount,
      note: row.description,
      type: row.type,
    });
    const remaining = existing.get(key) ?? 0;
    if (remaining > 0) {
      existing.set(key, remaining - 1);
      return { ...row, duplicate: true };
    }
    return { ...row, duplicate: false };
  });
}

export interface ImportOptions {
  accountId: string;
  categoryMap: Record<string, string>;
  defaultCategoryId: string;
  toAccountId?: string;
}

export function toTransactions(rows: ImportRow[], state: AppState, options: ImportOptions): Transaction[] {
  return rows
    .filter((row) => !row.duplicate)
    .map((row) => ({
      id: `imp-${row.key}-${row.date.replace(/-/g, "")}`,
      type: row.type,
      amount: row.amount,
      categoryId:
        options.categoryMap[row.key] ||
        ruleCategoryId(state.rules, state.categories, row.description, row.type) ||
        guessCategoryId(row.description, state.categories, row.type) ||
        options.defaultCategoryId,
      accountId: options.accountId,
      date: row.date,
      note: row.description.slice(0, 120),
      externalId: row.key,
    }));
}

/** Pulls a number out of shared text (a payment SMS, a receipt, a note). */
export function extractSharedAmount(text: string): string | undefined {
  const match = text.match(/(?:[$€£₹¥]\s?)?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
  if (!match) return undefined;
  const value = numeric(match[1]);
  if (value === null || Math.abs(value) <= 0) return undefined;
  return Math.abs(value).toFixed(2);
}

