import { describe, expect, it } from "vitest";
import type { AppState, Transaction } from "../types";
import {
  headerKey,
  markDuplicates,
  parseCsvWithColumns,
  parseDateValue,
  parseStatement,
  parseStatementText,
  profileForHeader,
  toTransactions,
} from "./importer";

const state = (transactions: Transaction[] = []): AppState => ({
  schemaVersion: 4,
  settings: {
    currency: "USD",
    theme: "system",
    name: "Test",
    autoBackup: true,
    onboarded: true,
    autoPostBills: true,
  },
  accounts: [{ id: "checking", name: "Everyday", kind: "checking", color: "#000", openingBalance: 0 }],
  categories: [
    { id: "groceries", name: "Groceries", type: "expense", icon: "tag", color: "#000" },
    { id: "other", name: "Other", type: "expense", icon: "tag", color: "#000" },
    { id: "salary", name: "Salary", type: "income", icon: "tag", color: "#000" },
  ],
  transactions,
  budgets: [],
  recurring: [],
  goals: [],
  rules: [],
  importProfiles: [],
});

describe("parseDateValue", () => {
  it("understands common bank date formats", () => {
    expect(parseDateValue("2026-11-02")).toBe("2026-11-02");
    expect(parseDateValue("11/02/2026")).toBe("2026-11-02");
    expect(parseDateValue("25/12/2025")).toBe("2025-12-25");
    expect(parseDateValue("20261102")).toBe("2026-11-02");
  });
});

describe("parseStatement", () => {
  it("reads a CSV with a header and signed amounts", () => {
    const csv = [
      "Date,Description,Amount",
      "2026-11-02,Whole Foods,-64.20",
      "2026-11-03,ACME PAYROLL,2500.00",
      "not a date,Broken row,12.00",
    ].join("\n");
    const parsed = parseStatement(csv, "statement.csv");
    expect(parsed.format).toBe("csv");
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({ date: "2026-11-02", amount: 64.2, type: "expense" });
    expect(parsed.rows[1]).toMatchObject({ amount: 2500, type: "income" });
    expect(parsed.skipped).toBe(1);
  });

  it("honours debit and credit columns", () => {
    const csv = [
      "Date,Description,Debit,Credit",
      "2026-11-02,Coffee shop,4.50,",
      "2026-11-04,Refund,,12.00",
    ].join("\n");
    const rows = parseStatement(csv).rows;
    expect(rows[0]).toMatchObject({ amount: 4.5, type: "expense" });
    expect(rows[1]).toMatchObject({ amount: 12, type: "income" });
  });

  it("parses OFX transactions", () => {
    const ofx = `<OFX><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261105120000<TRNAMT>-18.75<NAME>SPOTIFY</STMTTRN>
      <STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261101<TRNAMT>1200.00<NAME>PAYROLL</STMTTRN>
    </BANKTRANLIST></OFX>`;
    const parsed = parseStatement(ofx, "bank.ofx");
    expect(parsed.format).toBe("ofx");
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({ date: "2026-11-05", amount: 18.75, type: "expense" });
    expect(parsed.rows[1].type).toBe("income");
  });

  it("parses QIF entries", () => {
    const qif = "!Type:Bank\nD11/02/2026\nT-42.00\nPWhole Foods\n^\nD11/03/2026\nT8.00\nPCashback\n^";
    const parsed = parseStatement(qif, "export.qif");
    expect(parsed.format).toBe("qif");
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toMatchObject({ amount: 42, type: "expense" });
  });
});

describe("duplicates and conversion", () => {
  const existing: Transaction = {
    id: "tx-1",
    type: "expense",
    amount: 64.2,
    categoryId: "groceries",
    accountId: "checking",
    date: "2026-11-02",
    note: "Whole Foods",
  };

  it("flags rows already in the ledger once", () => {
    const parsed = parseStatement(
      "Date,Description,Amount\n2026-11-02,Whole Foods,-64.20\n2026-11-02,Whole Foods,-64.20",
    );
    const marked = markDuplicates(parsed.rows, state([existing]));
    expect(marked.map((row) => row.duplicate)).toEqual([true, false]);
  });

  it("only converts the rows that were kept", () => {
    const parsed = parseStatement("Date,Description,Amount\n2026-11-02,Whole Foods,-64.20");
    const marked = markDuplicates(parsed.rows, state([existing]));
    const txs = toTransactions(marked, state(), {
      accountId: "checking",
      categoryMap: {},
      defaultCategoryId: "other",
    });
    expect(txs).toHaveLength(0);
  });

  it("guesses categories from the description", () => {
    const parsed = parseStatement("Date,Description,Amount\n2026-11-06,WHOLE FOODS MARKET,-30.00");
    const txs = toTransactions(parsed.rows, state(), {
      accountId: "checking",
      categoryMap: {},
      defaultCategoryId: "other",
    });
    expect(txs[0].categoryId).toBe("groceries");
    expect(txs[0].externalId).toBeTruthy();
  });
});

