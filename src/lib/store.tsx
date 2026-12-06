import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  type Dispatch,
  type ReactNode,
} from "react";
import type {
  Account,
  AppState,
  Category,
  Goal,
  Recurring,
  Settings,
  Split,
  Transaction,
} from "../types";
import { buildEmptyState, buildSeedState } from "./seed";
import { todayISO } from "./format";
import { roundMoney } from "./money";
import { mergeById, mergeTransactions } from "./merge";
import { applyRulesToTransactions } from "./rules";
import { dueDates, nextDateAfter } from "./recurring";

const STORAGE_KEY = "ledger.state.v1";

/** Bump when the persisted shape changes, and extend `normalizeState`. */
export const SCHEMA_VERSION = 4;

export function uid(prefix = "tx"): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}-${Date.now().toString(36)}`;
}

export type Action =
  | { type: "tx/add"; tx: Transaction }
  | { type: "tx/addMany"; txs: Transaction[] }
  | { type: "tx/update"; tx: Transaction }
  | { type: "tx/remove"; id: string }
  | { type: "account/save"; account: Account }
  | { type: "account/remove"; id: string }
  | { type: "budget/set"; categoryId: string; amount: number }
  | { type: "budget/remove"; categoryId: string }
  | { type: "goal/save"; goal: Goal }
  | { type: "goal/remove"; id: string }
  | { type: "goal/contribute"; id: string; amount: number }
  | { type: "recurring/save"; item: Recurring }
  | { type: "recurring/remove"; id: string }
  | { type: "recurring/toggle"; id: string }
  | { type: "recurring/pay"; id: string }
  | { type: "recurring/postDue" }
  | { type: "rule/save"; rule: import("../types").Rule }
  | { type: "rule/remove"; id: string }
  | { type: "rules/apply" }
  | { type: "import/saveProfile"; profile: import("../types").ImportProfile }
  | { type: "import/removeProfile"; id: string }
  | { type: "category/add"; category: Category }
  | { type: "settings/update"; patch: Partial<Settings> }
  | { type: "data/replace"; state: AppState }
  | { type: "data/merge"; state: Partial<AppState> }
  | { type: "data/load-demo" }
  | { type: "data/erase" };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FREQUENCIES: Recurring["frequency"][] = ["weekly", "monthly", "yearly"];
const TX_KINDS: Transaction["type"][] = ["expense", "income", "transfer"];

/** Numbers from stored or imported data can be missing, null or strings. */
function finite(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const isDate = (value: unknown): value is string =>
  typeof value === "string" && DATE_RE.test(value);

function normalizeSplits(raw: unknown): Split[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const splits = raw
    .filter((item): item is Partial<Split> => !!item && typeof item === "object")
    .filter((item) => !!item.categoryId && finite(item.amount) > 0)
    .map((item) => ({ categoryId: item.categoryId as string, amount: roundMoney(finite(item.amount)) }));
  return splits.length > 0 ? splits : undefined;
}

function normalizeTags(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const tags = raw
    .map((tag) => (typeof tag === "string" ? tag.trim().toLowerCase() : ""))
    .filter((tag) => tag.length > 0 && tag.length <= 24)
    .slice(0, 12);
  return tags.length > 0 ? [...new Set(tags)] : undefined;
}

/**
 * Validates and repairs persisted or imported state. Every field is optional in
 * practice: this runs on old v1 backups, hand-edited JSON and statement imports.
 */
export function normalizeState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<AppState>;
  if (!Array.isArray(value.categories) || !Array.isArray(value.accounts)) return null;
  if (!Array.isArray(value.transactions)) return null;
  const base = buildEmptyState();
  const categories: Category[] = value.categories
    .filter((c) => c && c.id && c.name)
    .map((c) => ({
      ...c,
      type: c.type === "income" ? "income" : "expense",
      icon: c.icon ?? "tag",
      color: c.color ?? "#8e8e93",
    }));
  const accounts = value.accounts
    .filter((a) => a && a.id && a.name)
    .map((a) => ({
      ...a,
      openingBalance: roundMoney(finite(a.openingBalance)),
      kind: a.kind ?? "checking",
      color: a.color ?? "#0a84ff",
    }));
  const fallbackCategory = categories.find((c) => c.type === "expense")?.id ?? "";
  const fallbackAccount = accounts[0]?.id ?? "";
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: {
      currency: value.settings?.currency ?? base.settings.currency,
      theme: value.settings?.theme ?? base.settings.theme,
      name: value.settings?.name ?? base.settings.name,
      autoBackup: value.settings?.autoBackup !== false,
      // Older backups predate onboarding, so only an explicit false re-runs it.
      onboarded: value.settings?.onboarded !== false,
      autoPostBills: value.settings?.autoPostBills !== false,
      lastExportAt: value.settings?.lastExportAt,
    },
    categories,
    accounts,
    transactions: value.transactions
      .filter((t) => t && t.id && isDate(t.date))
      .map((t) => {
        const type = TX_KINDS.includes(t.type) ? t.type : "expense";
        const transfer = type === "transfer";
        return {
          id: t.id,
          type,
          amount: Math.abs(roundMoney(finite(t.amount))),
          note: typeof t.note === "string" ? t.note : "",
          categoryId: t.categoryId ?? fallbackCategory,
          accountId: accounts.some((a) => a.id === t.accountId)
            ? t.accountId
            : fallbackAccount,
          date: t.date,
          toAccountId: transfer
            ? accounts.some((a) => a.id === t.toAccountId)
              ? t.toAccountId
              : accounts.find((a) => a.id !== t.accountId)?.id
            : undefined,
          recurringId: typeof t.recurringId === "string" ? t.recurringId : undefined,
          splits: transfer ? undefined : normalizeSplits(t.splits),
          tags: normalizeTags(t.tags),
          externalId: typeof t.externalId === "string" ? t.externalId : undefined,
        };
      }),
    budgets: Array.isArray(value.budgets)
      ? value.budgets
          .filter((b) => b && b.categoryId && finite(b.amount) > 0)
          .map((b) => ({ ...b, amount: roundMoney(finite(b.amount)) }))
      : [],
    recurring: Array.isArray(value.recurring)
      ? value.recurring
          .filter((r) => r && r.id && r.name && isDate(r.nextDate))
          .map((r) => ({
            ...r,
            amount: roundMoney(finite(r.amount)),
            type: r.type === "income" ? "income" : "expense",
            frequency: FREQUENCIES.includes(r.frequency) ? r.frequency : "monthly",
            categoryId: r.categoryId ?? fallbackCategory,
            accountId: r.accountId ?? fallbackAccount,
            active: r.active !== false,
          }))
      : [],
    goals: Array.isArray(value.goals)
      ? value.goals
          .filter((g) => g && g.id && g.name)
          .map((g) => ({
            ...g,
            target: Math.max(0, roundMoney(finite(g.target))),
            saved: Math.max(0, roundMoney(finite(g.saved))),
            color: g.color ?? "#0a84ff",
          }))
      : [],
    rules: Array.isArray(value.rules)
      ? value.rules
          .filter((r) => r && r.id && typeof r.pattern === "string" && r.pattern.trim())
          .filter((r) => categories.some((c) => c.id === r.categoryId))
          .map((r) => ({ id: r.id, pattern: r.pattern.trim(), categoryId: r.categoryId }))
      : [],
    importProfiles: Array.isArray(value.importProfiles)
      ? value.importProfiles
          .filter((p) => p && p.id && p.headerKey && p.columns)
          .map((p) => ({
            id: p.id,
            name: typeof p.name === "string" && p.name.trim() ? p.name.trim() : "Saved layout",
            headerKey: p.headerKey,
            dayFirst: p.dayFirst === true,
            columns: {
              date: finite(p.columns.date, -1),
              amount: finite(p.columns.amount, -1),
              description: finite(p.columns.description, -1),
              type: finite(p.columns.type, -1),
              debit: finite(p.columns.debit, -1),
              credit: finite(p.columns.credit, -1),
            },
          }))
      : [],
  };
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    // A fresh install starts empty and shows setup; demo data is opt-in there.
    if (!raw) return buildEmptyState();
    const parsed = normalizeState(JSON.parse(raw));
    if (parsed) return parsed;
  } catch {
    /* fall through to the corrupt-data copy below */
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    // Keep the unreadable payload instead of silently throwing the ledger away.
    if (raw) localStorage.setItem(`ledger.state.unreadable.${Date.now()}`, raw);
  } catch {
    /* storage may be unavailable */
  }
  return buildEmptyState();
}


function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case "tx/add":
      return { ...state, transactions: [action.tx, ...state.transactions] };
    case "tx/addMany":
      return { ...state, transactions: [...action.txs, ...state.transactions] };
    case "tx/update":
      return {
        ...state,
        transactions: state.transactions.map((t) => (t.id === action.tx.id ? action.tx : t)),
      };
    case "tx/remove":
      return { ...state, transactions: state.transactions.filter((t) => t.id !== action.id) };
    case "account/save": {
      const exists = state.accounts.some((a) => a.id === action.account.id);
      return {
        ...state,
        accounts: exists
          ? state.accounts.map((a) => (a.id === action.account.id ? action.account : a))
          : [...state.accounts, action.account],
      };
    }
    case "account/remove":
      return {
        ...state,
        accounts: state.accounts.filter((a) => a.id !== action.id),
        transactions: state.transactions.filter(
          (t) => t.accountId !== action.id && t.toAccountId !== action.id,
        ),
        recurring: state.recurring.filter((r) => r.accountId !== action.id),
      };
    case "budget/set": {
      const exists = state.budgets.some((b) => b.categoryId === action.categoryId);
      return {
        ...state,
        budgets: exists
          ? state.budgets.map((b) =>
              b.categoryId === action.categoryId ? { ...b, amount: action.amount } : b,
            )
          : [...state.budgets, { categoryId: action.categoryId, amount: action.amount }],
      };
    }
    case "budget/remove":
      return { ...state, budgets: state.budgets.filter((b) => b.categoryId !== action.categoryId) };
    case "goal/save": {
      const exists = state.goals.some((g) => g.id === action.goal.id);
      return {
        ...state,
        goals: exists
          ? state.goals.map((g) => (g.id === action.goal.id ? action.goal : g))
          : [...state.goals, action.goal],
      };
    }
    case "goal/remove":
      return { ...state, goals: state.goals.filter((g) => g.id !== action.id) };
    case "goal/contribute":
      return {
        ...state,
        goals: state.goals.map((g) =>
          g.id === action.id ? { ...g, saved: Math.max(0, roundMoney(g.saved + action.amount)) } : g,
        ),
      };
    case "recurring/save": {
      const exists = state.recurring.some((r) => r.id === action.item.id);
      return {
        ...state,
        recurring: exists
          ? state.recurring.map((r) => (r.id === action.item.id ? action.item : r))
          : [...state.recurring, action.item],
      };
    }
    case "recurring/remove":
      return { ...state, recurring: state.recurring.filter((r) => r.id !== action.id) };
    case "recurring/toggle":
      return {
        ...state,
        recurring: state.recurring.map((r) =>
          r.id === action.id ? { ...r, active: !r.active } : r,
        ),
      };
    case "recurring/pay": {
      const item = state.recurring.find((r) => r.id === action.id);
      if (!item) return state;
      const tx: Transaction = {
        id: uid(),
        type: item.type,
        amount: item.amount,
        categoryId: item.categoryId,
        accountId: item.accountId,
        date: item.nextDate,
        note: item.name,
        recurringId: item.id,
      };
      return {
        ...state,
        transactions: [tx, ...state.transactions],
        recurring: state.recurring.map((r) =>
          r.id === item.id ? { ...r, nextDate: nextDateAfter(r.nextDate, r.frequency, 1) } : r,
        ),
      };
    }
    case "recurring/postDue": {
      // Backfills every missed date, so reopening the app after a break still
      // leaves the ledger with one entry per bill period.
      const today = todayISO();
      const additions: Transaction[] = [];
      const recurring = state.recurring.map((item) => {
        const dates = dueDates(item, today);
        if (dates.length === 0) return item;
        for (const date of dates) {
          additions.push({
            id: uid(),
            type: item.type,
            amount: item.amount,
            categoryId: item.categoryId,
            accountId: item.accountId,
            date,
            note: item.name,
            recurringId: item.id,
          });
        }
        return {
          ...item,
          nextDate: nextDateAfter(item.nextDate, item.frequency, dates.length),
        };
      });
      if (additions.length === 0) return state;
      return { ...state, transactions: [...additions, ...state.transactions], recurring };
    }
    case "rule/save": {
      const exists = state.rules.some((rule) => rule.id === action.rule.id);
      return {
        ...state,
        rules: exists
          ? state.rules.map((rule) => (rule.id === action.rule.id ? action.rule : rule))
          : [...state.rules, action.rule],
      };
    }
    case "rule/remove":
      return { ...state, rules: state.rules.filter((rule) => rule.id !== action.id) };
    case "rules/apply":
      return { ...state, transactions: applyRulesToTransactions(state) };
    case "import/saveProfile": {
      const others = state.importProfiles.filter(
        (profile) => profile.id !== action.profile.id && profile.headerKey !== action.profile.headerKey,
      );
      return { ...state, importProfiles: [...others, action.profile] };
    }
    case "import/removeProfile":
      return {
        ...state,
        importProfiles: state.importProfiles.filter((profile) => profile.id !== action.id),
      };
    case "category/add":
      return { ...state, categories: [...state.categories, action.category] };
    case "settings/update":
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case "data/replace":
      return action.state;
    case "data/merge": {
      const incoming = action.state;
      return {
        ...state,
        categories: mergeById(state.categories, incoming.categories),
        accounts: mergeById(state.accounts, incoming.accounts),
        transactions: mergeTransactions(state.transactions, incoming.transactions),
        budgets: [
          ...state.budgets,
          ...(incoming.budgets ?? []).filter(
            (b) => b && !state.budgets.some((own) => own.categoryId === b.categoryId),
          ),
        ],
        recurring: mergeById(state.recurring, incoming.recurring),
        goals: mergeById(state.goals, incoming.goals),
        rules: mergeById(state.rules, incoming.rules),
        importProfiles: mergeById(state.importProfiles, incoming.importProfiles),
        // Keep the local name and theme for records the user already had.
        settings: state.settings,
      };
    }
    case "data/load-demo":
      return buildSeedState();
    case "data/erase": {
      // Keep the profile the user already set up; only the ledger is cleared.
      const empty = buildEmptyState();
      return {
        ...empty,
        settings: {
          ...empty.settings,
          currency: state.settings.currency,
          theme: state.settings.theme,
          name: state.settings.name,
          autoBackup: state.settings.autoBackup,
          onboarded: true,
        },
      };
    }
    default:
      return state;
  }
}

interface StoreValue {
  state: AppState;
  dispatch: Dispatch<Action>;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* Storage can be unavailable (private mode); the app still works in memory. */
    }
  }, [state]);

  const value = useMemo(() => ({ state, dispatch }), [state]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error("useStore must be used inside StoreProvider");
  return value;
}

export { STORAGE_KEY, mergeById, mergeTransactions };
