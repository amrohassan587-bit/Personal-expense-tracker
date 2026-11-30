import { useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import type { Transaction, TxType } from "../types";
import { useStore, uid } from "../lib/store";
import { formatMoney, symbolOf, todayISO } from "../lib/format";
import { Button, Field, Sheet, useToast } from "./ui";
import { CategoryIcon } from "./CategoryIcon";

export function TransactionEditor({
  open,
  onClose,
  editing,
  defaultDate,
}: {
  open: boolean;
  onClose: () => void;
  editing: Transaction | null;
  defaultDate?: string;
}) {
  const { state, dispatch } = useStore();
  const { toast } = useToast();
  const currency = state.settings.currency;

  const [type, setType] = useState<TxType>("expense");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("food");
  const [accountId, setAccountId] = useState(state.accounts[0]?.id ?? "");
  const [date, setDate] = useState(defaultDate ?? todayISO());
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setType(editing.type);
      setAmount(String(editing.amount));
      setCategoryId(editing.categoryId);
      setAccountId(editing.accountId);
      setDate(editing.date);
      setNote(editing.note);
    } else {
      const firstExpense = state.categories.find((c) => c.type === "expense");
      setType("expense");
      setAmount("");
      setCategoryId(firstExpense?.id ?? "food");
      setAccountId(state.accounts[0]?.id ?? "");
      setDate(defaultDate ?? todayISO());
      setNote("");
    }
    // Intentionally only resets when the sheet opens or the edited item changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, defaultDate]);

  const categories = useMemo(
    () => state.categories.filter((c) => c.type === type),
    [state.categories, type],
  );

  const changeType = (next: TxType) => {
    setType(next);
    const first = state.categories.find((c) => c.type === next);
    if (first) setCategoryId(first.id);
  };

  const handleAmount = (raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    if (/^\d*\.?\d{0,2}$/.test(cleaned)) setAmount(cleaned);
  };

  const value = Number(amount);
  const valid = Number.isFinite(value) && value > 0 && categoryId && accountId && date;

  const save = () => {
    if (!valid) return;
    const tx: Transaction = {
      id: editing?.id ?? uid(),
      type,
      amount: Math.round(value * 100) / 100,
      categoryId,
      accountId,
      date,
      note: note.trim(),
    };
    dispatch(editing ? { type: "tx/update", tx } : { type: "tx/add", tx });
    toast(editing ? "Transaction updated" : `${type === "income" ? "Income" : "Expense"} added`);
    onClose();
  };

  const remove = () => {
    if (!editing) return;
    dispatch({ type: "tx/remove", id: editing.id });
    toast("Transaction deleted", {
      label: "Undo",
      onClick: () => dispatch({ type: "tx/add", tx: editing }),
    });
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? "Edit transaction" : "Add transaction"}
      subtitle={editing ? "Update the details or remove this entry." : "Log a new expense or income."}
      footer={
        <>
          {editing && (
            <Button variant="danger" size="md" onClick={remove} aria-label="Delete transaction">
              <Trash2 size={16} />
              Delete
            </Button>
          )}
          <Button onClick={save} disabled={!valid} className="sheet-save">
            {editing ? "Save changes" : "Add transaction"}
          </Button>
        </>
      }
    >
      <div className="segmented segmented--full" role="tablist" aria-label="Transaction type">
        <button
          type="button"
          role="tab"
          aria-selected={type === "expense"}
          className={`segmented-item ${type === "expense" ? "is-active" : ""}`}
          onClick={() => changeType("expense")}
        >
          <span className="segmented-label">Expense</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={type === "income"}
          className={`segmented-item ${type === "income" ? "is-active" : ""}`}
          onClick={() => changeType("income")}
        >
          <span className="segmented-label">Income</span>
        </button>
        <span
          className={`segmented-pill-flat ${type === "income" ? "is-right" : ""}`}
          aria-hidden="true"
        />
      </div>

      <div className="amount-field">
        <span className="amount-symbol">{symbolOf(currency)}</span>
        <input
          className="amount-input"
          inputMode="decimal"
          placeholder="0.00"
          aria-label="Amount"
          value={amount}
          autoFocus
          onChange={(event) => handleAmount(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") save();
          }}
        />
      </div>

      <div className="form-label">Category</div>
      <div className="cat-grid">
        {categories.map((category) => {
          const selected = category.id === categoryId;
          return (
            <button
              key={category.id}
              type="button"
              className={`cat-option ${selected ? "is-selected" : ""}`}
              onClick={() => setCategoryId(category.id)}
              style={
                selected
                  ? {
                      color: category.color,
                      background: `${category.color}1f`,
                      boxShadow: `inset 0 0 0 1.5px ${category.color}`,
                    }
                  : undefined
              }
            >
              <CategoryIcon name={category.icon} size={19} />
              <span>{category.name}</span>
            </button>
          );
        })}
      </div>

      <div className="form-grid">
        <Field label="Account">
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
        <Field label="Date">
          <input
            className="input"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
      </div>

      <Field label="Note" hint="Will appear in your activity list.">
        <input
          className="input"
          placeholder="e.g. Whole Foods, rent, client payment"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>

      <div className="editor-total">
        <span>{type === "income" ? "Income amount" : "Expense amount"}</span>
        <strong className={type === "income" ? "amount-income" : ""}>
          {type === "income" ? "+" : "−"}
          {formatMoney(Number.isFinite(value) ? value : 0, currency)}
        </strong>
      </div>
    </Sheet>
  );
}
