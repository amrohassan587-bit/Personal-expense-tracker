export const CURRENCIES: { code: string; symbol: string; label: string }[] = [
  { code: "USD", symbol: "$", label: "US Dollar" },
  { code: "EUR", symbol: "€", label: "Euro" },
  { code: "GBP", symbol: "£", label: "British Pound" },
  { code: "JPY", symbol: "¥", label: "Japanese Yen" },
  { code: "INR", symbol: "₹", label: "Indian Rupee" },
  { code: "CAD", symbol: "CA$", label: "Canadian Dollar" },
  { code: "AUD", symbol: "A$", label: "Australian Dollar" },
  { code: "AED", symbol: "AED ", label: "UAE Dirham" },
  { code: "PKR", symbol: "₨", label: "Pakistani Rupee" },
];

const symbolFor = (currency: string) =>
  CURRENCIES.find((c) => c.code === currency)?.symbol ?? "$";

export function formatMoney(
  value: number,
  currency = "USD",
  opts: { decimals?: number; signed?: boolean; compact?: boolean } = {},
): string {
  const { decimals = 2, signed = false, compact = false } = opts;
  const abs = Math.abs(value);
  const nf = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    notation: compact && abs >= 10000 ? "compact" : "standard",
  });
  const sign = value < 0 ? "−" : signed && value > 0 ? "+" : "";
  return `${sign}${symbolFor(currency)}${nf.format(abs)}`;
}

/** Whole-dollar display used for headline figures. */
export function money0(value: number, currency = "USD"): string {
  return formatMoney(value, currency, { decimals: 0 });
}

export function symbolOf(currency: string): string {
  return symbolFor(currency);
}

const pad = (n: number) => String(n).padStart(2, "0");

export function iso(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayISO(): string {
  return iso(new Date());
}

export function parseISO(value: string): Date {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export const monthOf = (dateISO: string): string => dateISO.slice(0, 7);

export function currentMonthKey(): string {
  return todayISO().slice(0, 7);
}

export function monthKeyOf(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export function monthDate(key: string): Date {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1);
}

export function monthLabel(key: string, style: "long" | "short" = "long"): string {
  return monthDate(key).toLocaleDateString("en-US", {
    month: style,
    year: "numeric",
  });
}

export function addMonthsToKey(key: string, delta: number): string {
  const d = monthDate(key);
  d.setMonth(d.getMonth() + delta);
  return monthKeyOf(d);
}

export function daysInMonth(key: string): number {
  const d = monthDate(key);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

export function daysElapsed(key: string): number {
  const now = new Date();
  if (key === currentMonthKey()) return now.getDate();
  if (key > currentMonthKey()) return 0;
  return daysInMonth(key);
}

export function formatDayLabel(dateISO: string): string {
  const today = todayISO();
  const yesterday = iso(new Date(Date.now() - 86400000));
  if (dateISO === today) return "Today";
  if (dateISO === yesterday) return "Yesterday";
  const d = parseISO(dateISO);
  return d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function formatFullDate(dateISO: string): string {
  return parseISO(dateISO).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function daysUntil(dateISO: string): number {
  const ms = parseISO(dateISO).getTime() - parseISO(todayISO()).getTime();
  return Math.round(ms / 86400000);
}

export function relativeDue(dateISO: string): string {
  const diff = daysUntil(dateISO);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff < 0) return `${Math.abs(diff)}d overdue`;
  if (diff < 7) return `In ${diff} days`;
  return parseISO(dateISO).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function addDays(dateISO: string, days: number): string {
  const d = parseISO(dateISO);
  d.setDate(d.getDate() + days);
  return iso(d);
}

export function addMonths(dateISO: string, months: number): string {
  const d = parseISO(dateISO);
  d.setMonth(d.getMonth() + months);
  return iso(d);
}

export function addYears(dateISO: string, years: number): string {
  const d = parseISO(dateISO);
  d.setFullYear(d.getFullYear() + years);
  return iso(d);
}
