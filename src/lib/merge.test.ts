import { describe, expect, it } from "vitest";
import type { AppState, Transaction } from "../types";
import { previewMerge } from "./merge";

const tx = (partial: Partial<Transaction> & Pick<Transaction, "id" | "date" | "note">): Transaction => ({
  type: "expense",
  amount: 25,
  categoryId: "food",
  accountId: "checking",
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
  accounts: [{ id: "checking", name: "Everyday", kind: "checking", color: "#000", openingBalance: 0 }],
  categories: [{ id: "food", name: "Dining", type: "expense", icon: "tag", color: "#000" }],
  transactions,
  budgets: [],
  recurring: [],
  goals: [],
  rules: [],
  importProfiles: [],
});

describe("previewMerge", () => {
  it("counts only the rows a merge would actually add", () => {
    const current = state([
      tx({ id: "a", date: "2026-12-01", note: "Whole Foods" }),
      tx({ id: "b", date: "2026-12-02", note: "Netflix", externalId: "ext-1" }),
    ]);
    const incoming = state([
      // same id
      tx({ id: "a", date: "2026-12-01", note: "Whole Foods" }),
      // same external id, different local id
      tx({ id: "c", date: "2026-12-02", note: "Netflix", externalId: "ext-1" }),
      // same signature but a fresh id (imported on another device)
      tx({ id: "d", date: "2026-12-01", note: "whole foods" }),
      // genuinely new
      tx({ id: "e", date: "2026-12-03", note: "Corner bakery" }),
    ]);
    const diff = previewMerge(current, incoming);
    expect(diff.transactionsAdded).toBe(1);
    expect(diff.transactionsSkipped).toBe(3);
  });

  it("reports records that only exist in the backup", () => {
    const current = state([]);
    const incoming: Partial<AppState> = {
      ...state([]),
      accounts: [
        { id: "checking", name: "Everyday", kind: "checking", color: "#000", openingBalance: 0 },
        { id: "savings", name: "Savings", kind: "savings", color: "#000", openingBalance: 0 },
      ],
      budgets: [{ categoryId: "food", amount: 200 }],
      rules: [{ id: "r1", pattern: "amazon", categoryId: "food" }],
    };
    const diff = previewMerge(current, incoming);
    expect(diff.accountsAdded).toBe(1);
    expect(diff.budgetsAdded).toBe(1);
    expect(diff.rulesAdded).toBe(1);
    expect(diff.transactionsAdded).toBe(0);
  });
});
