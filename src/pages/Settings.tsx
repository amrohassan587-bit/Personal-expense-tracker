import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpCircle,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Filter,
  HardDrive,
  History,
  KeyRound,
  Lock,
  Monitor,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import type { Account, AccountKind, AppState, Category, Rule, TxType } from "../types";
import { normalizeState, uid, useStore } from "../lib/store";
import { exportCSV, exportEncrypted, exportJSON, fetchBuildInfo, isAndroidShell } from "../lib/data";
import { decryptJSON, encryptionSupported, isEncryptedBackup } from "../lib/crypto";
import {
  clearSnapshots,
  daysSince,
  formatBytes,
  listSnapshots,
  readSnapshot,
  saveSnapshot,
  snapshotsSupported,
  type SnapshotMeta,
} from "../lib/backup";
import { CURRENCIES, formatMoney } from "../lib/format";
import { accountBalance } from "../lib/compute";
import { previewMerge } from "../lib/merge";
import { countRuleMatches } from "../lib/rules";
import {
  Button,
  Card,
  Field,
  Segmented,
  Sheet,
  Switch,
  useToast,
} from "../components/ui";
import { InstallApp } from "../components/InstallApp";
import { ImportSheet } from "../components/ImportSheet";
import { CategoryIcon, ICON_NAMES } from "../components/CategoryIcon";
import { ACCOUNT_KINDS, COLORS } from "../lib/colors";
import { APK_URL, APP_VERSION, IOS_GUIDE_URL } from "../lib/version";

type ThemeValue = "light" | "dark" | "system";

