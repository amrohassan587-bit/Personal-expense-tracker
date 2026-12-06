import { describe, expect, it } from "vitest";
import type { AppState, Recurring } from "../types";
import { todayISO } from "./format";
import {
  advanceRecurring,
  cashflowForecast,
  dueDates,
  forecastEntries,
  occurrencesBetween,
} from "./recurring";

const bill = (partial: Partial<Recurring> = {}): Recurring => ({
  id: "rec-test",
  name: "Test bill",
  amount: 10,
  type: "expense",
  categoryId: "food",
  accountId: "checking",
  frequency: "monthly",
  nextDate: "2026-12-06",
  active: true,
  ...partial,
});

const state = (recurring: Recurring[], openingBalance = 1000): AppState => ({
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
    { id: "checking", name: "Everyday", kind: "checking", color: "#000", openingBalance },
  ],
  categories: [{ id: "food", name: "Dining", type: "expense", icon: "tag", color: "#000" }],
  transactions: [],
  budgets: [],
  recurring,
  goals: [],
  rules: [],
  importProfiles: [],
});

describe("advanceRecurring", () => {
  it("moves a date forward by the bill frequency", () => {
    expect(advanceRecurring("2026-12-06", "weekly")).toBe("2026-12-13");
    expect(advanceRecurring("2026-12-06", "monthly")).toBe("2027-01-06");
    expect(advanceRecurring("2026-12-06", "yearly")).toBe("2027-12-06");
  });
});

describe("dueDates", () => {
  it("backfills every period since the last posted date", () => {
    expect(dueDates(bill({ nextDate: "2026-10-01" }), "2026-12-06")).toEqual([
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
    ]);
  });

  it("returns nothing for a paused bill or a future date", () => {
    expect(dueDates(bill({ active: false }), "2026-12-06")).toEqual([]);
    expect(dueDates(bill({ nextDate: "2027-01-02" }), "2026-12-06")).toEqual([]);
  });
});

describe("occurrencesBetween", () => {
  it("counts each scheduled charge inside the window", () => {
    expect(
      occurrencesBetween(bill({ frequency: "weekly", nextDate: "2026-12-10" }), "2026-12-06", "2027-01-05"),
    ).toEqual(["2026-12-10", "2026-12-17", "2026-12-24", "2026-12-31"]);
  });

  it("treats an overdue bill as owed at the start of the window", () => {
    expect(occurrencesBetween(bill({ nextDate: "2026-11-01" }), "2026-12-06", "2026-12-31")).toEqual([
      "2026-12-06",
    ]);
  });
});

describe("cashflowForecast", () => {
  it("projects the balance from scheduled bills only", () => {
    const value = state([bill({ frequency: "weekly", nextDate: todayISO() })]);
    const forecast = cashflowForecast(value);
    expect(forecast.map((horizon) => horizon.days)).toEqual([30, 60, 90]);
    expect(forecast.map((horizon) => horizon.count)).toEqual([5, 9, 13]);
    expect(forecast.map((horizon) => horizon.expense)).toEqual([50, 90, 130]);
    expect(forecast.map((horizon) => horizon.balance)).toEqual([950, 910, 870]);
  });

  it("adds recurring income and ignores paused bills", () => {
    const value = state([
      bill({ frequency: "weekly", nextDate: todayISO() }),
      bill({ id: "rec-salary", type: "income", frequency: "weekly", nextDate: todayISO(), amount: 100 }),
      bill({ id: "rec-paused", active: false, nextDate: todayISO() }),
    ]);
    const thirty = cashflowForecast(value)[0];
    expect(thirty.income).toBe(500);
    expect(thirty.expense).toBe(50);
    expect(thirty.balance).toBe(1450);
  });
});

describe("forecastEntries", () => {
  it("lists scheduled entries soonest first", () => {
    const value = state([
      bill({ id: "late", name: "Late", nextDate: "2026-12-20", frequency: "yearly" }),
      bill({ id: "soon", name: "Soon", nextDate: "2026-12-08", frequency: "yearly" }),
    ]);
    const entries = forecastEntries(value, 30).filter((entry) => entry.date >= todayISO());
    expect(entries[0]?.name).toBe("Soon");
  });
});
