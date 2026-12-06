import type { AppState, Recurring } from "../types";
import { addDays, addMonths, addYears, todayISO } from "./format";
import { toCents } from "./money";
import { totalBalance } from "./compute";

/** How many missed occurrences one bill may backfill on a single launch. */
const MAX_BACKFILL = 24;

export function advanceRecurring(dateISO: string, frequency: Recurring["frequency"]): string {
  if (frequency === "weekly") return addDays(dateISO, 7);
  if (frequency === "yearly") return addYears(dateISO, 1);
  return addMonths(dateISO, 1);
}

/** Dates up to `today` that this bill is still owed for. */
export function dueDates(item: Recurring, today = todayISO()): string[] {
  if (!item.active) return [];
  const dates: string[] = [];
  let cursor = item.nextDate;
  while (cursor <= today && dates.length < MAX_BACKFILL) {
    dates.push(cursor);
    cursor = advanceRecurring(cursor, item.frequency);
  }
  return dates;
}

export function dueOccurrences(state: AppState, today = todayISO()): { item: Recurring; dates: string[] }[] {
  return state.recurring
    .map((item) => ({ item, dates: dueDates(item, today) }))
    .filter((entry) => entry.dates.length > 0);
}

/** Dates in [from, to] for one bill, including anything already overdue. */
export function occurrencesBetween(item: Recurring, fromISO: string, toISO: string): string[] {
  const dates: string[] = [];
  let cursor = item.nextDate;
  let guard = 0;
  if (cursor < fromISO) {
    // An unpaid bill is money owed now, so the window starts with it.
    dates.push(fromISO);
    while (cursor <= fromISO && guard++ < MAX_BACKFILL) {
      cursor = advanceRecurring(cursor, item.frequency);
    }
  }
  guard = 0;
  while (cursor <= toISO && guard++ < 120) {
    dates.push(cursor);
    cursor = advanceRecurring(cursor, item.frequency);
  }
  return dates;
}

export function nextDateAfter(dateISO: string, frequency: Recurring["frequency"], count: number): string {
  let cursor = dateISO;
  for (let i = 0; i < count; i++) cursor = advanceRecurring(cursor, frequency);
  return cursor;
}

export interface ForecastHorizon {
  days: number;
  income: number;
  expense: number;
  net: number;
  /** Today's balance plus every scheduled income and bill inside the window. */
  balance: number;
  count: number;
  /** The largest single outgoing payment, useful for spotting a tight week. */
  largestBill: number;
}

/**
 * Projects the balance forward from today using only active recurring entries.
 * Ordinary transactions are not guessed at, so the number is a floor, not a promise.
 */
export function cashflowForecast(state: AppState, horizons: number[] = [30, 60, 90]): ForecastHorizon[] {
  const today = todayISO();
  const start = totalBalance(state);
  return horizons.map((days) => {
    const end = addDays(today, days);
    let incomeCents = 0;
    let expenseCents = 0;
    let count = 0;
    let largestBillCents = 0;
    for (const item of state.recurring) {
      if (!item.active) continue;
      const dates = occurrencesBetween(item, today, end);
      count += dates.length;
      const cents = toCents(item.amount) * dates.length;
      if (item.type === "income") {
        incomeCents += cents;
      } else {
        expenseCents += cents;
        largestBillCents = Math.max(largestBillCents, toCents(item.amount));
      }
    }
    const net = (incomeCents - expenseCents) / 100;
    return {
      days,
      income: incomeCents / 100,
      expense: expenseCents / 100,
      net,
      balance: start + net,
      count,
      largestBill: largestBillCents / 100,
    };
  });
}

export interface ForecastEntry {
  id: string;
  date: string;
  name: string;
  amount: number;
  type: Recurring["type"];
  frequency: Recurring["frequency"];
  accountId: string;
  categoryId: string;
}

/** Every scheduled entry in the next `days` days, soonest first. */
export function forecastEntries(state: AppState, days = 30): ForecastEntry[] {
  const today = todayISO();
  const end = addDays(today, days);
  const entries: ForecastEntry[] = [];
  for (const item of state.recurring) {
    if (!item.active) continue;
    for (const date of occurrencesBetween(item, today, end)) {
      entries.push({
        id: `${item.id}-${date}`,
        date,
        name: item.name,
        amount: item.amount,
        type: item.type,
        frequency: item.frequency,
        accountId: item.accountId,
        categoryId: item.categoryId,
      });
    }
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
