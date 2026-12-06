import { describe, expect, it } from "vitest";
import type { AppState, Recurring, Transaction } from "../types";
import { detectSubscriptions } from "./detect";
import { addMonths, todayISO } from "./format";

const charge = (id: string, date: string, amount: number, note: string): Transaction => ({
  id,
  type: "expense",
  amount,
  categoryId: "subscriptions",
  accountId: "credit",
  date,
  note,
});

const state = (transactions: Transaction[], recurring: Recurring[] = []): AppState => ({
  schemaVersion: 4,
  settings: {
    currency: "USD",
    theme: "system",
    name: "Test",
    autoBackup: true,
    onboarded: true,
    autoPostBills: true,
  },
  accounts: [{ id: "credit", name: "Card", kind: "credit", color: "#000", openingBalance: 0 }],
  categories: [
    { id: "subscriptions", name: "Subscriptions", type: "expense", icon: "tag", color: "#000" },
  ],
  transactions,
  budgets: [],
  recurring,
  goals: [],
  rules: [],
  importProfiles: [],
});

const monthlyCharges = (note: string, amount = 15.49) =>
  [5, 4, 3, 2].map((monthsBack, index) =>
    charge(`c${index}`, addMonths(todayISO(), -monthsBack), amount, note),
  );

describe("detectSubscriptions", () => {
  it("finds a monthly charge that repeats", () => {
    const found = detectSubscriptions(state(monthlyCharges("NETFLIX.COM")));
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ frequency: "monthly", amount: 15.49 });
    expect(found[0].occurrences).toBe(4);
  });

  it("ignores charges that are already tracked", () => {
    const tracked: Recurring = {
      id: "rec-1",
      name: "Netflix",
      amount: 15.49,
      type: "expense",
      categoryId: "subscriptions",
      accountId: "credit",
      frequency: "monthly",
      nextDate: todayISO(),
      active: true,
    };
    expect(detectSubscriptions(state(monthlyCharges("NETFLIX.COM"), [tracked]))).toHaveLength(0);
  });

  it("ignores one-off spending", () => {
    const rows = [
      charge("a", addMonths(todayISO(), -1), 42, "Sushi Ko"),
      charge("b", addMonths(todayISO(), -2), 18, "Uber"),
      charge("c", addMonths(todayISO(), -3), 90, "IKEA"),
    ];
    expect(detectSubscriptions(state(rows))).toHaveLength(0);
  });

  it("reports a price increase", () => {
    const rows = [
      charge("a", addMonths(todayISO(), -4), 10, "SPOTIFY"),
      charge("b", addMonths(todayISO(), -3), 10, "SPOTIFY"),
      charge("c", addMonths(todayISO(), -2), 12, "SPOTIFY"),
      charge("d", addMonths(todayISO(), -1), 12, "SPOTIFY"),
    ];
    const found = detectSubscriptions(state(rows));
    expect(found[0].priceChange).toBeGreaterThan(0);
    expect(found[0].amount).toBe(12);
  });
});
