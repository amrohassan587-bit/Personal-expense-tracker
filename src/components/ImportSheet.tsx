import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload, X } from "lucide-react";
import { useStore } from "../lib/store";
import { formatMoney } from "../lib/format";
import type { TxType } from "../types";
import {
  guessCategoryId,
  markDuplicates,
  parseStatement,
  toTransactions,
  type ImportRow,
  type ParsedStatement,
} from "../lib/importer";
import { ruleCategoryId } from "../lib/rules";
import { Button, Field, Sheet, useToast } from "./ui";

/**
 * Statement import: drop a bank CSV/OFX/QIF export, review what was recognised,
 * pick an account, adjust categories, then commit only the non-duplicate rows.
 */
export function ImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParsedStatement | null>(null);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [accountId, setAccountId] = useState(state.accounts[0]?.id ?? "");
  const [categoryMap, setCategoryMap] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setFileName("");
    setParsed(null);
    setRows([]);
    setCategoryMap({});
    setExcluded(new Set());
    setError("");
  };

  const loadText = (text: string, name: string) => {
    try {
      const result = parseStatement(text, name);
      const marked = markDuplicates(result.rows, state);
      setParsed(result);
      setRows(marked);
      setFileName(name);
      setError(result.rows.length === 0 ? result.warnings[0] ?? "No transactions found." : "");
      const guessed: Record<string, string> = {};
      for (const row of marked) {
        guessed[row.key] =
          ruleCategoryId(state.rules, state.categories, row.description, row.type) ??
          guessCategoryId(row.description, state.categories, row.type);
      }
      setCategoryMap(guessed);
      setExcluded(new Set());
    } catch {
      setError("That file could not be read. Try a CSV, OFX or QIF export from your bank.");
      setParsed(null);
      setRows([]);
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      loadText(text, file.name);
    } catch {
      setError("Could not open that file.");
    } finally {
      setBusy(false);
    }
  };

  const uniquePayees = useMemo(() => {
    const map = new Map<string, ImportRow>();
    for (const row of rows) if (!map.has(row.key)) map.set(row.key, row);
    return [...map.values()].slice(0, 200);
  }, [rows]);

  const duplicates = rows.filter((row) => row.duplicate).length;
  const selected = rows.filter((row) => !row.duplicate && !excluded.has(row.key));
  const totalIn = selected.filter((row) => row.type === "income").length;
  const sum = selected.reduce(
    (total, row) => total + (row.type === "income" ? row.amount : -row.amount),
    0,
  );

  const toggleRow = (key: string) => {
    setExcluded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const commit = () => {
    if (selected.length === 0) return;
    const txs = toTransactions(selected, state, {
      accountId,
      categoryMap,
      defaultCategoryId:
        state.categories.find((category) => category.type === "expense")?.id ?? "other",
    });
    dispatch({ type: "tx/addMany", txs });
    toast(
      `${txs.length} transaction${txs.length === 1 ? "" : "s"} imported${
        duplicates > 0 ? ` · ${duplicates} duplicate${duplicates === 1 ? "" : "s"} skipped` : ""
      }`,
    );
    reset();
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title="Import a statement"
      subtitle="Bank CSV, OFX or QIF. Duplicates are skipped automatically."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={reset} disabled={!parsed}>
            Start over
          </Button>
          <Button onClick={commit} disabled={selected.length === 0} className="sheet-save">
            Import {selected.length || ""} transaction{selected.length === 1 ? "" : "s"}
          </Button>
        </>
      }
    >
      {!parsed ? (
        <div className="stack-sm">
          <button type="button" className="import-drop" onClick={() => fileRef.current?.click()}>
            <span className="import-drop-icon">
              <FileSpreadsheet size={26} />
            </span>
            <strong>Choose a statement file</strong>
            <span className="muted small">.csv, .ofx or .qif — processed on this device only</span>
            <span className="btn btn--secondary btn--sm">
              <Upload size={15} /> Browse files
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.ofx,.qif,.txt,text/csv"
            className="visually-hidden"
            onChange={(event) => {
              void handleFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          {busy && <p className="muted small">Reading the file…</p>}
          {error && (
            <p className="import-error">
              <AlertTriangle size={14} /> {error}
            </p>
          )}
          <details className="import-paste">
            <summary>Or paste statement text</summary>
            <PasteBox onLoad={loadText} />
          </details>
        </div>
      ) : (
        <div className="stack-sm">
          <div className="import-summary">
            <span className="import-file">
              <FileSpreadsheet size={16} /> {fileName || "Pasted statement"}
              <em>{parsed.format.toUpperCase()}</em>
            </span>
            <div className="import-stats">
              <span>
                <strong>{rows.length}</strong> found
              </span>
              <span>
                <strong>{duplicates}</strong> already in Ledger
              </span>
              {parsed.skipped > 0 && (
                <span>
                  <strong>{parsed.skipped}</strong> skipped
                </span>
              )}
            </div>
          </div>

          {error && (
            <p className="import-error">
              <AlertTriangle size={14} /> {error}
            </p>
          )}

          <div className="form-grid">
            <Field label="Import into account">
              <select
                className="select"
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
              >
                {state.accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Selected total">
              <div className={`import-total ${sum >= 0 ? "amount-income" : ""}`}>
                {formatMoney(sum, state.settings.currency, { signed: true })}
                <span>
                  {selected.length} rows · {totalIn} income
                </span>
              </div>
            </Field>
          </div>

          <div className="import-rows" aria-label="Transactions found">
            {uniquePayees.map((row) => {
              const checked = !row.duplicate && !excluded.has(row.key);
              const type = row.type as TxType;
              return (
                <div
                  key={row.key}
                  className={`import-row ${row.duplicate ? "is-duplicate" : ""} ${
                    checked ? "" : "is-off"
                  }`}
                >
                  <button
                    type="button"
                    className={`import-check ${checked ? "is-on" : ""}`}
                    aria-label={checked ? "Skip this transaction" : "Include this transaction"}
                    aria-pressed={checked}
                    onClick={() => toggleRow(row.key)}
                    disabled={row.duplicate}
                  >
                    {checked && <CheckCircle2 size={15} />}
                    {row.duplicate && <X size={13} />}
                  </button>
                  <div className="import-row-main">
                    <strong>{row.description}</strong>
                    <span>
                      {row.date} · {row.duplicate ? "Already imported" : type}
                    </span>
                  </div>
                  <select
                    className="select select--auto"
                    aria-label={`Category for ${row.description}`}
                    value={categoryMap[row.key] ?? ""}
                    onChange={(event) =>
                      setCategoryMap((current) => ({ ...current, [row.key]: event.target.value }))
                    }
                    disabled={!checked}
                  >
                    {state.categories
                      .filter((category) => category.type === (type === "income" ? "income" : "expense"))
                      .map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                  </select>
                  <span className={`import-amount ${type === "income" ? "amount-income" : ""}`}>
                    {type === "income" ? "+" : "−"}
                    {formatMoney(row.amount, state.settings.currency)}
                  </span>
                </div>
              );
            })}
            {rows.length > uniquePayees.length && (
              <p className="muted small import-more">
                Showing the first {uniquePayees.length} of {rows.length} rows. Everything selected
                is imported.
              </p>
            )}
          </div>

          <p className="muted small">
            Nothing leaves this device. Amounts are matched on date, payee and value to avoid
            duplicates, and you can delete any entry afterwards.
          </p>
        </div>
      )}
    </Sheet>
  );
}

function PasteBox({ onLoad }: { onLoad: (text: string, name: string) => void }) {
  const [text, setText] = useState("");
  return (
    <div className="stack-sm import-paste-body">
      <textarea
        className="input import-textarea"
        placeholder={"date,description,amount\n2026-11-02,Whole Foods,-64.20"}
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={5}
      />
      <Button
        variant="secondary"
        size="sm"
        disabled={!text.trim()}
        onClick={() => onLoad(text, "Pasted statement")}
      >
        Read pasted rows
      </Button>
    </div>
  );
}
