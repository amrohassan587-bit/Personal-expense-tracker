import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  Check,
  Pencil,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { Frequency, Recurring as RecurringItem, TxType } from "../types";
import { useStore, uid } from "../lib/store";
import { daysUntil, formatDayLabel, formatMoney, money0, relativeDue, todayISO } from "../lib/format";
import { recurringMonthlyTotal, sum } from "../lib/compute";
import { detectSubscriptions, type DetectedSubscription } from "../lib/detect";
import { cashflowForecast, dueOccurrences, forecastEntries } from "../lib/recurring";
import {
  Button,
  Card,
  EmptyState,
  Field,
  Segmented,
  Sheet,
  Switch,
  useToast,
} from "../components/ui";
import { CategoryIcon } from "../components/CategoryIcon";

const FREQUENCIES: { value: Frequency; label: string }[] = [
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

const suffix: Record<Frequency, string> = { weekly: "/wk", monthly: "/mo", yearly: "/yr" };

function blankItem(): RecurringItem {
  return {
    id: uid("rec"),
    name: "",
    amount: 0,
    type: "expense",
    categoryId: "subscriptions",
    accountId: "checking",
    frequency: "monthly",
    nextDate: todayISO(),
    active: true,
  };
}

export function Recurring() {
  const { state, dispatch } = useStore();
  const { toast } = useToast();
  const currency = state.settings.currency;
  const [draft, setDraft] = useState<RecurringItem | null>(null);
  const [amount, setAmount] = useState("");
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  const items = useMemo(
    () => [...state.recurring].sort((a, b) => Number(b.active) - Number(a.active) || a.nextDate.localeCompare(b.nextDate)),
    [state.recurring],
  );
  const monthly = recurringMonthlyTotal(state);
  const active = state.recurring.filter((item) => item.active);
  const dueSoon = active.filter((item) => daysUntil(item.nextDate) <= 7).length;
  const nextThirty = sum(
    active
      .filter((item) => daysUntil(item.nextDate) <= 30)
      .map((item) => item.amount),
  );
  const annual = monthly * 12;

  const detected = useMemo(
    () => detectSubscriptions(state).filter((item) => !dismissed.has(item.id)),
    [state, dismissed],
  );

  const forecast = useMemo(() => cashflowForecast(state), [state]);
  const upcoming = useMemo(() => forecastEntries(state, 30), [state]);
  const dueNow = useMemo(() => dueOccurrences(state), [state]);
  const dueCount = dueNow.reduce((total, entry) => total + entry.dates.length, 0);

  const postDue = () => {
    dispatch({ type: "recurring/postDue" });
    toast(`${dueCount} due ${dueCount === 1 ? "bill" : "bills"} posted`);
  };

  const trackDetected = (item: DetectedSubscription) => {
    dispatch({
      type: "recurring/save",
      item: {
        id: uid("rec"),
        name: item.name,
        amount: item.amount,
        type: "expense",
        categoryId: item.categoryId,
        accountId: item.accountId,
        frequency: item.frequency,
        nextDate: item.nextDate,
        active: true,
      },
    });
    setDismissed((current) => new Set(current).add(item.id));
    toast(`${item.name} is now tracked`);
  };

  const openNew = () => {
    const item = blankItem();
    setDraft({ ...item, categoryId: state.categories.find((c) => c.type === "expense")?.id ?? "food", accountId: state.accounts[0]?.id ?? "checking" });
    setAmount("");
  };

  const openEdit = (item: RecurringItem) => {
    setDraft(item);
    setAmount(String(item.amount));
  };

  const save = () => {
    if (!draft) return;
    const value = Number(amount);
    if (!draft.name.trim() || !Number.isFinite(value) || value <= 0) return;
    dispatch({
      type: "recurring/save",
      item: { ...draft, name: draft.name.trim(), amount: Math.round(value * 100) / 100 },
    });
    toast(state.recurring.some((item) => item.id === draft.id) ? "Bill updated" : "Recurring payment added");
    setDraft(null);
  };

  const remove = () => {
    if (!draft) return;
    dispatch({ type: "recurring/remove", id: draft.id });
    toast("Recurring payment removed");
    setDraft(null);
  };

  const pay = (item: RecurringItem) => {
    dispatch({ type: "recurring/pay", id: item.id });
    toast(`${item.name} marked as paid`);
  };

  return (
    <div className="stack">
      <section className="insight-grid insight-grid--three">
        <Card className="stat">
          <div className="stat-head">
            <span>Monthly commitments</span>
            <span className="stat-icon stat-icon--soft">
              <Repeat size={17} />
            </span>
          </div>
          <div className="stat-value">{money0(monthly, currency)}</div>
          <div className="stat-foot">
            <span className="stat-note">{formatMoney(annual, currency, { decimals: 0 })} per year</span>
          </div>
        </Card>
        <Card className="stat">
          <div className="stat-head">
            <span>Active bills</span>
            <span className="stat-icon stat-icon--green">
              <Check size={17} />
            </span>
          </div>
          <div className="stat-value">
            {active.length}
            <span className="stat-value-sub"> of {state.recurring.length}</span>
          </div>
          <div className="stat-foot">
            <span className="stat-note">
              {state.recurring.filter((item) => !item.active).length} paused
            </span>
          </div>
        </Card>
        <Card className="stat">
          <div className="stat-head">
            <span>Next 30 days</span>
            <span className="stat-icon stat-icon--purple">
              <CalendarClock size={17} />
            </span>
          </div>
          <div className="stat-value">{money0(nextThirty, currency)}</div>
          <div className="stat-foot">
            <span className="stat-note">{dueSoon} due within 7 days</span>
          </div>
        </Card>
      </section>

      {dueCount > 0 && (
        <Card className="panel due-panel">
          <div className="due-banner">
            <span className="due-banner-icon">
              <CalendarClock size={20} />
            </span>
            <div className="due-banner-main">
              <strong>
                {dueCount} {dueCount === 1 ? "payment is" : "payments are"} due
              </strong>
              <p className="muted small">
                {state.settings.autoPostBills
                  ? "They post automatically when you open Ledger. Log them now instead?"
                  : "Automatic posting is off, so these are waiting for you."}
              </p>
            </div>
            <Button variant="soft" size="sm" onClick={postDue}>
              Post {dueCount === 1 ? "it" : "them"}
            </Button>
          </div>
        </Card>
      )}

      <Card className="panel">
        <div className="panel-head">
          <div>
            <h2>Cash-flow forecast</h2>
            <p>Today's balance plus every scheduled bill and income</p>
          </div>
          <span className="pill pill--soft">
            <Wallet size={13} /> 90 days
          </span>
        </div>
        <div className="forecast-grid">
          {forecast.map((horizon) => (
            <div className="forecast-col" key={horizon.days}>
              <span className="forecast-label">In {horizon.days} days</span>
              <strong className={horizon.balance < 0 ? "forecast-value is-negative" : "forecast-value"}>
                {money0(horizon.balance, currency)}
              </strong>
              <div className="forecast-flow">
                <span className="forecast-in">
                  <ArrowUpRight size={12} /> {money0(horizon.income, currency)}
                </span>
                <span className="forecast-out">
                  <ArrowDownRight size={12} /> {money0(horizon.expense, currency)}
                </span>
              </div>
              <span className="forecast-note">
                {horizon.count} scheduled · net{" "}
                {formatMoney(horizon.net, currency, { decimals: 0, signed: true })}
              </span>
            </div>
          ))}
        </div>

        <div className="forecast-list">
          <div className="forecast-list-head">
            <span>
              <CalendarDays size={14} /> Next 30 days
            </span>
            <span>{upcoming.length} entries</span>
          </div>
          {upcoming.length > 0 ? (
            upcoming.slice(0, 8).map((entry) => {
              const category = state.categories.find((item) => item.id === entry.categoryId);
              return (
                <div className="forecast-row" key={entry.id}>
                  <span
                    className="tx-icon tx-icon--sm"
                    style={{
                      background: `${category?.color ?? "#8e8e93"}1f`,
                      color: category?.color ?? "#8e8e93",
                    }}
                  >
                    <CategoryIcon name={category?.icon ?? "repeat"} size={15} />
                  </span>
                  <div className="forecast-row-main">
                    <strong>{entry.name}</strong>
                    <small>
                      {formatDayLabel(entry.date)} · {entry.frequency}
                    </small>
                  </div>
                  <span className={entry.type === "income" ? "amount-income" : "forecast-row-amount"}>
                    {entry.type === "income" ? "+" : "−"}
                    {formatMoney(entry.amount, currency)}
                  </span>
                </div>
              );
            })
          ) : (
            <p className="muted small">
              Nothing scheduled in the next 30 days. Add a recurring bill to see it here.
            </p>
          )}
        </div>

        <div className="setting-row setting-row--switch forecast-toggle">
          <div>
            <strong>Post bills automatically</strong>
            <p className="muted small">
              When a due date arrives, Ledger logs the payment, rolls the date forward and
              backfills any periods you missed while the app was closed.
            </p>
          </div>
          <Switch
            checked={state.settings.autoPostBills}
            onChange={(autoPostBills) =>
              dispatch({ type: "settings/update", patch: { autoPostBills } })
            }
            label="Post bills automatically"
          />
        </div>
      </Card>

      <Card className="panel">
        <div className="panel-head">
          <div>
            <h2>Bills & subscriptions</h2>
            <p>Mark one as paid to log it and roll the date forward</p>
          </div>
          <Button size="sm" onClick={openNew}>
            <Plus size={15} /> Add bill
          </Button>
        </div>

        {items.length > 0 ? (
          <div className="rec-list">
            {items.map((item, index) => {
              const category = state.categories.find((c) => c.id === item.categoryId);
              const account = state.accounts.find((a) => a.id === item.accountId);
              const overdue = item.active && item.nextDate <= todayISO();
              return (
                <motion.div
                  key={item.id}
                  className={`rec-row ${item.active ? "" : "is-inactive"}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: Math.min(index * 0.04, 0.3) }}
                >
                  <button className="rec-main" onClick={() => openEdit(item)}>
                    <span
                      className="tx-icon"
                      style={{
                        background: `${category?.color ?? "#8e8e93"}1f`,
                        color: category?.color ?? "#8e8e93",
                      }}
                    >
                      <CategoryIcon name={category?.icon ?? "repeat"} size={17} />
                    </span>
                    <span className="rec-info">
                      <strong>{item.name}</strong>
                      <span>
                        {category?.name ?? "Uncategorised"} · {account?.name ?? "Account"}
                        {item.active ? "" : " · paused"}
                      </span>
                    </span>
                  </button>
                  <span className={`rec-due ${overdue ? "is-due" : ""}`}>
                    {item.active ? relativeDue(item.nextDate) : "Paused"}
                  </span>
                  <span className="rec-amount">
                    {formatMoney(item.amount, currency, { decimals: 2 })}
                    <small>{suffix[item.frequency]}</small>
                  </span>
                  <div className="rec-actions">
                    {item.active && (
                      <Button variant="soft" size="sm" onClick={() => pay(item)}>
                        Pay
                      </Button>
                    )}
                    <Switch
                      checked={item.active}
                      onChange={() => dispatch({ type: "recurring/toggle", id: item.id })}
                      label={`${item.active ? "Pause" : "Resume"} ${item.name}`}
                    />
                    <button
                      className="icon-btn"
                      aria-label={`Edit ${item.name}`}
                      onClick={() => openEdit(item)}
                    >
                      <Pencil size={15} />
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={<Repeat size={28} />}
            title="No recurring payments"
            description="Add rent, subscriptions or salary so they never sneak up on you."
            action={
              <Button onClick={openNew}>
                <Plus size={16} /> Add recurring payment
              </Button>
            }
          />
        )}
      </Card>

      {detected.length > 0 && (
        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Found in your history</h2>
              <p>Repeating charges that aren't tracked yet</p>
            </div>
            <span className="pill pill--soft">
              <Sparkles size={13} /> {detected.length} found
            </span>
          </div>
          <div className="detected-list">
            {detected.map((item) => (
              <div className="detected-row" key={item.id}>
                <span className="detected-icon">
                  <Repeat size={16} />
                </span>
                <div className="detected-main">
                  <strong>{item.name}</strong>
                  <span>
                    {item.occurrences} charges · {item.frequency} · last {formatDayLabel(item.lastDate)}
                    {item.priceChange !== null && item.previousAmount !== undefined ? (
                      <em className={item.priceChange > 0 ? "detected-up" : "detected-down"}>
                        <TrendingUp size={11} />
                        {item.priceChange > 0 ? "price up " : "price down "}
                        {Math.abs(Math.round(item.priceChange * 100))}% from{" "}
                        {formatMoney(item.previousAmount, currency)}
                      </em>
                    ) : null}
                  </span>
                </div>
                <span className="detected-amount">
                  {formatMoney(item.amount, currency)}
                </span>
                <div className="detected-actions">
                  <Button size="sm" variant="soft" onClick={() => trackDetected(item)}>
                    Track
                  </Button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Dismiss ${item.name}`}
                    onClick={() =>
                      setDismissed((current) => new Set(current).add(item.id))
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <p className="muted small">
            Detected from repeated amounts and dates — nothing leaves your device. Tracking one
            adds it to your bills and next-payment reminders.
          </p>
        </Card>
      )}

      <Sheet
        open={!!draft}
        onClose={() => setDraft(null)}
        title={draft && state.recurring.some((item) => item.id === draft.id) ? "Edit recurring payment" : "New recurring payment"}
        subtitle="Bills repeat automatically and appear in your upcoming list."
        footer={
          <>
            {draft && state.recurring.some((item) => item.id === draft.id) && (
              <Button variant="danger" onClick={remove}>
                <Trash2 size={16} /> Delete
              </Button>
            )}
            <Button
              onClick={save}
              disabled={!draft?.name.trim() || !(Number(amount) > 0)}
              className="sheet-save"
            >
              Save
            </Button>
          </>
        }
      >
        {draft && (
          <div className="stack-sm">
            <Segmented
              ariaLabel="Recurring type"
              value={draft.type}
              onChange={(value: TxType) =>
                setDraft({
                  ...draft,
                  type: value,
                  categoryId: state.categories.find((c) => c.type === value)?.id ?? draft.categoryId,
                })
              }
              options={[
                { value: "expense", label: "Expense" },
                { value: "income", label: "Income" },
              ]}
            />
            <Field label="Name">
              <input
                className="input"
                placeholder="e.g. Netflix, rent, salary"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </Field>
            <div className="form-grid">
              <Field label="Amount">
                <input
                  className="input input--money"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={amount}
                  onChange={(event) => {
                    const cleaned = event.target.value.replace(/[^0-9.]/g, "");
                    if (/^\d*\.?\d{0,2}$/.test(cleaned)) setAmount(cleaned);
                  }}
                />
              </Field>
              <Field label="Frequency">
                <select
                  className="select"
                  value={draft.frequency}
                  onChange={(event) =>
                    setDraft({ ...draft, frequency: event.target.value as Frequency })
                  }
                >
                  {FREQUENCIES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="form-grid">
              <Field label="Category">
                <select
                  className="select"
                  value={draft.categoryId}
                  onChange={(event) => setDraft({ ...draft, categoryId: event.target.value })}
                >
                  {state.categories
                    .filter((category) => category.type === draft.type)
                    .map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Account">
                <select
                  className="select"
                  value={draft.accountId}
                  onChange={(event) => setDraft({ ...draft, accountId: event.target.value })}
                >
                  {state.accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Next payment">
              <input
                className="input"
                type="date"
                value={draft.nextDate}
                onChange={(event) => setDraft({ ...draft, nextDate: event.target.value })}
              />
            </Field>
            <div className="setting-row">
              <div>
                <strong>Active</strong>
                <p className="muted small">Paused bills are hidden from upcoming payments.</p>
              </div>
              <Switch
                checked={draft.active}
                onChange={(active) => setDraft({ ...draft, active })}
                label="Active recurring payment"
              />
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
