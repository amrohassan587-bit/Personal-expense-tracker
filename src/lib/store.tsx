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
  Transaction,
} from "../types";
import { buildEmptyState, buildSeedState } from "./seed";
import { addDays, addMonths, addYears, todayISO } from "./format";

const STORAGE_KEY = "ledger.state.v1";

export function uid(prefix = "tx"): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}-${Date.now().toString(36)}`;
}

export type Action =
  | { type: "tx/add"; tx: Transaction }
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
  | { type: "category/add"; category: Category }
  | { type: "settings/update"; patch: Partial<Settings> }
  | { type: "data/replace"; state: AppState }
  | { type: "data/load-demo" }
  | { type: "data/erase" };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FREQUENCIES: Recurring["frequency"][] = ["weekly", "monthly", "yearly"];

/** Numbers from stored or imported data can be missing, null or strings. */
function finite(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const isDate = (value: unknown): value is string =>
  typeof value === "string" && DATE_RE.test(value);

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
      openingBalance: finite(a.openingBalance),
      kind: a.kind ?? "checking",
      color: a.color ?? "#0a84ff",
    }));
  const fallbackCategory = categories.find((c) => c.type === "expense")?.id ?? "";
  const fallbackAccount = accounts[0]?.id ?? "";
  return {
    settings: {
      currency: value.settings?.currency ?? base.settings.currency,
      theme: value.settings?.theme ?? base.settings.theme,
      name: value.settings?.name ?? base.settings.name,
    },
    categories,
    accounts,
    transactions: value.transactions
      .filter((t) => t && t.id && isDate(t.date))
      .map((t) => ({
        ...t,
        amount: Math.abs(finite(t.amount)),
        note: typeof t.note === "string" ? t.note : "",
        type: t.type === "income" ? "income" : "expense",
        categoryId: t.categoryId ?? fallbackCategory,
        accountId: t.accountId ?? fallbackAccount,
      })),
    budgets: Array.isArray(value.budgets)
      ? value.budgets
          .filter((b) => b && b.categoryId && finite(b.amount) > 0)
          .map((b) => ({ ...b, amount: finite(b.amount) }))
      : [],
    recurring: Array.isArray(value.recurring)
      ? value.recurring
          .filter((r) => r && r.id && r.name && isDate(r.nextDate))
          .map((r) => ({
            ...r,
            amount: finite(r.amount),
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
            target: Math.max(0, finite(g.target)),
            saved: Math.max(0, finite(g.saved)),
            color: g.color ?? "#0a84ff",
          }))
      : [],
  };
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildSeedState();
    return normalizeState(JSON.parse(raw)) ?? buildSeedState();
  } catch {
    return buildSeedState();
  }
}

function advanceRecurring(dateISO: string, frequency: Recurring["frequency"]): string {
  if (frequency === "weekly") return addDays(dateISO, 7);
  if (frequency === "yearly") return addYears(dateISO, 1);
  return addMonths(dateISO, 1);
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case "tx/add":
      return { ...state, transactions: [action.tx, ...state.transactions] };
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
        transactions: state.transactions.filter((t) => t.accountId !== action.id),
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
          g.id === action.id ? { ...g, saved: Math.max(0, g.saved + action.amount) } : g,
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
        date: todayISO(),
        note: item.name,
        recurringId: item.id,
      };
      return {
        ...state,
        transactions: [tx, ...state.transactions],
        recurring: state.recurring.map((r) =>
          r.id === item.id ? { ...r, nextDate: advanceRecurring(r.nextDate, r.frequency) } : r,
        ),
      };
    }
    case "category/add":
      return { ...state, categories: [...state.categories, action.category] };
    case "settings/update":
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case "data/replace":
      return action.state;
    case "data/load-demo":
      return buildSeedState();
    case "data/erase":
      return buildEmptyState();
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
