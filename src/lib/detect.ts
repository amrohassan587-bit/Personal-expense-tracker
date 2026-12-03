import type { AppState, Frequency, Transaction } from "../types";
import { addDays, todayISO } from "./format";
import { normalizePayee } from "./importer";
import { roundMoney } from "./money";

/**
 * Finds charges that repeat on a schedule but are not yet tracked as bills, so
 * forgotten subscriptions (and quiet price rises) show up without any bank link.
 */
export interface DetectedSubscription {
  id: string;
  name: string;
  amount: number;
  previousAmount?: number;
  frequency: Frequency;
  occurrences: number;
  lastDate: string;
  nextDate: string;
  categoryId: string;
  accountId: string;
  confidence: number;
  priceChange: number | null;
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
};

const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

function frequencyFor(days: number): Frequency | null {
  if (days >= 5 && days <= 9) return "weekly";
  if (days >= 26 && days <= 35) return "monthly";
  if (days >= 350 && days <= 400) return "yearly";
  return null;
}

function advance(dateISO: string, frequency: Frequency): string {
  if (frequency === "weekly") return addDays(dateISO, 7);
  if (frequency === "yearly") return addDays(dateISO, 365);
  return addDays(dateISO, 30);
}

export function displayPayee(note: string): string {
  const cleaned = note
    .replace(/\s{2,}/g, " ")
    .replace(/^(pos|debit|card)\s+/i, "")
    .trim();
  if (!cleaned) return "Untitled charge";
  return cleaned
    .split(" ")
    .map((word) => (word.length > 3 ? word[0].toUpperCase() + word.slice(1) : word.toUpperCase()))
    .join(" ")
    .slice(0, 40);
}

export function detectSubscriptions(state: AppState): DetectedSubscription[] {
  const cutoff = addDays(todayISO(), -400);
  const groups = new Map<string, Transaction[]>();
  for (const tx of state.transactions) {
    if (tx.type !== "expense" || tx.date < cutoff) continue;
    const key = normalizePayee(tx.note);
    if (key.length < 3) continue;
    const bucket = groups.get(key) ?? [];
    bucket.push(tx);
    groups.set(key, bucket);
  }

  const tracked = state.recurring
    .map((item) => normalizePayee(item.name))
    .filter((name) => name.length >= 4);
  // "Netflix" should cover "NETFLIX.COM", and "Home internet" should cover "Internet".
  const isTracked = (key: string) =>
    tracked.some(
      (name) =>
        key === name ||
        (key.length >= 4 && key.includes(name)) ||
        (name.length >= 4 && name.includes(key)),
    );
  const found: DetectedSubscription[] = [];

  for (const [key, txs] of groups) {
    if (isTracked(key) || txs.length < 3) continue;
    const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
    const intervals = sorted.slice(1).map((tx, index) => daysBetween(sorted[index].date, tx.date));
    if (intervals.some((days) => days <= 0)) continue;
    const typical = median(intervals);
    const frequency = frequencyFor(typical);
    if (!frequency) continue;

    // Most gaps should match the cadence; a couple of odd ones are fine.
    const matching = intervals.filter((days) => Math.abs(days - typical) <= Math.max(3, typical * 0.2)).length;
    if (matching / intervals.length < 0.6) continue;

    const amounts = sorted.map((tx) => tx.amount);
    const typicalAmount = median(amounts);
    const recent = amounts.slice(-3);
    const recentMedian = median(recent);
    const amountsConsistent = recent.every(
      (amount) => Math.abs(amount - recentMedian) <= Math.max(1, recentMedian * 0.3),
    );
    if (!amountsConsistent) continue;
    if (typicalAmount < 1) continue;

    const earlier = median(amounts.slice(0, -1));
    const priceChange =
      earlier > 0 && Math.abs(amounts[amounts.length - 1] - earlier) > Math.max(0.5, earlier * 0.02)
        ? (amounts[amounts.length - 1] - earlier) / earlier
        : null;

    const last = sorted[sorted.length - 1];
    let nextDate = advance(last.date, frequency);
    for (let guard = 0; guard < 24 && nextDate < todayISO(); guard++) {
      nextDate = advance(nextDate, frequency);
    }

    const categoryCounts = new Map<string, number>();
    for (const tx of sorted) {
      categoryCounts.set(tx.categoryId, (categoryCounts.get(tx.categoryId) ?? 0) + 1);
    }
    const categoryId = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "subscriptions";

    found.push({
      id: `det-${key.replace(/\s+/g, "-")}`,
      name: displayPayee(last.note) || displayPayee(key),
      amount: roundMoney(recentMedian),
      previousAmount: priceChange !== null ? roundMoney(earlier) : undefined,
      frequency,
      occurrences: sorted.length,
      lastDate: last.date,
      nextDate,
      categoryId,
      accountId: last.accountId,
      confidence: Math.min(
        0.99,
        0.45 + Math.min(0.3, (sorted.length - 3) * 0.1) + Math.min(0.24, matching / intervals.length / 5),
      ),
      priceChange,
    });
  }

  return found.sort((a, b) => b.amount - a.amount);
}
