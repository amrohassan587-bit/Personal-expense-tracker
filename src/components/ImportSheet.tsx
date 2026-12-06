import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  SlidersHorizontal,
  Upload,
  X,
} from "lucide-react";
import { uid, useStore } from "../lib/store";
import { formatMoney } from "../lib/format";
import type { ImportColumns, TxType } from "../types";
import {
  guessCategoryId,
  headerKey,
  markDuplicates,
  parseCsvWithColumns,
  parseStatement,
  parseStatementText,
  profileForHeader,
  toTransactions,
  type ImportRow,
  type ParsedStatement,
} from "../lib/importer";
import { ruleCategoryId } from "../lib/rules";
import { extractPdfText } from "../lib/pdf";
import { Button, Field, Sheet, useToast } from "./ui";

const COLUMN_FIELDS: { key: keyof ImportColumns; label: string }[] = [
  { key: "date", label: "Date" },
  { key: "description", label: "Description" },
  { key: "amount", label: "Amount (signed)" },
  { key: "debit", label: "Debit / money out" },
  { key: "credit", label: "Credit / money in" },
  { key: "type", label: "Type" },
];

/**
 * Statement import: drop a bank CSV/OFX/QIF/PDF export, review what was
 * recognised, fix the column mapping, pick an account, then commit only the
 * non-duplicate rows. CSV layouts can be remembered per bank.
 */
