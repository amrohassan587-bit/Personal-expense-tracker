import type {
  AppState,
  Account,
  Budget,
  Category,
  Transaction,
  TxType,
} from "../types";
import { addMonthsToKey, daysElapsed, monthOf, parseISO } from "./format";
import { fromCents, sumMoney, toCents } from "./money";

/** Sums currency values in integer cents so totals never drift. */
export const sum = (values: number[]): number => sumMoney(values);

export const isTransfer = (tx: Transaction): boolean => tx.type === "transfer";

/** Net effect of a transaction on the user's overall balance. Transfers net to zero. */
export function netEffect(tx: Transaction): number {
  if (tx.type === "transfer") return 0;
  return tx.type === "income" ? tx.amount : -tx.amount;
}

/**
 * Category legs of an expense. A split transaction contributes one leg per split,
 * so budgets and category charts reflect where the money actually went.
 */
export function expenseParts(tx: Transaction): { categoryId: string; amount: number }[] {
  if (tx.type !== "expense") return [];
  if (tx.splits && tx.splits.length > 0) {
    return tx.splits
      .filter((split) => split.amount > 0 && split.categoryId)
      .map((split) => ({ categoryId: split.categoryId, amount: split.amount }));
  }
  return [{ categoryId: tx.categoryId, amount: tx.amount }];
}

export function monthTransactions(state: AppState, key: string): Transaction[] {
  return state.transactions.filter((t) => monthOf(t.date) === key);
}

export function totals(txs: Transaction[]): { income: number; expense: number; net: number } {
  const income = sum(txs.filter((t) => t.type === "income").map((t) => t.amount));
  const expense = sum(txs.filter((t) => t.type === "expense").map((t) => t.amount));
  return { income, expense, net: fromCents(toCents(income) - toCents(expense)) };
}

export function accountBalance(account: Account, txs: Transaction[]): number {
  let cents = toCents(account.openingBalance);
  for (const t of txs) {
    if (t.type === "transfer") {
      if (t.accountId === account.id) cents -= toCents(t.amount);
      if (t.toAccountId === account.id) cents += toCents(t.amount);
      continue;
    }
    if (t.accountId !== account.id) continue;
    cents += t.type === "income" ? toCents(t.amount) : -toCents(t.amount);
  }
  return fromCents(cents);
}

export function totalBalance(state: AppState): number {
  return sum(state.accounts.map((a) => accountBalance(a, state.transactions)));
}

export function accountTransferCount(state: AppState, accountId: string): number {
  return state.transactions.filter(
    (t) => t.type === "transfer" && (t.accountId === accountId || t.toAccountId === accountId),
  ).length;
}

export interface CategoryTotal {
  category: Category;
  amount: number;
  count: number;
  share: number;
}

export function spendWithCategories(
  state: AppState,
  txs: Transaction[],
  type: TxType = "expense",
): CategoryTotal[] {
  const map = new Map<string, { cents: number; count: number }>();
  let totalCents = 0;
  for (const t of txs) {
    if (type === "expense") {
      for (const part of expenseParts(t)) {
        const entry = map.get(part.categoryId) ?? { cents: 0, count: 0 };
        entry.cents += toCents(part.amount);
        entry.count += 1;
        totalCents += toCents(part.amount);
        map.set(part.categoryId, entry);
      }
    } else if (t.type === "income") {
      const entry = map.get(t.categoryId) ?? { cents: 0, count: 0 };
      entry.cents += toCents(t.amount);
      entry.count += 1;
      totalCents += toCents(t.amount);
      map.set(t.categoryId, entry);
    }
  }
  return [...map.entries()]
    .map(([categoryId, value]) => {
      const category =
        state.categories.find((c) => c.id === categoryId) ??
        ({ id: categoryId, name: categoryId, type, icon: "tag", color: "#8e8e93" } as Category);
      return {
        category,
        amount: fromCents(value.cents),
        count: value.count,
        share: totalCents > 0 ? value.cents / totalCents : 0,
      };
    })
    .sort((a, b) => b.amount - a.amount);
}