/* ------------------------------------------------- real bank export layouts --- */

const CHASE = `Transaction Date,Post Date,Description,Category,Type,Amount,Memo
12/01/2026,12/02/2026,WHOLE FOODS MARKET,Groceries,Sale,-64.20,
12/02/2026,12/03/2026,PAYMENT THANK YOU,,Payment,250.00,
12/03/2026,12/04/2026,NETFLIX.COM,Entertainment,Sale,-15.49,`;

const HDFC = `Date,Narration,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance
01/12/2026,UPI-SWIGGY,01/12/2026,450.00,,12345.67
25/12/2026,SALARY DEC,25/12/2026,,90000.00,102345.67`;

const MONZO = `Type,Product,Started Date,Completed Date,Description,Amount,Currency,Fees,Status
Card Payment,Current,2026-11-02 10:00:00,2026-11-02 10:05:00,Whole Foods,-12.34,GBP,0.00,COMPLETED
Topup,Current,2026-11-03 09:00:00,2026-11-03 09:00:00,Salary,1500.00,GBP,0.00,COMPLETED`;

const NATWEST = `Date,Description,Debit,Credit
31/12/2026,TESCO STORES,24.50,
02/01/2027,REFUND,,15.00`;

describe("real bank CSV exports", () => {
  it("reads a Chase credit-card export, treating a payment as income", () => {
    const result = parseStatement(CHASE, "chase.csv");
    expect(result.rows).toHaveLength(3);
    expect(result.rows.map((row) => row.type)).toEqual(["expense", "income", "expense"]);
    expect(result.rows[0]).toMatchObject({
      date: "2026-12-01",
      amount: 64.2,
      description: "WHOLE FOODS MARKET",
    });
    expect(result.rows[1].amount).toBe(250);
    expect(result.dayFirst).toBe(false);
  });

  it("detects an Indian day-first export with debit and credit columns", () => {
    const result = parseStatement(HDFC, "hdfc.csv");
    expect(result.header[0]).toBe("Date");
    expect(result.rows).toHaveLength(2);
    expect(result.rows.map((row) => [row.date, row.type, row.amount])).toEqual([
      ["2026-12-01", "expense", 450],
      ["2026-12-25", "income", 90000],
    ]);
    expect(result.rows[0].description).toBe("UPI-SWIGGY");
    expect(result.dayFirst).toBe(true);
  });

  it("reads Monzo's started/completed dates and signed amounts", () => {
    const result = parseStatement(MONZO, "monzo.csv");
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({ date: "2026-11-02", type: "expense", amount: 12.34 });
    expect(result.rows[1]).toMatchObject({ date: "2026-11-03", type: "income", amount: 1500 });
  });

  it("reads a UK export with separate debit and credit columns", () => {
    const result = parseStatement(NATWEST, "natwest.csv");
    expect(result.rows.map((row) => [row.date, row.type, row.amount])).toEqual([
      ["2026-12-31", "expense", 24.5],
      ["2027-01-02", "income", 15],
    ]);
  });
});

describe("parseCsvWithColumns", () => {
  it("re-reads the same file with a user-chosen mapping", () => {
    const header = CHASE.split("\n")[0].split(",");
    const columns = {
      date: 1,
      description: 2,
      amount: 5,
      debit: -1,
      credit: -1,
      type: 4,
    };
    const result = parseCsvWithColumns(CHASE, columns, false);
    expect(result.rows[0].date).toBe("2026-12-02");
    expect(result.rows[0].description).toBe("WHOLE FOODS MARKET");
    expect(header).toHaveLength(7);
  });
});

describe("saved import profiles", () => {
  it("matches a saved layout only on the exact header", () => {
    const header = CHASE.split("\n")[0].split(",");
    const profile = {
      id: "map-1",
      name: "Chase",
      headerKey: headerKey(header),
      columns: { date: 0, description: 2, amount: 5, debit: -1, credit: -1, type: 4 },
      dayFirst: false,
    };
    expect(profileForHeader([profile], header)?.id).toBe("map-1");
    expect(profileForHeader([profile], ["Date", "Description", "Amount"])).toBeUndefined();
  });
});

describe("parseStatementText", () => {
  it("reads dated lines with amounts from extracted PDF text", () => {
    const result = parseStatementText(
      `Statement period 01 Nov - 30 Nov
Nov 02, 2026   WHOLE FOODS #123   -$64.20
Nov 03, 2026   PAYROLL ACME   $2,500.00
Page 1 of 2`,
    );
    expect(result.format).toBe("pdf");
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      date: "2026-11-02",
      amount: 64.2,
      type: "expense",
      description: "WHOLE FOODS #123",
    });
    expect(result.rows[1]).toMatchObject({ type: "income", amount: 2500 });
  });

  it("explains when a PDF has no readable rows", () => {
    const result = parseStatementText("Account summary\nBalance 1,234.00");
    expect(result.rows).toHaveLength(0);
    expect(result.warnings[0]).toMatch(/scanned PDFs/i);
  });
});
