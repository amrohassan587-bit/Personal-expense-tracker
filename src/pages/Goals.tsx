import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Pencil, Plus, Sparkles, Target, Trash2, Trophy } from "lucide-react";
import type { Goal } from "../types";
import { useStore, uid } from "../lib/store";
import { addMonths, daysUntil, formatFullDate, formatMoney, money0, todayISO } from "../lib/format";
import { sum } from "../lib/compute";
import {
  Button,
  Card,
  EmptyState,
  Field,
  ProgressBar,
  ProgressRing,
  Segmented,
  Sheet,
  spring,
  useToast,
} from "../components/ui";
import { COLORS } from "../lib/colors";

type ContributeMode = "add" | "withdraw";

export function Goals() {
  const { state, dispatch } = useStore();
  const { toast } = useToast();
  const currency = state.settings.currency;
  const [draft, setDraft] = useState<Goal | null>(null);
  const [contribution, setContribution] = useState<{ goal: Goal; mode: ContributeMode } | null>(null);
  const [amount, setAmount] = useState("");

  const totalSaved = useMemo(() => sum(state.goals.map((goal) => goal.saved)), [state.goals]);
  const totalTarget = useMemo(() => sum(state.goals.map((goal) => goal.target)), [state.goals]);
  const completed = state.goals.filter((goal) => goal.saved >= goal.target).length;

  const openNew = () => {
    setDraft({
      id: uid("goal"),
      name: "",
      target: 0,
      saved: 0,
      color: COLORS[0],
      deadline: addMonths(todayISO(), 6),
    });
  };

  const saveGoal = () => {
    if (!draft || !draft.name.trim() || !(draft.target > 0)) return;
    dispatch({ type: "goal/save", goal: { ...draft, name: draft.name.trim() } });
    toast(state.goals.some((goal) => goal.id === draft.id) ? "Goal updated" : "Goal created");
    setDraft(null);
  };

  const deleteGoal = () => {
    if (!draft) return;
    dispatch({ type: "goal/remove", id: draft.id });
    toast("Goal deleted");
    setDraft(null);
  };

  const openContribution = (goal: Goal, mode: ContributeMode) => {
    setContribution({ goal, mode });
    setAmount("");
  };

  const contribute = () => {
    if (!contribution) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return;
    const signed = contribution.mode === "add" ? value : -value;
    dispatch({ type: "goal/contribute", id: contribution.goal.id, amount: signed });
    toast(
      contribution.mode === "add"
        ? `${formatMoney(value, currency, { decimals: 0 })} added to ${contribution.goal.name}`
        : `${formatMoney(value, currency, { decimals: 0 })} withdrawn`,
      {
        label: "Undo",
        onClick: () =>
          dispatch({ type: "goal/contribute", id: contribution.goal.id, amount: -signed }),
      },
    );
    setContribution(null);
    setAmount("");
  };

  return (
    <div className="stack">
      <section className="insight-grid insight-grid--three">
        <Card className="stat stat--slim">
          <div className="stat-head">
            <span>Total saved</span>
            <span className="stat-icon stat-icon--green">
              <Trophy size={17} />
            </span>
          </div>
          <div className="stat-value">{money0(totalSaved, currency)}</div>
          <div className="stat-foot">
            <span className="stat-note">
              of {money0(totalTarget, currency)} across {state.goals.length} goals
            </span>
          </div>
        </Card>
        <Card className="stat stat--slim">
          <div className="stat-head">
            <span>Overall progress</span>
            <span className="stat-icon stat-icon--soft">
              <Target size={17} />
            </span>
          </div>
          <div className="stat-value">
            {totalTarget ? Math.round((totalSaved / totalTarget) * 100) : 0}%
          </div>
          <ProgressBar
            value={totalTarget ? totalSaved / totalTarget : 0}
            color="linear-gradient(90deg, var(--accent), var(--accent-2))"
            height={6}
          />
        </Card>
        <Card className="stat stat--slim">
          <div className="stat-head">
            <span>Goals reached</span>
            <span className="stat-icon stat-icon--purple">
              <Sparkles size={17} />
            </span>
          </div>
          <div className="stat-value">
            {completed}
            <span className="stat-value-sub"> of {state.goals.length}</span>
          </div>
          <div className="stat-foot">
            <span className="stat-note">Keep the momentum going</span>
          </div>
        </Card>
      </section>

      {state.goals.length > 0 ? (
        <div className="goal-grid">
          {state.goals.map((goal, index) => {
            const pct = Math.min(1, goal.saved / Math.max(1, goal.target));
            const remaining = Math.max(0, goal.target - goal.saved);
            const monthsLeft = goal.deadline
              ? Math.max(1, Math.ceil(daysUntil(goal.deadline) / 30))
              : null;
            const perMonth = monthsLeft ? remaining / monthsLeft : null;
            return (
              <motion.div
                key={goal.id}
                className="card goal-card"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...spring, delay: Math.min(index * 0.05, 0.3) }}
              >
                <div className="goal-glow" style={{ background: goal.color }} aria-hidden="true" />
                <div className="goal-top">
                  <ProgressRing value={pct} size={80} thickness={8} color={goal.color}>
                    <span className="ring-percent">{Math.round(pct * 100)}%</span>
                  </ProgressRing>
                  <div className="goal-info">
                    <div className="goal-name-row">
                      <strong>{goal.name}</strong>
                      <button
                        className="icon-btn"
                        aria-label={`Edit ${goal.name}`}
                        onClick={() => setDraft(goal)}
                      >
                        <Pencil size={15} />
                      </button>
                    </div>
                    <span className="goal-amount">
                      {formatMoney(goal.saved, currency, { decimals: 0 })}
                      <span> of {formatMoney(goal.target, currency, { decimals: 0 })}</span>
                    </span>
                    {goal.deadline && (
                      <span className="goal-deadline">
                        {remaining > 0 ? `${money0(perMonth ?? 0, currency)}/mo to hit ` : ""}
                        {formatFullDate(goal.deadline)}
                      </span>
                    )}
                  </div>
                </div>
                <ProgressBar value={pct} color={goal.color} height={7} delay={0.15} />
                <div className="goal-foot">
                  <span>
                    {remaining > 0
                      ? `${formatMoney(remaining, currency, { decimals: 0 })} to go`
                      : "Goal reached 🎉"}
                  </span>
                  <div className="goal-actions">
                    <Button
                      variant="soft"
                      size="sm"
                      onClick={() => openContribution(goal, "withdraw")}
                      disabled={goal.saved <= 0}
                    >
                      Withdraw
                    </Button>
                    <Button size="sm" onClick={() => openContribution(goal, "add")}>
                      <Plus size={14} /> Add money
                    </Button>
                  </div>
                </div>
              </motion.div>
            );
          })}

          <motion.button
            className="card goal-card goal-add"
            onClick={openNew}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring, delay: Math.min(state.goals.length * 0.05, 0.3) }}
          >
            <span className="budget-add-icon">
              <Plus size={22} />
            </span>
            <strong>Create a goal</strong>
            <span>Dream it, name it, fund it.</span>
          </motion.button>
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<Target size={28} />}
            title="No savings goals yet"
            description="Name what you're saving for and watch the ring fill up."
            action={
              <Button onClick={openNew}>
                <Plus size={16} /> Create a goal
              </Button>
            }
          />
        </Card>
      )}

      <Sheet
        open={!!draft}
        onClose={() => setDraft(null)}
        title={draft && state.goals.some((goal) => goal.id === draft.id) ? "Edit goal" : "New savings goal"}
        subtitle="Set a target and a date — we'll do the maths."
        footer={
          <>
            {draft && state.goals.some((goal) => goal.id === draft.id) && (
              <Button variant="danger" onClick={deleteGoal}>
                <Trash2 size={16} /> Delete
              </Button>
            )}
            <Button
              onClick={saveGoal}
              disabled={!draft?.name.trim() || !(draft && draft.target > 0)}
              className="sheet-save"
            >
              Save goal
            </Button>
          </>
        }
      >
        {draft && (
          <div className="stack-sm">
            <Field label="Goal name">
              <input
                className="input"
                placeholder="e.g. Japan trip"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </Field>
            <div className="form-grid">
              <Field label="Target amount">
                <input
                  className="input input--money"
                  inputMode="decimal"
                  placeholder="0"
                  value={draft.target === 0 ? "" : String(draft.target)}
                  onChange={(event) =>
                    setDraft({ ...draft, target: Number(event.target.value.replace(/[^0-9.]/g, "")) || 0 })
                  }
                />
              </Field>
              <Field label="Saved so far">
                <input
                  className="input input--money"
                  inputMode="decimal"
                  placeholder="0"
                  value={draft.saved === 0 ? "" : String(draft.saved)}
                  onChange={(event) =>
                    setDraft({ ...draft, saved: Number(event.target.value.replace(/[^0-9.]/g, "")) || 0 })
                  }
                />
              </Field>
            </div>
            <Field label="Target date">
              <input
                className="input"
                type="date"
                value={draft.deadline ?? ""}
                onChange={(event) => setDraft({ ...draft, deadline: event.target.value })}
              />
            </Field>
            <Field label="Colour">
              <div className="swatches">
                {COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`swatch ${draft.color === color ? "is-selected" : ""}`}
                    style={{ background: color }}
                    aria-label={`Use colour ${color}`}
                    onClick={() => setDraft({ ...draft, color })}
                  />
                ))}
              </div>
            </Field>
          </div>
        )}
      </Sheet>

      <Sheet
        open={!!contribution}
        onClose={() => setContribution(null)}
        title={contribution?.mode === "withdraw" ? "Withdraw from goal" : "Add to goal"}
        subtitle={contribution?.goal.name}
        size="sm"
        footer={
          <Button
            onClick={contribute}
            disabled={!(Number(amount) > 0)}
            className="sheet-save"
            variant={contribution?.mode === "withdraw" ? "secondary" : "primary"}
          >
            {contribution?.mode === "withdraw" ? "Withdraw" : "Add money"}
          </Button>
        }
      >
        {contribution && (
          <div className="stack-sm">
            <Segmented
              ariaLabel="Contribution type"
              value={contribution.mode}
              onChange={(mode) => setContribution({ ...contribution, mode })}
              options={[
                { value: "add", label: "Add" },
                { value: "withdraw", label: "Withdraw" },
              ]}
            />
            <Field label="Amount">
              <input
                className="input input--money"
                inputMode="decimal"
                placeholder="0.00"
                autoFocus
                value={amount}
                onChange={(event) => {
                  const cleaned = event.target.value.replace(/[^0-9.]/g, "");
                  if (/^\d*\.?\d{0,2}$/.test(cleaned)) setAmount(cleaned);
                }}
              />
            </Field>
            <div className="preset-row">
              {[25, 50, 100, 250].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="preset"
                  onClick={() => setAmount(String(preset))}
                >
                  +${preset}
                </button>
              ))}
            </div>
            <div className="contribution-preview">
              <span>
                {formatMoney(contribution.goal.saved, currency, { decimals: 0 })} saved
              </span>
              <strong>
                {formatMoney(
                  Math.max(
                    0,
                    contribution.goal.saved +
                      (contribution.mode === "add" ? 1 : -1) * (Number(amount) || 0),
                  ),
                  currency,
                  { decimals: 0 },
                )}{" "}
                after
              </strong>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
