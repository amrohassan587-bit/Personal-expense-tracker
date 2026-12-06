import { describe, expect, it } from "vitest";
import type { AppState, Transaction } from "../types";
import { markDuplicates, parseDateValue, parseStatement, toTransactions } from "./importer";

const state = (transactions: Transaction[] = []): AppState => ({
  schemaVersion: 3,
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
