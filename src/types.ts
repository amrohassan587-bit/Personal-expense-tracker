export type TxType = "expense" | "income";
/** Transactions can also move money between two of the user's own accounts. */
export type TxKind = TxType | "transfer";

export type AccountKind = "checking" | "savings" | "credit" | "cash";

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  color: string;
  openingBalance: number;
}

export interface Category {
  id: string;
  name: string;
  type: TxType;
  icon: string;
  color: string;
}

/** One leg of a split transaction. The legs add up to the transaction amount. */
export interface Split {
  categoryId: string;
  amount: number;
}

export interface Transaction {
  id: string;
  type: TxKind;
  amount: number;
  categoryId: string;
  accountId: string;
  date: string;
  note: string;
  recurringId?: string;
  /** Destination account for `type: "transfer"`. */
  toAccountId?: string;
  /** Optional category breakdown for a single expense. */
  splits?: Split[];
  tags?: string[];
  /** Stable hash from a statement import, used to skip duplicates. */
  externalId?: string;
}

export interface Budget {
  categoryId: string;
  amount: number;
}

export type Frequency = "weekly" | "monthly" | "yearly";

export interface Recurring {
  id: string;
  name: string;
  amount: number;
  type: TxType;
  categoryId: string;
  accountId: string;
  frequency: Frequency;
  nextDate: string;
  active: boolean;
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  color: string;
  deadline?: string;
}

/** Column indexes for a CSV statement, -1 when a column is unused. */
export interface ImportColumns {
  date: number;
  amount: number;
  description: number;
  type: number;
  debit: number;
  credit: number;
}

/** A remembered CSV layout, so the same bank maps itself next month. */
export interface ImportProfile {
  id: string;
  name: string;
  /** Normalised header row; the profile only applies when it matches exactly. */
  headerKey: string;
  columns: ImportColumns;
  /** Remembered day-first setting for numeric dates. */
  dayFirst: boolean;
}

/** Auto-categorisation: a payee fragment matched against a transaction note. */
export interface Rule {
  id: string;
  pattern: string;
  categoryId: string;
}

export interface Settings {
  currency: string;
  theme: "light" | "dark" | "system";
  name: string;
  /** Keep rolling local snapshots so a cleared browser never loses the ledger. */
  autoBackup: boolean;
  /** False only until the first-run setup is completed. */
  onboarded: boolean;
  /** Log bills automatically once their due date arrives. */
  autoPostBills: boolean;
  lastExportAt?: string;
}

export interface AppState {
  /** Bumped whenever the stored shape changes; see `migrateState` in store.tsx. */
  schemaVersion: number;
  settings: Settings;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  recurring: Recurring[];
  goals: Goal[];
  rules: Rule[];
  importProfiles: ImportProfile[];
}

export type Page =
  | "overview"
  | "transactions"
  | "budgets"
  | "recurring"
  | "goals"
  | "insights"
  | "settings";
