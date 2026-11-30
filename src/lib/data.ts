import type { AppState } from "../types";
import { todayISO } from "./format";

// The Android shell has no browser download manager, so it receives exports directly.
const androidBridge = () =>
  (window as Window & { LedgerAndroid?: { saveFile(name: string, mime: string, base64: string): void } })
    .LedgerAndroid;

export function downloadFile(filename: string, content: string, mime: string): void {
  const bridge = androidBridge();
  if (bridge) {
    const bytes = new TextEncoder().encode(content);
    let binary = "";
    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });
    bridge.saveFile(filename, mime, btoa(binary));
    return;
  }
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function exportJSON(state: AppState): void {
  downloadFile(
    `ledger-backup-${todayISO()}.json`,
    JSON.stringify(state, null, 2),
    "application/json",
  );
}

const escapeCell = (value: string): string =>
  /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

export function exportCSV(state: AppState): void {
  const header = ["date", "type", "category", "account", "amount", "note"].join(",");
  const rows = [...state.transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((t) => {
      const category = state.categories.find((c) => c.id === t.categoryId)?.name ?? "Other";
      const account = state.accounts.find((a) => a.id === t.accountId)?.name ?? "Account";
      return [
        t.date,
        t.type,
        escapeCell(category),
        escapeCell(account),
        t.amount.toFixed(2),
        escapeCell(t.note ?? ""),
      ].join(",");
    });
  downloadFile(
    `ledger-transactions-${todayISO()}.csv`,
    [header, ...rows].join("\n"),
    "text/csv",
  );
}