export interface BudgetRow {
  budget: Budget;
  category: Category;
  spent: number;
  pct: number;
  remaining: number;
}

export function budgetRows(state: AppState, key: string): BudgetRow[] {
  const txs = monthTransactions(state, key);
  const spentByCategory = new Map<string, number>();
  for (const tx of txs) {
    for (const part of expenseParts(tx)) {
      spentByCategory.set(
        part.categoryId,
        (spentByCategory.get(part.categoryId) ?? 0) + toCents(part.amount),
      );
    }
  }
  const rows: BudgetRow[] = [];
  for (const budget of state.budgets) {
    const category = state.categories.find((c) => c.id === budget.categoryId);
    if (!category) continue;
    const cents = spentByCategory.get(budget.categoryId) ?? 0;
    const limit = toCents(budget.amount);
    rows.push({
      budget,
      category,
      spent: fromCents(cents),
      pct: limit > 0 ? cents / limit : 0,
      remaining: fromCents(limit - cents),
    });
  }
  return rows.sort((a, b) => b.pct - a.pct);
}

export interface MonthPoint {
  key: string;
  income: number;
  expense: number;
  net: number;
}

export function monthlySeries(state: AppState, endKey: string, count: number): MonthPoint[] {
  const points: MonthPoint[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const key = addMonthsToKey(endKey, -i);
    const { income, expense, net } = totals(monthTransactions(state, key));
    points.push({ key, income, expense, net });
  }
  return points;
}

export function savingsRate(income: number, expense: number): number {
  if (income <= 0) return 0;
  return (income - expense) / income;
}

export function changePct(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? null : 0;
  return (current - previous) / previous;
}

export function averageDailySpend(state: AppState, key: string): number {
  const txs = monthTransactions(state, key);
  const spent = totals(txs).expense;
  const elapsed = Math.max(1, daysElapsed(key));
  return spent / elapsed;
}

/** Income left after spending, divided by the days left in the month. */
export function safeToSpend(state: AppState, key: string): { perDay: number; remaining: number } {
  const { income, expense } = totals(monthTransactions(state, key));
  const today = new Date();
  const isCurrent = key === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const daysLeft = isCurrent
    ? Math.max(
        1,
        new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate() - today.getDate() + 1,
      )
    : 0;
  const remaining = Math.max(0, income - expense);
  return { perDay: daysLeft > 0 ? remaining / daysLeft : 0, remaining };
}

export function weekdayTotals(state: AppState, keys: string[]): number[] {
  const buckets = new Array(7).fill(0) as number[];
  for (const t of state.transactions) {
    if (t.type !== "expense" || !keys.includes(monthOf(t.date))) continue;
    const day = (parseISO(t.date).getDay() + 6) % 7; // Monday first
    for (const part of expenseParts(t)) buckets[day] += toCents(part.amount);
  }
  const months = Math.max(1, keys.length);
  return buckets.map((cents) => fromCents(cents) / months);
}

export function biggestExpenses(txs: Transaction[], limit = 5): Transaction[] {
  return txs
    .filter((t) => t.type === "expense")
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit);
}

export function recurringMonthlyTotal(state: AppState): number {
  return sum(
    state.recurring
      .filter((r) => r.active && r.type === "expense")
      .map((r) => {
        if (r.frequency === "weekly") return (r.amount * 52) / 12;
        if (r.frequency === "yearly") return r.amount / 12;
        return r.amount;
      }),
  );
}

export function upcomingRecurring(state: AppState, limit = 5) {
  return [...state.recurring]
    .filter((r) => r.active)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate))
    .slice(0, limit);
}

export function totalSaved(state: AppState): number {
  return sum(state.goals.map((g) => g.saved));
}
