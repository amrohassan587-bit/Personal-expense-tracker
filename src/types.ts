export type TxType = "expense" | "income";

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

export interface Transaction {
  id: string;
  type: TxType;
  amount: number;
  categoryId: string;
  accountId: string;
  date: string;
  note: string;
  recurringId?: string;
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

export interface Settings {
  currency: string;
  theme: "light" | "dark" | "system";
  name: string;
}

export interface AppState {
  settings: Settings;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  recurring: Recurring[];
  goals: Goal[];
}

export type Page =
  | "overview"
  | "transactions"
  | "budgets"
  | "recurring"
  | "goals"
  | "insights"
  | "settings";