export function ImportSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState("");
  const [rawText, setRawText] = useState("");
  const [parsed, setParsed] = useState<ParsedStatement | null>(null);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [accountId, setAccountId] = useState(state.accounts[0]?.id ?? "");
  const [categoryMap, setCategoryMap] = useState<Record<string, string>>({});
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [layoutNote, setLayoutNote] = useState("");
  const [profileName, setProfileName] = useState("");

  const reset = () => {
    setFileName("");
    setRawText("");
    setParsed(null);
    setRows([]);
    setCategoryMap({});
    setExcluded(new Set());
    setError("");
    setLayoutNote("");
    setProfileName("");
  };

  const guessAll = (list: ImportRow[]) => {
    const guessed: Record<string, string> = {};
    for (const row of list) {
      guessed[row.key] =
        ruleCategoryId(state.rules, state.categories, row.description, row.type) ??
        guessCategoryId(row.description, state.categories, row.type);
    }
    return guessed;
  };

  const applyResult = (result: ParsedStatement, name: string, text: string) => {
    const marked = markDuplicates(result.rows, state);
    setParsed(result);
    setRows(marked);
    setFileName(name);
    setRawText(text);
    setError(result.rows.length === 0 ? result.warnings[0] ?? "No transactions found." : "");
    setCategoryMap(guessAll(marked));
    setExcluded(new Set());
  };

  const loadText = (text: string, name: string) => {
    try {
      const result = parseStatement(text, name);
      const profile = profileForHeader(state.importProfiles, result.header);
      const withLayout = profile
        ? parseCsvWithColumns(text, profile.columns, profile.dayFirst)
        : result;
      setLayoutNote(profile ? `Using your saved “${profile.name}” layout` : "");
      applyResult(withLayout, name, text);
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
      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        const text = await extractPdfText(file);
        setLayoutNote("");
        applyResult(parseStatementText(text), file.name, "");
      } else {
        const text = await file.text();
        loadText(text, file.name);
      }
    } catch {
      setError(
        "That file could not be read. Password-protected and scanned PDFs need a CSV or OFX export instead.",
      );
    } finally {
      setBusy(false);
    }
  };

  const remap = (patch: Partial<ImportColumns>, dayFirst?: boolean) => {
    if (!parsed || !rawText) return;
    const columns = { ...parsed.columns, ...patch };
    const next = parseCsvWithColumns(rawText, columns, dayFirst ?? parsed.dayFirst);
    setLayoutNote("");
    applyResult(next, fileName, rawText);
  };

  const applyProfile = (id: string) => {
    const profile = state.importProfiles.find((item) => item.id === id);
    if (!profile || !rawText) return;
    const next = parseCsvWithColumns(rawText, profile.columns, profile.dayFirst);
    setLayoutNote(`Using your saved “${profile.name}” layout`);
    applyResult(next, fileName, rawText);
  };

  const saveLayout = () => {
    if (!parsed || parsed.header.length === 0) return;
    const name =
      profileName.trim() ||
      fileName.replace(/\.(csv|txt)$/i, "").replace(/[_-]+/g, " ").trim() ||
      "Bank layout";
    dispatch({
      type: "import/saveProfile",
      profile: {
        id: uid("map"),
        name,
        headerKey: headerKey(parsed.header),
        columns: parsed.columns,
        dayFirst: parsed.dayFirst,
      },
    });
    toast(`Saved the “${name}” column layout`);
    setProfileName("");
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
  const activeProfileId =
    parsed && parsed.header.length > 0
      ? profileForHeader(state.importProfiles, parsed.header)?.id ?? ""
      : "";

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
      subtitle="Bank CSV, OFX, QIF or PDF. Duplicates are skipped automatically."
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
            <span className="muted small">
              .csv, .ofx, .qif or .pdf — processed on this device only
            </span>
            <span className="btn btn--secondary btn--sm">
              <Upload size={15} /> Browse files
            </span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.ofx,.qif,.pdf,.txt,text/csv,application/pdf"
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
              {parsed.format === "pdf" ? <FileText size={16} /> : <FileSpreadsheet size={16} />}{" "}
              {fileName || "Pasted statement"}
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

          {layoutNote && (
            <p className="import-layout-note">
              <CheckCircle2 size={14} /> {layoutNote}
            </p>
          )}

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

          {parsed.format === "csv" && parsed.header.length > 0 && (
            <details className="import-map">
              <summary>
                <SlidersHorizontal size={15} /> Match columns
                {state.importProfiles.length > 0 && (
                  <span className="import-map-count">
                    {state.importProfiles.length} saved
                  </span>
                )}
              </summary>
              <div className="stack-sm">
                {state.importProfiles.length > 0 && (
                  <Field label="Saved bank layout">
                    <select
                      className="select"
                      value={activeProfileId}
                      onChange={(event) => applyProfile(event.target.value)}
                    >
                      <option value="">Detected from this file</option>
                      {state.importProfiles.map((profile) => (
                        <option key={profile.id} value={profile.id}>
                          {profile.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <div className="import-map-grid">
                  {COLUMN_FIELDS.map((field) => (
                    <Field key={field.key} label={field.label}>
                      <select
                        className="select"
                        value={parsed.columns[field.key]}
                        onChange={(event) =>
                          remap({ [field.key]: Number(event.target.value) } as Partial<ImportColumns>)
                        }
                      >
                        <option value={-1}>Not used</option>
                        {parsed.header.map((label, index) => (
                          <option key={index} value={index}>
                            {label || `Column ${index + 1}`}
                          </option>
                        ))}
                      </select>
                    </Field>
                  ))}
                </div>
                <label className="import-dayfirst">
                  <input
                    type="checkbox"
                    checked={parsed.dayFirst}
                    onChange={(event) => remap({}, event.target.checked)}
                  />
                  <span>
                    Dates are day-first
                    <small>Turn on for 31/12/2026 exports. Off means month-first.</small>
                  </span>
                </label>
                <div className="import-map-save">
                  <input
                    className="input"
                    placeholder="Bank name, e.g. Chase"
                    value={profileName}
                    onChange={(event) => setProfileName(event.target.value)}
                  />
                  <Button variant="secondary" size="sm" onClick={saveLayout}>
                    Remember this layout
                  </Button>
                </div>
                <p className="muted small">
                  Remembered layouts apply automatically whenever a file has the same header row.
                  Nothing leaves this device.
                </p>
              </div>
            </details>
          )}

          {parsed.format === "pdf" && (
            <p className="import-layout-note">
              <FileText size={14} /> Text was read from the PDF. Check the rows below — a scanned
              PDF without selectable text needs a CSV or OFX export.
            </p>
          )}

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
