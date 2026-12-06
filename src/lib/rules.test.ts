import { describe, expect, it } from "vitest";
import type { AppState, Rule, Transaction } from "../types";
import {
  applyRulesToTransactions,
  countRuleMatches,
  matchingRule,
  ruleCategoryId,
} from "./rules";

const tx = (partial: Partial<Transaction> & Pick<Transaction, "id" | "note">): Transaction => ({
  type: "expense",
  amount: 20,
  categoryId: "food",
  accountId: "checking",
  date: "2026-12-01",
  ...partial,
});

const state = (transactions: Transaction[], rules: Rule[]): AppState => ({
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
    { id: "food", name: "Dining", type: "expense", icon: "tag", color: "#000" },
    { id: "groceries", name: "Groceries", type: "expense", icon: "tag", color: "#000" },
    { id: "shopping", name: "Shopping", type: "expense", icon: "tag", color: "#000" },
    { id: "salary", name: "Salary", type: "income", icon: "tag", color: "#000" },
  ],
  transactions,
  budgets: [],
  recurring: [],
  goals: [],
  rules,
  importProfiles: [],
});

const rules: Rule[] = [
  { id: "r1", pattern: "amazon", categoryId: "shopping" },
  { id: "r2", pattern: "amazon marketplace", categoryId: "groceries" },
];

describe("matchingRule", () => {
  it("matches case-insensitively and prefers the longest phrase", () => {
    expect(matchingRule(rules, "AMAZON MKTPLACE PMTS")?.id).toBe("r1");
    expect(matchingRule(rules, "Amazon Marketplace order")?.id).toBe("r2");
    expect(matchingRule(rules, "Corner bakery")).toBeUndefined();
    expect(matchingRule(rules, "   ")).toBeUndefined();
  });
});

describe("ruleCategoryId", () => {
  it("only applies a category to a transaction of the same type", () => {
    const value = state([], [{ id: "r3", pattern: "payroll", categoryId: "salary" }]);
    expect(ruleCategoryId(value.rules, value.categories, "ACME payroll", "income")).toBe("salary");
    expect(ruleCategoryId(value.rules, value.categories, "ACME payroll", "expense")).toBeUndefined();
  });
});

describe("applyRulesToTransactions", () => {
  it("recategorises matching entries but leaves splits and transfers alone", () => {
    const split: Transaction = tx({
      id: "split",
      note: "Amazon Marketplace",
      splits: [{ categoryId: "food", amount: 20 }],
    });
    const transfer: Transaction = tx({ id: "move", note: "Amazon transfer", type: "transfer" });
    const plain = tx({ id: "plain", note: "Amazon Marketplace" });
    const untouched = tx({ id: "other", note: "Corner bakery" });
    const value = state([split, transfer, plain, untouched], rules);
    const result = applyRulesToTransactions(value);
    expect(result.find((item) => item.id === "split")?.categoryId).toBe("food");
    expect(result.find((item) => item.id === "move")?.categoryId).toBe("food");
    expect(result.find((item) => item.id === "plain")?.categoryId).toBe("groceries");
    expect(result.find((item) => item.id === "other")?.categoryId).toBe("food");
  });
});

describe("countRuleMatches", () => {
  it("counts stored entries the rule would touch", () => {
    const value = state(
      [
        tx({ id: "a", note: "Amazon order" }),
        tx({ id: "b", note: "amazon marketplace" }),
        tx({ id: "c", note: "Amazon", type: "income" }),
      ],
      rules,
    );
    expect(countRuleMatches(value, rules[0])).toBe(2);
  });
});
