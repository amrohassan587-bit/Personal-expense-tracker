import type { AppState, Transaction } from "../types";
import { transactionSignature } from "./importer";

/**
 * Merging is what makes moving between devices safe, so the dedupe rules live in
 * one place: the reducer applies them and the restore sheet previews them.
 */

/** Adds records by id: existing entries win, new ones are appended. */
export function mergeById<T extends { id: string }>(current: T[], incoming: T[] | undefined): T[] {
  if (!incoming || incoming.length === 0) return current;
  const seen = new Set(current.map((item) => item.id));
  return [...current, ...incoming.filter((item) => item && item.id && !seen.has(item.id))];
}

/**
 * Drops duplicates that can appear when restoring a backup from another device:
 * same id, same imported external id, or the same date/amount/payee signature.
 * Existing entries always win.
 */
export function mergeTransactions(
  current: Transaction[],
  incoming: Transaction[] | undefined,
): Transaction[] {
  if (!incoming || incoming.length === 0) return current;
  const seenIds = new Set(current.map((item) => item.id));
  const seenExternal = new Set(
    current.map((item) => item.externalId).filter((value): value is string => !!value),
  );
  const seenSignatures = new Set(current.map((item) => transactionSignature(item)));
  const additions: Transaction[] = [];
  for (const item of incoming) {
    if (!item || !item.id) continue;
    if (seenIds.has(item.id)) continue;
    if (item.externalId && seenExternal.has(item.externalId)) continue;
    const signature = transactionSignature(item);
    if (seenSignatures.has(signature)) continue;
    seenIds.add(item.id);
    if (item.externalId) seenExternal.add(item.externalId);
    seenSignatures.add(signature);
    additions.push(item);
  }
  return [...current, ...additions];
}

export interface MergeDiff {
  transactionsAdded: number;
  transactionsSkipped: number;
  accountsAdded: number;
  categoriesAdded: number;
  budgetsAdded: number;
  recurringAdded: number;
  goalsAdded: number;
  rulesAdded: number;
  importProfilesAdded: number;
}

const additions = <T,>(
  current: T[],
  incoming: T[] | undefined,
  key: (item: T) => string,
): number => {
  if (!incoming || incoming.length === 0) return 0;
  const seen = new Set(current.map(key));
  return incoming.filter((item) => item && !seen.has(key(item))).length;
};

/** What a merge would actually change, shown before the user commits to it. */
export function previewMerge(current: AppState, incoming: Partial<AppState>): MergeDiff {
  const incomingTransactions = incoming.transactions ?? [];
  const mergedTransactions = mergeTransactions(current.transactions, incomingTransactions);
  return {
    transactionsAdded: mergedTransactions.length - current.transactions.length,
    transactionsSkipped:
      incomingTransactions.length - (mergedTransactions.length - current.transactions.length),
    accountsAdded: additions(current.accounts, incoming.accounts, (item) => item.id),
    categoriesAdded: additions(current.categories, incoming.categories, (item) => item.id),
    budgetsAdded: additions(current.budgets, incoming.budgets, (item) => item.categoryId),
    recurringAdded: additions(current.recurring, incoming.recurring, (item) => item.id),
    goalsAdded: additions(current.goals, incoming.goals, (item) => item.id),
    rulesAdded: additions(current.rules, incoming.rules, (item) => item.id),
    importProfilesAdded: additions(
      current.importProfiles,
      incoming.importProfiles,
      (item) => item.id,
    ),
  };
}
