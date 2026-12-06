import { describe, expect, it } from "vitest";
import type { AppState, Transaction } from "../types";
import { accountBalance, budgetRows, spendWithCategories, totals } from "./compute";

const tx = (partial: Partial<Transaction> & Pick<Transaction, "id" | "type" | "amount">): Transaction => ({
  categoryId: "food",
  accountId: "checking",
  date: "2026-11-10",
  note: "",
  ...partial,
});

const state = (transactions: Transaction[]): AppState => ({
  schemaVersion: 4,
  settings: {
    currency: "USD",
    theme: "system",
    name: "Test",
    autoBackup: true,
    onboarded: true,
    autoPostBills: true,
  },
  accounts: [
    { id: "checking", name: "Everyday", kind: "checking", color: "#000", openingBalance: 1000 },
    { id: "savings", name: "Savings", kind: "savings", color: "#000", openingBalance: 500 },
  ],
  categories: [
    { id: "food", name: "Dining", type: "expense", icon: "tag", color: "#000" },
    { id: "groceries", name: "Groceries", type: "expense", icon: "tag", color: "#000" },
    { id: "salary", name: "Salary", type: "income", icon: "tag", color: "#000" },
  ],
  transactions,
  budgets: [{ categoryId: "food", amount: 100 }],
  recurring: [],
  goals: [],
  rules: [],
  importProfiles: [],
});

describe("totals", () => {
  it("counts income and expenses but not transfers", () => {
    const value = totals([
      tx({ id: "a", type: "expense", amount: 25 }),
      tx({ id: "b", type: "income", amount: 100 }),
      tx({ id: "c", type: "transfer", amount: 400, toAccountId: "savings" }),
    ]);
    expect(value).toEqual({ income: 100, expense: 25, net: 75 });
  });

  it("sums cents exactly", () => {
    const rows = Array.from({ length: 100 }, (_, i) => tx({ id: `t${i}`, type: "expense", amount: 0.1 }));
    expect(totals(rows).expense).toBe(10);
  });
});

describe("accountBalance", () => {
  it("moves money between accounts on a transfer", () => {
    const value = state([
      tx({ id: "c", type: "transfer", amount: 400, toAccountId: "savings" }),
    ]);
    expect(accountBalance(value.accounts[0], value.transactions)).toBe(600);
    expect(accountBalance(value.accounts[1], value.transactions)).toBe(900);
  });
});

describe("splits", () => {
  it("attributes each split leg to its own category", () => {
    const value = state([
      tx({
        id: "s",
        type: "expense",
        amount: 60,
        categoryId: "other",
        splits: [
          { categoryId: "food", amount: 20 },
          { categoryId: "groceries", amount: 40 },
        ],
      }),
    ]);
    const byCategory = Object.fromEntries(
      spendWithCategories(value, value.transactions).map((row) => [row.category.id, row.amount]),
    );
    expect(byCategory).toEqual({ food: 20, groceries: 40 });
    expect(totals(value.transactions).expense).toBe(60);
    expect(budgetRows(value, "2026-11")[0].spent).toBe(20);
  });
});