const SNAPSHOT_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function Settings() {
  const { state, dispatch } = useStore();
  const { toast } = useToast();
  const currency = state.settings.currency;
  const fileRef = useRef<HTMLInputElement>(null);

  const [accountDraft, setAccountDraft] = useState<Account | null>(null);
  const [accountAmount, setAccountAmount] = useState("");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<Omit<Category, "id">>({
    name: "",
    type: "expense",
    icon: "tag",
    color: COLORS[0],
  });

  const [statementOpen, setStatementOpen] = useState(false);
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [snapshotBusy, setSnapshotBusy] = useState(false);

  const [exportOpen, setExportOpen] = useState(false);
  const [exportPassword, setExportPassword] = useState("");
  const [exportConfirm, setExportConfirm] = useState("");
  const [exportBusy, setExportBusy] = useState(false);

  const [lockedFile, setLockedFile] = useState<{ text: string; name: string } | null>(null);
  const [filePassword, setFilePassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  const [restoreCandidate, setRestoreCandidate] = useState<AppState | null>(null);
  const [restoreName, setRestoreName] = useState("");
  const [ruleDraft, setRuleDraft] = useState<Rule | null>(null);
  const [latest, setLatest] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const refreshSnapshots = () => {
    void listSnapshots().then(setSnapshots);
  };

  useEffect(refreshSnapshots, []);

  const isEditingAccount =
    !!accountDraft && state.accounts.some((account) => account.id === accountDraft.id);

  const openNewAccount = () => {
    setAccountDraft({
      id: uid("acc"),
      name: "",
      kind: "checking",
      color: COLORS[0],
      openingBalance: 0,
    });
    setAccountAmount("");
  };

  const openEditAccount = (account: Account) => {
    setAccountDraft(account);
    setAccountAmount(String(account.openingBalance));
  };

  const saveAccount = () => {
    if (!accountDraft || !accountDraft.name.trim()) return;
    const balance = Number(accountAmount);
    dispatch({
      type: "account/save",
      account: {
        ...accountDraft,
        name: accountDraft.name.trim(),
        openingBalance: Number.isFinite(balance) ? balance : 0,
      },
    });
    toast(isEditingAccount ? "Account updated" : "Account added");
    setAccountDraft(null);
  };

  const removeAccount = () => {
    if (!accountDraft) return;
    if (state.accounts.length <= 1) {
      toast("Keep at least one account");
      return;
    }
    const confirmed = window.confirm(
      `Delete "${accountDraft.name}"? Its transactions will be removed too.`,
    );
    if (!confirmed) return;
    dispatch({ type: "account/remove", id: accountDraft.id });
    toast("Account deleted");
    setAccountDraft(null);
  };

  const addCategory = () => {
    if (!newCategory.name.trim()) return;
    dispatch({
      type: "category/add",
      category: { ...newCategory, id: uid("cat"), name: newCategory.name.trim() },
    });
    toast("Category added");
    setCategoryOpen(false);
    setNewCategory({ name: "", type: "expense", icon: "tag", color: COLORS[0] });
  };

  const plainExport = () => {
    exportJSON(state);
    dispatch({ type: "settings/update", patch: { lastExportAt: new Date().toISOString() } });
    toast("Unencrypted backup downloaded");
  };

  const encryptedExport = async () => {
    if (exportPassword.length < 6) {
      toast("Use a passphrase of at least 6 characters");
      return;
    }
    if (exportPassword !== exportConfirm) {
      toast("Passphrases don't match");
      return;
    }
    setExportBusy(true);
    try {
      await exportEncrypted(state, exportPassword);
      dispatch({ type: "settings/update", patch: { lastExportAt: new Date().toISOString() } });
      toast("Encrypted backup downloaded");
      setExportOpen(false);
      setExportPassword("");
      setExportConfirm("");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Encryption failed");
    } finally {
      setExportBusy(false);
    }
  };

  const readImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      if (isEncryptedBackup(text)) {
        setLockedFile({ text, name: file.name });
        setFilePassword("");
        return;
      }
      const parsed = normalizeState(JSON.parse(text));
      if (!parsed) throw new Error("invalid");
      setRestoreName(file.name);
      setRestoreCandidate(parsed);
    } catch {
      toast("That file isn't a valid Ledger backup");
    }
  };

  const unlockImport = async () => {
    if (!lockedFile) return;
    setUnlocking(true);
    try {
      const value = await decryptJSON(lockedFile.text, filePassword);
      const parsed = normalizeState(value);
      if (!parsed) throw new Error("invalid");
      setRestoreName(lockedFile.name);
      setRestoreCandidate(parsed);
      setLockedFile(null);
      setFilePassword("");
    } catch {
      toast("Wrong passphrase, or the file is damaged");
    } finally {
      setUnlocking(false);
    }
  };

  const applyRestore = (mode: "replace" | "merge") => {
    if (!restoreCandidate) return;
    if (mode === "replace") dispatch({ type: "data/replace", state: restoreCandidate });
    else dispatch({ type: "data/merge", state: restoreCandidate });
    toast(
      mode === "replace"
        ? "Backup restored"
        : `${restoreCandidate.transactions.length} transactions merged in`,
    );
    setRestoreCandidate(null);
    refreshSnapshots();
  };

  const restoreSnapshot = async (snapshot: SnapshotMeta) => {
    if (!window.confirm(`Restore the snapshot from ${SNAPSHOT_DATE.format(snapshot.createdAt)}?`))
      return;
    setSnapshotBusy(true);
    try {
      const value = await readSnapshot(snapshot.id);
      const parsed = value ? normalizeState(value) : null;
      if (!parsed) throw new Error("missing");
      setRestoreName(`snapshot from ${SNAPSHOT_DATE.format(snapshot.createdAt)}`);
      setRestoreCandidate(parsed);
    } catch {
      toast("That snapshot could not be read");
    } finally {
      setSnapshotBusy(false);
    }
  };

  const takeSnapshot = async () => {
    setSnapshotBusy(true);
    const meta = await saveSnapshot(state);
    setSnapshotBusy(false);
    if (meta) {
      toast("Snapshot saved on this device");
      refreshSnapshots();
    } else {
      toast("Snapshots aren't available in this browser");
    }
  };

  const clearAllSnapshots = async () => {
    if (!window.confirm("Delete every local snapshot? The ledger itself stays untouched.")) return;
    await clearSnapshots();
    refreshSnapshots();
    toast("Snapshots deleted");
  };

  const checkUpdates = async () => {
    setChecking(true);
    const info = await fetchBuildInfo();
    setChecking(false);
    if (!info) {
      toast("Couldn't check for updates — you may be offline");
      return;
    }
    setLatest(info.version);
    toast(
      info.version === APP_VERSION
        ? `You're on the latest version (${info.version})`
        : `Version ${info.version} is available`,
    );
  };

  const loadDemo = () => {
    if (!window.confirm("Replace everything with fresh demo data?")) return;
    dispatch({ type: "data/load-demo" });
    toast("Demo data loaded");
  };

  const erase = () => {
    if (
      !window.confirm(
        "Erase all data on this device? Transactions, budgets, goals and bills will be permanently removed.",
      )
    )
      return;
    dispatch({ type: "data/erase" });
    toast("All data erased");
  };

  const expenseCats = state.categories.filter((category) => category.type === "expense");
  const incomeCats = state.categories.filter((category) => category.type === "income");
  const mergeDiff = useMemo(
    () => (restoreCandidate ? previewMerge(state, restoreCandidate) : null),
    [state, restoreCandidate],
  );
  const ruleMatchTotal = state.rules.reduce(
    (total, rule) => total + countRuleMatches(state, rule),
    0,
  );

  const openNewRule = () =>
    setRuleDraft({
      id: uid("rule"),
      pattern: "",
      categoryId: expenseCats[0]?.id ?? "",
    });

  const saveRule = () => {
    if (!ruleDraft || !ruleDraft.pattern.trim() || !ruleDraft.categoryId) return;
    const exists = state.rules.some((rule) => rule.id === ruleDraft.id);
    dispatch({
      type: "rule/save",
      rule: { ...ruleDraft, pattern: ruleDraft.pattern.trim() },
    });
    toast(exists ? "Rule updated" : "Rule added");
    setRuleDraft(null);
  };
  const lastExportDays = daysSince(state.settings.lastExportAt);
  const newestSnapshot = snapshots[0];

  return (
    <div className="stack">
      <div className="settings-grid">
        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Profile & preferences</h2>
              <p>Make Ledger feel like yours</p>
            </div>
          </div>
          <div className="stack-sm">
            <Field label="Your name">
              <input
                className="input"
                value={state.settings.name}
                onChange={(event) =>
                  dispatch({ type: "settings/update", patch: { name: event.target.value } })
                }
                placeholder="Your name"
              />
            </Field>
            <Field label="Currency">
              <select
                className="select"
                value={currency}
                onChange={(event) =>
                  dispatch({ type: "settings/update", patch: { currency: event.target.value } })
                }
              >
                {CURRENCIES.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.symbol.trim()} — {option.label} ({option.code})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Appearance" hint="System follows your device setting.">
              <Segmented<ThemeValue>
                ariaLabel="Theme"
                value={state.settings.theme}
                onChange={(theme) => dispatch({ type: "settings/update", patch: { theme } })}
                options={[
                  { value: "light", label: "Light", icon: <Sun size={14} /> },
                  { value: "dark", label: "Dark", icon: <Moon size={14} /> },
                  { value: "system", label: "Auto", icon: <Monitor size={14} /> },
                ]}
              />
            </Field>
            <div className="profile-preview">
              <span className="avatar avatar--lg" aria-hidden="true">
                {(state.settings.name || "You").slice(0, 2).toUpperCase()}
              </span>
              <div>
                <strong>{state.settings.name || "You"}</strong>
                <span>
                  Total balance{" "}
                  {formatMoney(
                    state.accounts.reduce(
                      (total, account) => total + accountBalance(account, state.transactions),
                      0,
                    ),
                    currency,
                    { decimals: 0 },
                  )}
                </span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Accounts</h2>
              <p>Bank, card, cash and savings</p>
            </div>
            <Button size="sm" onClick={openNewAccount}>
              <Plus size={15} /> Add
            </Button>
          </div>
          <div className="account-list">
            {state.accounts.map((account) => (
              <div className="setting-row" key={account.id}>
                <div className="account-identity">
                  <span className="account-dot" style={{ background: account.color }} />
                  <div>
                    <strong>{account.name}</strong>
                    <p className="muted small">
                      {ACCOUNT_KINDS.find((kind) => kind.value === account.kind)?.label} · opening{" "}
                      {formatMoney(account.openingBalance, currency, { decimals: 0 })}
                    </p>
                  </div>
                </div>
                <div className="row-actions">
                  <span className="account-balance">
                    {formatMoney(accountBalance(account, state.transactions), currency, {
                      decimals: 0,
                    })}
                  </span>
                  <button
                    className="icon-btn"
                    onClick={() => openEditAccount(account)}
                    aria-label={`Edit ${account.name}`}
                  >
                    <Pencil size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="settings-grid">
        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Categories</h2>
              <p>Organise where your money goes</p>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setCategoryOpen(true)}>
              <Plus size={15} /> New
            </Button>
          </div>
          <div className="stack-sm">
            <span className="section-label">Expenses</span>
            <div className="category-chips">
              {expenseCats.map((category) => (
                <span className="category-chip" key={category.id}>
                  <span
                    className="category-chip-icon"
                    style={{ background: `${category.color}1f`, color: category.color }}
                  >
                    <CategoryIcon name={category.icon} size={14} />
                  </span>
                  {category.name}
                </span>
              ))}
            </div>
            <span className="section-label">Income</span>
            <div className="category-chips">
              {incomeCats.map((category) => (
                <span className="category-chip" key={category.id}>
                  <span
                    className="category-chip-icon"
                    style={{ background: `${category.color}1f`, color: category.color }}
                  >
                    <CategoryIcon name={category.icon} size={14} />
                  </span>
                  {category.name}
                </span>
              ))}
            </div>
          </div>
        </Card>

        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Data & privacy</h2>
              <p>Back up, restore or start over</p>
            </div>
            <span className="stat-icon stat-icon--green">
              <ShieldCheck size={18} />
            </span>
          </div>
          <p className="muted small">
            Everything is stored in this browser on this device. Nothing is uploaded anywhere.
          </p>
          <div className="setting-row setting-row--switch">
            <div>
              <strong>Automatic snapshots</strong>
              <p className="muted small">
                Keep a rolling copy on this device every few hours, so a cleared browser isn't the
                end of your ledger.
              </p>
            </div>
            <Switch
              checked={state.settings.autoBackup}
              onChange={(autoBackup) =>
                dispatch({ type: "settings/update", patch: { autoBackup } })
              }
              label="Automatic snapshots"
            />
          </div>
          <div className="data-actions">
            <Button variant="secondary" onClick={plainExport}>
              <Download size={16} /> Export backup
            </Button>
            <Button variant="secondary" onClick={() => setExportOpen(true)}>
              <Lock size={16} /> Encrypted backup
            </Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              <Upload size={16} /> Restore backup
            </Button>
            <Button variant="secondary" onClick={() => setStatementOpen(true)}>
              <FileSpreadsheet size={16} /> Import statement
            </Button>
            <Button variant="secondary" onClick={() => exportCSV(state)}>
              <Download size={16} /> Export CSV
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json,.ledger,.backup,.txt"
              className="visually-hidden"
              onChange={(event) => {
                void readImport(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </div>
          <p className="muted small data-note">
            <Database size={13} /> {state.transactions.length} transactions ·{" "}
            {state.categories.length} categories · {state.accounts.length} accounts
          </p>
          <p className="muted small">
            <History size={13} />{" "}
            {lastExportDays === null
              ? "No backup exported yet — worth doing today."
              : lastExportDays === 0
                ? "Last backup exported today."
                : `Last backup exported ${lastExportDays} day${lastExportDays === 1 ? "" : "s"} ago.`}
          </p>
          <div className="data-actions data-actions--danger">
            <Button variant="ghost" onClick={loadDemo}>
              <RotateCcw size={16} /> Load demo data
            </Button>
            <Button variant="danger" onClick={erase}>
              <Trash2 size={16} /> Erase all data
            </Button>
          </div>
        </Card>

        <Card className="panel rules-panel">
          <div className="panel-head">
            <div>
              <h2>Categorisation rules</h2>
              <p>Teach Ledger your payees once</p>
            </div>
            <Button size="sm" variant="secondary" onClick={openNewRule}>
              <Plus size={15} /> New rule
            </Button>
          </div>
          <p className="muted small">
            When a note contains a phrase, use the category you choose — on new entries, on
            statement imports and across your existing history.
          </p>
          {state.rules.length > 0 ? (
            <div className="rule-list">
              {state.rules.map((rule) => {
                const category = state.categories.find((item) => item.id === rule.categoryId);
                const matches = countRuleMatches(state, rule);
                return (
                  <div className="rule-row" key={rule.id}>
                    <span className="rule-pattern">
                      <Filter size={14} /> “{rule.pattern}”
                    </span>
                    <span className="rule-arrow" aria-hidden="true">
                      →
                    </span>
                    <span className="rule-category">
                      <span
                        className="tx-icon tx-icon--sm"
                        style={{
                          background: `${category?.color ?? "#8e8e93"}1f`,
                          color: category?.color ?? "#8e8e93",
                        }}
                      >
                        <CategoryIcon name={category?.icon ?? "tag"} size={14} />
                      </span>
                      {category?.name ?? "Missing category"}
                    </span>
                    <span className="rule-matches">
                      {matches} {matches === 1 ? "match" : "matches"}
                    </span>
                    <button
                      className="icon-btn"
                      aria-label={`Edit rule ${rule.pattern}`}
                      onClick={() => setRuleDraft(rule)}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className="icon-btn"
                      aria-label={`Delete rule ${rule.pattern}`}
                      onClick={() => {
                        dispatch({ type: "rule/remove", id: rule.id });
                        toast("Rule deleted");
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rule-empty">
              <Sparkles size={18} />
              <p className="muted small">
                No rules yet. Try “whole foods” → Groceries or “netflix” → Subscriptions.
              </p>
            </div>
          )}
          <div className="data-actions">
            <Button
              variant="secondary"
              size="sm"
              disabled={ruleMatchTotal === 0 || state.rules.length === 0}
              onClick={() => {
                dispatch({ type: "rules/apply" });
                toast(
                  ruleMatchTotal === 1
                    ? "1 transaction recategorised"
                    : `${ruleMatchTotal} transactions recategorised`,
                );
              }}
            >
              <Sparkles size={15} /> Apply to history
            </Button>
            {ruleMatchTotal > 0 && (
              <span className="muted small">
                {ruleMatchTotal} existing {ruleMatchTotal === 1 ? "entry matches" : "entries match"}
              </span>
            )}
          </div>
        </Card>
      </div>

      <div className="settings-grid">
        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Backup history</h2>
              <p>Local snapshots, newest first</p>
            </div>
            <span className="stat-icon stat-icon--soft">
              <HardDrive size={18} />
            </span>
          </div>
          {!snapshotsSupported() ? (
            <p className="muted small">This browser doesn't allow local snapshots.</p>
          ) : snapshots.length === 0 ? (
            <p className="muted small">
              No snapshots yet. One is taken automatically when you use Ledger, or you can take one
              now.
            </p>
          ) : (
            <div className="backup-list">
              {snapshots.slice(0, 6).map((snapshot) => (
                <div className="backup-row" key={snapshot.id}>
                  <div className="backup-main">
                    <strong>{SNAPSHOT_DATE.format(snapshot.createdAt)}</strong>
                    <span>
                      {snapshot.transactions} transactions · {formatBytes(snapshot.bytes)}
                    </span>
                  </div>
                  <Button
                    variant="soft"
                    size="sm"
                    onClick={() => void restoreSnapshot(snapshot)}
                    disabled={snapshotBusy}
                  >
                    Restore
                  </Button>
                </div>
              ))}
            </div>
          )}
          <div className="data-actions">
            <Button variant="secondary" size="sm" onClick={() => void takeSnapshot()} disabled={snapshotBusy}>
              <History size={15} /> Snapshot now
            </Button>
            {snapshots.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => void clearAllSnapshots()}>
                Clear snapshots
              </Button>
            )}
          </div>
          {newestSnapshot && (
            <p className="muted small">
              Latest snapshot {daysSince(newestSnapshot.createdAt) === 0
                ? "today"
                : `${daysSince(newestSnapshot.createdAt)} day${daysSince(newestSnapshot.createdAt) === 1 ? "" : "s"} ago`}
              .
            </p>
          )}
        </Card>

        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>App & updates</h2>
              <p>Version {APP_VERSION}</p>
            </div>
            <span className="stat-icon stat-icon--purple">
              <ArrowUpCircle size={18} />
            </span>
          </div>
          <div className="stack-sm">
            <div className="setting-row">
              <div>
                <strong>Android app</strong>
                <p className="muted small">
                  Download the signed APK. Updating keeps your data — the app uses a stable signing
                  key and the same filename.
                </p>
              </div>
              <a className="btn btn--secondary btn--sm" href={APK_URL} target="_blank" rel="noreferrer">
                <Download size={15} /> APK
              </a>
            </div>
            <div className="setting-row">
              <div>
                <strong>iPhone & iPad</strong>
                <p className="muted small">
                  Open the site in Safari → Share → Add to Home Screen. A TestFlight build is
                  documented in the repo.
                </p>
              </div>
              <a className="btn btn--ghost btn--sm" href={IOS_GUIDE_URL} target="_blank" rel="noreferrer">
                <ExternalLink size={15} /> Guide
              </a>
            </div>
            <div className="setting-row">
              <div>
                <strong>Check for updates</strong>
                <p className="muted small">
                  {latest
                    ? latest === APP_VERSION
                      ? `You're up to date on ${latest}.`
                      : `Version ${latest} is available.`
                    : isAndroidShell()
                      ? "Update by downloading the latest APK."
                      : "Compare this install with the published build."}
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => void checkUpdates()} disabled={checking}>
                <RefreshCw size={15} /> {checking ? "Checking…" : "Check"}
              </Button>
            </div>
            {encryptionSupported() ? null : (
              <p className="muted small">
                Encrypted backups need a secure (https) context; plain backups still work.
              </p>
            )}
          </div>
        </Card>
      </div>

      <InstallApp />

      <Sheet
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title="Encrypted backup"
        subtitle="AES-GCM protected. Without the passphrase the file is unreadable."
        size="sm"
        footer={
          <Button onClick={() => void encryptedExport()} disabled={exportBusy} className="sheet-save">
            {exportBusy ? "Encrypting…" : "Download encrypted backup"}
          </Button>
        }
      >
        <div className="stack-sm">
          <Field label="Passphrase" hint="At least 6 characters. Store it somewhere safe — it can't be recovered.">
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              value={exportPassword}
              onChange={(event) => setExportPassword(event.target.value)}
            />
          </Field>
          <Field label="Confirm passphrase">
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              value={exportConfirm}
              onChange={(event) => setExportConfirm(event.target.value)}
            />
          </Field>
          <p className="muted small">
            <KeyRound size={13} /> Keep a plain backup too if you ever forget the passphrase.
          </p>
        </div>
      </Sheet>

      <Sheet
        open={!!lockedFile}
        onClose={() => setLockedFile(null)}
        title="Unlock backup"
        subtitle={lockedFile?.name}
        size="sm"
        footer={
          <Button onClick={() => void unlockImport()} disabled={unlocking || !filePassword}>
            {unlocking ? "Unlocking…" : "Unlock"}
          </Button>
        }
      >
        <Field label="Passphrase">
          <input
            className="input"
            type="password"
            autoFocus
            value={filePassword}
            onChange={(event) => setFilePassword(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void unlockImport();
            }}
          />
        </Field>
      </Sheet>

      <Sheet
        open={!!restoreCandidate}
        onClose={() => setRestoreCandidate(null)}
        title="Restore backup"
        subtitle={restoreName}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => applyRestore("merge")}>
              Merge {mergeDiff && mergeDiff.transactionsAdded > 0
                ? `${mergeDiff.transactionsAdded} new`
                : "into this ledger"}
            </Button>
            <Button onClick={() => applyRestore("replace")}>Replace everything</Button>
          </>
        }
      >
        {restoreCandidate && mergeDiff && (
          <div className="stack-sm">
            <p className="muted small">
              {restoreName || "This file"} holds {restoreCandidate.transactions.length}{" "}
              transactions, {restoreCandidate.accounts.length} accounts and{" "}
              {restoreCandidate.categories.length} categories. Nothing changes until you choose.
            </p>
            <div className="restore-diff">
              <div className="restore-diff-row">
                <span>Transactions</span>
                <strong>
                  {mergeDiff.transactionsAdded > 0 ? `+${mergeDiff.transactionsAdded}` : "none new"}
                </strong>
                <em>
                  {mergeDiff.transactionsSkipped > 0
                    ? `${mergeDiff.transactionsSkipped} already here`
                    : "nothing duplicated"}
                </em>
              </div>
              {[
                ["Accounts", mergeDiff.accountsAdded],
                ["Categories", mergeDiff.categoriesAdded],
                ["Budgets", mergeDiff.budgetsAdded],
                ["Bills", mergeDiff.recurringAdded],
                ["Goals", mergeDiff.goalsAdded],
                ["Rules", mergeDiff.rulesAdded],
                ["Saved layouts", mergeDiff.importProfilesAdded],
              ]
                .filter(([, count]) => (count as number) > 0)
                .map(([label, count]) => (
                  <div className="restore-diff-row" key={label as string}>
                    <span>{label}</span>
                    <strong>+{count}</strong>
                    <em>new</em>
                  </div>
                ))}
            </div>
            <p className="muted small">
              <strong>Merge</strong> keeps what's here and only adds the rows above — the safest
              choice between devices. <strong>Replace</strong> swaps this device's{" "}
              {state.transactions.length} transactions for the file's{" "}
              {restoreCandidate.transactions.length}.
            </p>
          </div>
        )}
      </Sheet>

      <Sheet
        open={!!ruleDraft}
        onClose={() => setRuleDraft(null)}
        title={
          state.rules.some((rule) => rule.id === ruleDraft?.id) ? "Edit rule" : "New rule"
        }
        subtitle="Matched anywhere in the note, ignoring capitalisation."
        size="sm"
        footer={
          <>
            {state.rules.some((rule) => rule.id === ruleDraft?.id) && (
              <Button
                variant="danger"
                onClick={() => {
                  if (ruleDraft) dispatch({ type: "rule/remove", id: ruleDraft.id });
                  setRuleDraft(null);
                  toast("Rule deleted");
                }}
              >
                <Trash2 size={16} /> Delete
              </Button>
            )}
            <Button
              onClick={saveRule}
              disabled={!ruleDraft?.pattern.trim() || !ruleDraft?.categoryId}
              className="sheet-save"
            >
              Save rule
            </Button>
          </>
        }
      >
        {ruleDraft && (
          <div className="stack-sm">
            <Field
              label="When the note contains"
              hint="A merchant or payee fragment, e.g. whole foods, netflix, uber."
            >
              <input
                className="input"
                placeholder="e.g. whole foods"
                value={ruleDraft.pattern}
                autoFocus
                onChange={(event) =>
                  setRuleDraft({ ...ruleDraft, pattern: event.target.value })
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") saveRule();
                }}
              />
            </Field>
            <Field label="Use category">
              <select
                className="select"
                value={ruleDraft.categoryId}
                onChange={(event) =>
                  setRuleDraft({ ...ruleDraft, categoryId: event.target.value })
                }
              >
                <optgroup label="Expenses">
                  {expenseCats.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Income">
                  {incomeCats.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </Field>
            <p className="muted small">
              {countRuleMatches(state, ruleDraft) === 1
                ? "1 existing entry matches this rule."
                : `${countRuleMatches(state, ruleDraft)} existing entries match this rule.`}{" "}
              Use <strong>Apply to history</strong> after saving.
            </p>
          </div>
        )}
      </Sheet>

      <ImportSheet open={statementOpen} onClose={() => setStatementOpen(false)} />

      <Sheet
        open={!!accountDraft}
        onClose={() => setAccountDraft(null)}
        title={isEditingAccount ? "Edit account" : "New account"}
        subtitle="Balances update automatically from your transactions."
        size="sm"
        footer={
          <>
            {isEditingAccount && (
              <Button variant="danger" onClick={removeAccount}>
                <Trash2 size={16} /> Delete
              </Button>
            )}
            <Button
              onClick={saveAccount}
              disabled={!accountDraft?.name.trim()}
              className="sheet-save"
            >
              Save account
            </Button>
          </>
        }
      >
        {accountDraft && (
          <div className="stack-sm">
            <Field label="Account name">
              <input
                className="input"
                placeholder="e.g. Everyday, Chase Sapphire"
                value={accountDraft.name}
                onChange={(event) =>
                  setAccountDraft({ ...accountDraft, name: event.target.value })
                }
              />
            </Field>
            <div className="form-grid">
              <Field label="Type">
                <select
                  className="select"
                  value={accountDraft.kind}
                  onChange={(event) =>
                    setAccountDraft({
                      ...accountDraft,
                      kind: event.target.value as AccountKind,
                    })
                  }
                >
                  {ACCOUNT_KINDS.map((kind) => (
                    <option key={kind.value} value={kind.value}>
                      {kind.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Opening balance">
                <input
                  className="input input--money"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={accountAmount}
                  onChange={(event) => {
                    const cleaned = event.target.value.replace(/[^0-9.-]/g, "");
                    setAccountAmount(cleaned);
                  }}
                />
              </Field>
            </div>
            <Field label="Colour">
              <div className="swatches">
                {COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`swatch ${accountDraft.color === color ? "is-selected" : ""}`}
                    style={{ background: color }}
                    aria-label={`Use colour ${color}`}
                    onClick={() => setAccountDraft({ ...accountDraft, color })}
                  />
                ))}
              </div>
            </Field>
          </div>
        )}
      </Sheet>

      <Sheet
        open={categoryOpen}
        onClose={() => setCategoryOpen(false)}
        title="New category"
        subtitle="Give it a name, icon and colour."
        size="sm"
        footer={
          <Button
            onClick={addCategory}
            disabled={!newCategory.name.trim()}
            className="sheet-save"
          >
            Add category
          </Button>
        }
      >
        <div className="stack-sm">
          <Segmented<TxType>
            ariaLabel="Category type"
            value={newCategory.type}
            onChange={(type) => setNewCategory({ ...newCategory, type })}
            options={[
              { value: "expense", label: "Expense" },
              { value: "income", label: "Income" },
            ]}
          />
          <Field label="Name">
            <input
              className="input"
              placeholder="e.g. Pets, Side hustle"
              value={newCategory.name}
              onChange={(event) => setNewCategory({ ...newCategory, name: event.target.value })}
            />
          </Field>
          <Field label="Icon">
            <div className="icon-grid">
              {ICON_NAMES.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  className={`icon-option ${newCategory.icon === icon ? "is-selected" : ""}`}
                  style={
                    newCategory.icon === icon
                      ? { background: `${newCategory.color}1f`, color: newCategory.color }
                      : undefined
                  }
                  onClick={() => setNewCategory({ ...newCategory, icon })}
                  aria-label={icon}
                >
                  <CategoryIcon name={icon} size={18} />
                </button>
              ))}
            </div>
          </Field>
          <Field label="Colour">
            <div className="swatches">
              {COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className={`swatch ${newCategory.color === color ? "is-selected" : ""}`}
                  style={{ background: color }}
                  aria-label={`Use colour ${color}`}
                  onClick={() => setNewCategory({ ...newCategory, color })}
                />
              ))}
            </div>
          </Field>
          <div className="category-preview">
            <span
              className="tx-icon"
              style={{ background: `${newCategory.color}1f`, color: newCategory.color }}
            >
              <CategoryIcon name={newCategory.icon} size={17} />
            </span>
            <div>
              <strong>{newCategory.name || "Category name"}</strong>
              <span>{newCategory.type === "income" ? "Income" : "Expense"} category</span>
            </div>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
