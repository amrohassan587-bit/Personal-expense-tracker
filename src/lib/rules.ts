import type { AppState, Category, Rule, Transaction, TxType } from "../types";

/**
 * Payee rules: "Whole Foods" always belongs in Groceries. They are matched as
 * case-insensitive substrings, so "amazon" also catches "AMAZON MKTPLACE PMTS".
 */

export function matchingRule(rules: Rule[], note: string): Rule | undefined {
  const text = note.trim().toLowerCase();
  if (!text) return undefined;
  let best: Rule | undefined;
  for (const rule of rules) {
    const pattern = rule.pattern.trim().toLowerCase();
    if (!pattern || !text.includes(pattern)) continue;
    if (!best || pattern.length > best.pattern.trim().length) best = rule;
  }
  return best;
}

/** The rule's category, but only when it is usable for this transaction type. */
export function ruleCategoryId(
  rules: Rule[],
  categories: Category[],
  note: string,
  type: TxType,
): string | undefined {
  const rule = matchingRule(rules, note);
  if (!rule) return undefined;
  const category = categories.find((item) => item.id === rule.categoryId);
  return category && category.type === type ? category.id : undefined;
}

/**
 * Re-categorises existing transactions from the rule list. Splits already carry
 * their own breakdown, so those are left alone rather than silently flattened.
 */
export function applyRulesToTransactions(state: AppState): Transaction[] {
  if (state.rules.length === 0) return state.transactions;
  return state.transactions.map((tx) => {
    if (tx.type === "transfer" || tx.splits?.length) return tx;
    const categoryId = ruleCategoryId(state.rules, state.categories, tx.note, tx.type);
    if (!categoryId || categoryId === tx.categoryId) return tx;
    return { ...tx, categoryId };
  });
}

/** How many stored entries a rule would touch, for the settings preview. */
export function countRuleMatches(state: AppState, rule: Rule): number {
  const pattern = rule.pattern.trim().toLowerCase();
  if (!pattern) return 0;
  const category = state.categories.find((item) => item.id === rule.categoryId);
  if (!category) return 0;
  return state.transactions.filter(
    (tx) =>
      tx.type === category.type &&
      !tx.splits?.length &&
      tx.note.toLowerCase().includes(pattern),
  ).length;
}
