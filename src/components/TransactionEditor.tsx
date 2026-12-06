import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Plus, SplitSquareHorizontal, Trash2, X } from "lucide-react";
import type { Transaction, TxKind, TxType } from "../types";
import { useStore, uid } from "../lib/store";
import { formatMoney, symbolOf, todayISO } from "../lib/format";
import { allocate, roundMoney, toCents } from "../lib/money";
import { matchingRule } from "../lib/rules";
import { Button, Field, Sheet, useToast } from "./ui";
import { CategoryIcon } from "./CategoryIcon";

export interface EditorPrefill {
  amount?: string;
  note?: string;
  date?: string;
}

interface SplitDraft {
  categoryId: string;
  amount: string;
}

export function TransactionEditor({
  open,
  onClose,
  editing,
  defaultDate,
  prefill,
}: {
  open: boolean;
  onClose: () => void;
  editing: Transaction | null;
  defaultDate?: string;
  prefill?: EditorPrefill | null;
}) {
  const { state, dispatch } = useStore();
  const { toast } = useToast();
  const currency = state.settings.currency;

  const [type, setType] = useState<TxKind>("expense");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("food");
  /** Stops a payee rule from overriding a category the user picked by hand. */
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [accountId, setAccountId] = useState(state.accounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(state.accounts[1]?.id ?? "");
  const [date, setDate] = useState(defaultDate ?? todayISO());
  const [note, setNote] = useState("");
  const [tags, setTags] = useState("");
  const [splitsOn, setSplitsOn] = useState(false);
  const [splits, setSplits] = useState<SplitDraft[]>([]);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setType(editing.type);
      setAmount(String(editing.amount));
      setCategoryId(editing.categoryId);
      setAccountId(editing.accountId);
      setToAccountId(editing.toAccountId ?? state.accounts.find((a) => a.id !== editing.accountId)?.id ?? "");
      setDate(editing.date);
      setNote(editing.note);
      setTags((editing.tags ?? []).join(", "));
      setSplitsOn(!!editing.splits?.length);
      setSplits((editing.splits ?? []).map((split) => ({ categoryId: split.categoryId, amount: String(split.amount) })));
      setCategoryTouched(true);
    } else {
      const firstExpense = state.categories.find((c) => c.type === "expense");
      setType("expense");
      setAmount(prefill?.amount ?? "");
      setCategoryId(firstExpense?.id ?? "food");
      setAccountId(state.accounts[0]?.id ?? "");
      setToAccountId(state.accounts[1]?.id ?? "");
      setDate(prefill?.date ?? defaultDate ?? todayISO());
      setNote(prefill?.note ?? "");
      setTags("");
      setSplitsOn(false);
      setSplits([]);
      setCategoryTouched(false);
    }
    // Intentionally only resets when the sheet opens or the edited item changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing, defaultDate, prefill]);

  const categories = useMemo(
    () => state.categories.filter((c) => c.type === (type === "income" ? "income" : "expense")),
    [state.categories, type],
  );

  const changeType = (next: TxKind) => {
    setType(next);
    setCategoryTouched(false);
    if (next === "transfer") {
      setSplitsOn(false);
      if (toAccountId === accountId) {
        setToAccountId(state.accounts.find((account) => account.id !== accountId)?.id ?? "");
      }
      return;
    }
    const first = state.categories.find((c) => c.type === next);
    if (first) setCategoryId(first.id);
  };

  const handleAmount = (raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    if (/^\d*\.?\d{0,2}$/.test(cleaned)) setAmount(cleaned);
  };

  const value = Number(amount);
  const amountCents = Number.isFinite(value) ? toCents(value) : 0;
  const splitCents = splits.reduce((total, split) => total + toCents(Number(split.amount) || 0), 0);
  const splitsBalanced = splitsOn ? splitCents === amountCents && splits.length > 0 : true;

  const valid =
    Number.isFinite(value) &&
    value > 0 &&
    !!date &&
    (type === "transfer"
      ? !!accountId && !!toAccountId && accountId !== toAccountId
      : !!categoryId && !!accountId && splitsBalanced);

  const toggleSplits = () => {
    if (splitsOn) {
      setSplitsOn(false);
      setSplits([]);
      return;
    }
    setSplitsOn(true);
    setSplits([{ categoryId, amount: amount || "" }]);
  };

  const addSplit = () => {
    const parts = allocate(amountCents / 100, [...splits.map(() => 1), 1]);
    setSplits((current) => [
      ...current.map((split, index) => ({ ...split, amount: parts[index].toFixed(2) })),
      {
        categoryId: categories.find((c) => !current.some((split) => split.categoryId === c.id))?.id ?? categoryId,
        amount: parts[parts.length - 1].toFixed(2),
      },
    ]);
  };

  const removeSplit = (index: number) => {
    setSplits((current) => {
      const next = current.filter((_, i) => i !== index);
      if (next.length === 0) return next;
      const parts = allocate(amountCents / 100, next.map(() => 1));
      return next.map((split, i) => ({ ...split, amount: parts[i].toFixed(2) }));
    });
  };

  const save = () => {
    if (!valid) return;
    const parsedTags = tags
      .split(",")
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 8);
    const tx: Transaction = {
      id: editing?.id ?? uid(),
      type,
      amount: roundMoney(value),
      categoryId: type === "transfer" ? editing?.categoryId ?? "" : categoryId,
      accountId,
      date,
      note: note.trim(),
      toAccountId: type === "transfer" ? toAccountId : undefined,
      splits:
        type === "expense" && splitsOn && splits.length > 0
          ? splits.map((split) => ({
              categoryId: split.categoryId,
              amount: roundMoney(Number(split.amount) || 0),
            }))
          : undefined,
      tags: parsedTags.length > 0 ? parsedTags : undefined,
      recurringId: editing?.recurringId,
      externalId: editing?.externalId,
    };
    dispatch(editing ? { type: "tx/update", tx } : { type: "tx/add", tx });
    toast(
      editing
        ? "Transaction updated"
        : type === "transfer"
          ? "Transfer added"
          : `${type === "income" ? "Income" : "Expense"} added`,
    );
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

  const options: { value: TxKind; label: string }[] = [
    { value: "expense", label: "Expense" },
    { value: "income", label: "Income" },
    { value: "transfer", label: "Transfer" },
  ];

  const destination = state.accounts.find((account) => account.id === toAccountId);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? "Edit transaction" : "Add transaction"}
      subtitle={
        editing
          ? "Update the details or remove this entry."
          : "Log an expense, income or a move between accounts."
      }
      footer={
        <>
          {editing && (
            <Button variant="danger" size="md" onClick={remove} aria-label="Delete transaction">
              <Trash2 size={16} />
              Delete
            </Button>
          )}
          <Button onClick={save} disabled={!valid} className="sheet-save">
            {editing ? "Save changes" : type === "transfer" ? "Add transfer" : "Add transaction"}
          </Button>
        </>
      }
    >
      <div className={`segmented segmented--full segmented--${options.length}`} role="tablist" aria-label="Transaction type">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={type === option.value}
            className={`segmented-item ${type === option.value ? "is-active" : ""}`}
            onClick={() => changeType(option.value)}
          >
            <span className="segmented-label">{option.label}</span>
          </button>
        ))}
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

      {type === "transfer" ? (
        <div className="transfer-preview">
          <span className="transfer-leg">
            {state.accounts.find((account) => account.id === accountId)?.name ?? "From"}
          </span>
          <ArrowLeftRight size={18} aria-hidden="true" />
          <span className="transfer-leg">{destination?.name ?? "To"}</span>
        </div>
      ) : (
        <>
          <div className="form-label">
            Category
            {type === "expense" && (
              <button type="button" className="split-toggle" onClick={toggleSplits}>
                <SplitSquareHorizontal size={14} />
                {splitsOn ? "Cancel split" : "Split across categories"}
              </button>
            )}
          </div>
          {!splitsOn && (
            <div className="cat-grid">
              {categories.map((category) => {
                const selected = category.id === categoryId;
                return (
                  <button
                    key={category.id}
                    type="button"
                    className={`cat-option ${selected ? "is-selected" : ""}`}
                    onClick={() => {
                      setCategoryId(category.id);
                      setCategoryTouched(true);
                    }}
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
          )}

          {splitsOn && (
            <div className="split-list">
              {splits.map((split, index) => (
                <div className="split-row" key={index}>
                  <select
                    className="select"
                    aria-label={`Split ${index + 1} category`}
                    value={split.categoryId}
                    onChange={(event) =>
                      setSplits((current) =>
                        current.map((item, i) =>
                          i === index ? { ...item, categoryId: event.target.value } : item,
                        ),
                      )
                    }
                  >
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                  <input
                    className="input input--money"
                    inputMode="decimal"
                    aria-label={`Split ${index + 1} amount`}
                    value={split.amount}
                    onChange={(event) => {
                      const cleaned = event.target.value.replace(/[^0-9.]/g, "");
                      if (!/^\d*\.?\d{0,2}$/.test(cleaned)) return;
                      setSplits((current) =>
                        current.map((item, i) => (i === index ? { ...item, amount: cleaned } : item)),
                      );
                    }}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Remove split"
                    onClick={() => removeSplit(index)}
                    disabled={splits.length <= 1}
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
              <div className="split-foot">
                <span className={splitsBalanced ? "muted small" : "import-error"}>
                  {splitsBalanced
                    ? "Split adds up to the total."
                    : `${formatMoney(splitCents / 100, currency)} of ${formatMoney(
                        amountCents / 100,
                        currency,
                      )} assigned`}
                </span>
                <Button variant="ghost" size="sm" onClick={addSplit}>
                  <Plus size={14} /> Add split
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <div className="form-grid">
        <Field label={type === "transfer" ? "From account" : "Account"}>
          <select
            className="select"
            value={accountId}
            onChange={(event) => {
              const next = event.target.value;
              setAccountId(next);
              if (next === toAccountId) {
                setToAccountId(state.accounts.find((account) => account.id !== next)?.id ?? "");
              }
            }}
          >
            {state.accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
        </Field>
        {type === "transfer" ? (
          <Field label="To account">
            <select
              className="select"
              value={toAccountId}
              onChange={(event) => setToAccountId(event.target.value)}
            >
              {state.accounts.map((account) => (
                <option key={account.id} value={account.id} disabled={account.id === accountId}>
                  {account.name}
                </option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Date">
            <input
              className="input"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </Field>
        )}
      </div>

      {type === "transfer" && (
        <Field label="Date">
          <input
            className="input"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </Field>
      )}

      <Field label="Note" hint="Will appear in your activity list.">
        <input
          className="input"
          placeholder="e.g. Whole Foods, rent, client payment"
          value={note}
          onChange={(event) => {
            const nextNote = event.target.value;
            setNote(nextNote);
            if (editing || categoryTouched || type === "transfer") return;
            const rule = matchingRule(state.rules, nextNote);
            const category = rule
              ? state.categories.find((item) => item.id === rule.categoryId && item.type === type)
              : undefined;
            if (category) setCategoryId(category.id);
          }}
        />
      </Field>

      <Field label="Tags" hint="Comma separated, e.g. work, reimbursable.">
        <input
          className="input"
          placeholder="Optional"
          value={tags}
          onChange={(event) => setTags(event.target.value)}
        />
      </Field>

      <div className="editor-total">
        <span>
          {type === "transfer" ? "Moving" : type === "income" ? "Income amount" : "Expense amount"}
        </span>
        <strong className={type === "income" ? "amount-income" : ""}>
          {type === "income" ? "+" : type === "expense" ? "−" : ""}
          {formatMoney(Number.isFinite(value) ? value : 0, currency)}
        </strong>
      </div>
    </Sheet>
  );
}
