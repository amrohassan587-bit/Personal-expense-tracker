import { useRef, useState } from "react";
import {
  Database,
  Download,
  Monitor,
  Moon,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
} from "lucide-react";
import type { Account, AccountKind, Category, TxType } from "../types";
import { normalizeState, uid, useStore } from "../lib/store";
import { exportCSV, exportJSON } from "../lib/data";
import { CURRENCIES, formatMoney } from "../lib/format";
import { accountBalance } from "../lib/compute";
import {
  Button,
  Card,
  Field,
  Segmented,
  Sheet,
  useToast,
} from "../components/ui";
import { InstallApp } from "../components/InstallApp";
import { CategoryIcon, ICON_NAMES } from "../components/CategoryIcon";
import { ACCOUNT_KINDS, COLORS } from "../lib/colors";

type ThemeValue = "light" | "dark" | "system";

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

  const handleImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = normalizeState(JSON.parse(text));
      if (!parsed) throw new Error("invalid");
      dispatch({ type: "data/replace", state: parsed });
      toast("Backup restored");
    } catch {
      toast("That file isn't a valid Ledger backup");
    }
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
              <span
                className="avatar avatar--lg"
                aria-hidden="true"
              >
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
          <div className="data-actions">
            <Button variant="secondary" onClick={() => exportJSON(state)}>
              <Download size={16} /> Export backup
            </Button>
            <Button variant="secondary" onClick={() => exportCSV(state)}>
              <Download size={16} /> Export CSV
            </Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              <Upload size={16} /> Import backup
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="visually-hidden"
              onChange={(event) => {
                void handleImport(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <Button variant="ghost" onClick={loadDemo}>
              <RotateCcw size={16} /> Load demo data
            </Button>
            <Button variant="danger" onClick={erase}>
              <Trash2 size={16} /> Erase all data
            </Button>
          </div>
          <p className="muted small data-note">
            <Database size={13} /> {state.transactions.length} transactions ·{" "}
            {state.categories.length} categories · {state.accounts.length} accounts
          </p>
        </Card>

        <InstallApp />
      </div>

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
