import type { AppState, Account, Budget, Category, Transaction, TxType } from "../types";
import { addMonthsToKey, daysElapsed, monthOf, parseISO } from "./format";

export const sum = (values: number[]): number =>
  values.reduce((total, value) => total + value, 0);

export function monthTransactions(state: AppState, key: string): Transaction[] {
  return state.transactions.filter((t) => monthOf(t.date) === key);
}

export function totals(txs: Transaction[]): { income: number; expense: number; net: number } {
  const income = sum(txs.filter((t) => t.type === "income").map((t) => t.amount));
  const expense = sum(txs.filter((t) => t.type === "expense").map((t) => t.amount));
  return { income, expense, net: income - expense };
}

export function accountBalance(account: Account, txs: Transaction[]): number {
  let balance = account.openingBalance;
  for (const t of txs) {
    if (t.accountId !== account.id) continue;
    balance += t.type === "income" ? t.amount : -t.amount;
  }
  return balance;
}

export function totalBalance(state: AppState): number {
  return sum(state.accounts.map((a) => accountBalance(a, state.transactions)));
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
  const total = sum(txs.filter((t) => t.type === type).map((t) => t.amount));
  const map = new Map<string, { amount: number; count: number }>();
  for (const t of txs) {
    if (t.type !== type) continue;
    const entry = map.get(t.categoryId) ?? { amount: 0, count: 0 };
    entry.amount += t.amount;
    entry.count += 1;
    map.set(t.categoryId, entry);
  }
  return [...map.entries()]
    .map(([categoryId, value]) => {
      const category =
        state.categories.find((c) => c.id === categoryId) ??
        ({ id: categoryId, name: categoryId, type, icon: "tag", color: "#8e8e93" } as Category);
      return {
        category,
        amount: value.amount,
        count: value.count,
        share: total > 0 ? value.amount / total : 0,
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
  const rows: BudgetRow[] = [];
  for (const budget of state.budgets) {
    const category = state.categories.find((c) => c.id === budget.categoryId);
    if (!category) continue;
    const spent = sum(
      txs
        .filter((t) => t.type === "expense" && t.categoryId === budget.categoryId)
        .map((t) => t.amount),
    );
    rows.push({
      budget,
      category,
      spent,
      pct: budget.amount > 0 ? spent / budget.amount : 0,
      remaining: budget.amount - spent,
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

export function weekdayTotals(state: AppState, keys: string[]): number[] {
  const buckets = new Array(7).fill(0) as number[];
  for (const t of state.transactions) {
    if (t.type !== "expense" || !keys.includes(monthOf(t.date))) continue;
    const day = (parseISO(t.date).getDay() + 6) % 7; // Monday first
    buckets[day] += t.amount;
  }
  const months = Math.max(1, keys.length);
  return buckets.map((total) => total / months);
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
