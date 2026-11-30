import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Pencil, Plus, Target, Trash2 } from "lucide-react";
import { useStore } from "../lib/store";
import { formatMoney, money0, monthLabel } from "../lib/format";
import { budgetRows, sum } from "../lib/compute";
import {
  Button,
  Card,
  EmptyState,
  Field,
  ProgressBar,
  ProgressRing,
  Sheet,
  spring,
  useToast,
} from "../components/ui";
import { CategoryIcon } from "../components/CategoryIcon";

interface EditorState {
  categoryId: string;
  amount: string;
  isNew: boolean;
}

export function Budgets({ monthKey }: { monthKey: string }) {
  const { state, dispatch } = useStore();
  const { toast } = useToast();
  const currency = state.settings.currency;
  const [editor, setEditor] = useState<EditorState | null>(null);

  const rows = useMemo(() => budgetRows(state, monthKey), [state, monthKey]);
  const totalLimit = sum(rows.map((row) => row.budget.amount));
  const totalSpent = sum(rows.map((row) => row.spent));
  const within = rows.filter((row) => row.pct <= 1).length;
  const unused = state.categories.filter(
    (category) =>
      category.type === "expense" && !state.budgets.some((b) => b.categoryId === category.id),
  );

  const openNew = () =>
    setEditor({
      categoryId: unused[0]?.id ?? "",
      amount: "",
      isNew: true,
    });

  const openEdit = (categoryId: string, amount: number) =>
    setEditor({ categoryId, amount: String(amount), isNew: false });

  const save = () => {
    if (!editor) return;
    const value = Number(editor.amount);
    if (!editor.categoryId || !Number.isFinite(value) || value <= 0) return;
    dispatch({ type: "budget/set", categoryId: editor.categoryId, amount: Math.round(value * 100) / 100 });
    toast(editor.isNew ? "Budget created" : "Budget updated");
    setEditor(null);
  };

  const remove = () => {
    if (!editor) return;
    const previous = state.budgets.find((b) => b.categoryId === editor.categoryId);
    dispatch({ type: "budget/remove", categoryId: editor.categoryId });
    toast("Budget removed", {
      label: "Undo",
      onClick: () =>
        previous &&
        dispatch({ type: "budget/set", categoryId: previous.categoryId, amount: previous.amount }),
    });
    setEditor(null);
  };

  const editorCategory = state.categories.find((c) => c.id === editor?.categoryId);

  return (
    <div className="stack">
      <Card className="budget-summary">
        <div className="budget-summary-main">
          <span className="eyebrow">Monthly budget</span>
          <div className="budget-summary-value">
            {formatMoney(totalSpent, currency, { decimals: 0 })}
            <span> of {formatMoney(totalLimit, currency, { decimals: 0 })}</span>
          </div>
          <ProgressBar
            value={totalLimit ? totalSpent / totalLimit : 0}
            height={10}
            color={
              totalSpent > totalLimit
                ? "var(--negative)"
                : "linear-gradient(90deg, var(--accent), var(--accent-2))"
            }
          />
          <div className="budget-summary-meta">
            <span>
              {totalLimit - totalSpent >= 0 ? (
                <>
                  <strong>{formatMoney(totalLimit - totalSpent, currency, { decimals: 0 })}</strong>{" "}
                  left to spend
                </>
              ) : (
                <span className="budget-over">
                  {formatMoney(totalSpent - totalLimit, currency, { decimals: 0 })} over budget
                </span>
              )}
            </span>
            <span>
              {within}/{rows.length} categories on track · {monthLabel(monthKey, "short")}
            </span>
          </div>
        </div>
        <div className="budget-summary-side">
          <ProgressRing
            value={totalLimit ? Math.min(1, totalSpent / totalLimit) : 0}
            size={108}
            thickness={10}
            color={totalSpent > totalLimit ? "var(--negative)" : undefined}
          >
            <div className="ring-stack">
              <strong>{totalLimit ? Math.round((totalSpent / totalLimit) * 100) : 0}%</strong>
              <span>used</span>
            </div>
          </ProgressRing>
          <Button variant="secondary" onClick={openNew} disabled={unused.length === 0}>
            <Plus size={16} /> New budget
          </Button>
        </div>
      </Card>

      {rows.length > 0 ? (
        <div className="budget-grid">
          {rows.map((row, index) => {
            const over = row.pct > 1;
            return (
              <motion.div
                key={row.category.id}
                className={`card budget-card ${over ? "is-over" : ""}`}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...spring, delay: Math.min(index * 0.04, 0.3) }}
              >
                <div className="budget-top">
                  <span
                    className="tx-icon"
                    style={{ background: `${row.category.color}1f`, color: row.category.color }}
                  >
                    <CategoryIcon name={row.category.icon} size={17} />
                  </span>
                  <div className="budget-title">
                    <strong>{row.category.name}</strong>
                    <span>{formatMoney(row.spent, currency, { decimals: 0 })} spent</span>
                  </div>
                  <button
                    className="icon-btn"
                    aria-label={`Edit ${row.category.name} budget`}
                    onClick={() => openEdit(row.category.id, row.budget.amount)}
                  >
                    <Pencil size={15} />
                  </button>
                </div>

                <div className="budget-mid">
                  <div>
                    <div className="budget-limit">{money0(row.budget.amount, currency)}</div>
                    <div className="budget-remaining">
                      {over ? (
                        <span className="budget-over">
                          {formatMoney(-row.remaining, currency, { decimals: 0 })} over
                        </span>
                      ) : (
                        <span>{formatMoney(row.remaining, currency, { decimals: 0 })} left</span>
                      )}
                    </div>
                  </div>
                  <ProgressRing
                    value={row.pct}
                    size={72}
                    thickness={7}
                    color={over ? "var(--negative)" : row.category.color}
                  >
                    <span className="ring-percent ring-percent--sm">
                      {Math.round(row.pct * 100)}%
                    </span>
                  </ProgressRing>
                </div>

                <ProgressBar
                  value={row.pct}
                  height={6}
                  color={over ? "var(--negative)" : row.category.color}
                  delay={0.1}
                />
              </motion.div>
            );
          })}

          {unused.length > 0 && (
            <motion.button
              className="card budget-card budget-add"
              onClick={openNew}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...spring, delay: Math.min(rows.length * 0.04, 0.3) }}
            >
              <span className="budget-add-icon">
                <Plus size={20} />
              </span>
              <strong>Add a budget</strong>
              <span>{unused.length} categories without a limit</span>
            </motion.button>
          )}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<Target size={28} />}
            title="No budgets yet"
            description="Give each category a monthly limit and watch your progress fill in."
            action={
              <Button onClick={openNew} disabled={unused.length === 0}>
                <Plus size={16} /> Create your first budget
              </Button>
            }
          />
        </Card>
      )}

      <Sheet
        open={!!editor}
        onClose={() => setEditor(null)}
        title={editor?.isNew ? "New budget" : `${editorCategory?.name ?? "Category"} budget`}
        subtitle="Set a monthly spending limit for this category."
        size="sm"
        footer={
          <>
            {!editor?.isNew && editor && (
              <Button variant="danger" onClick={remove} aria-label="Remove budget">
                <Trash2 size={16} /> Remove
              </Button>
            )}
            <Button
              onClick={save}
              disabled={!editor || !editor.categoryId || !(Number(editor.amount) > 0)}
              className="sheet-save"
            >
              Save budget
            </Button>
          </>
        }
      >
        {editor && (
          <div className="stack-sm">
            {editor.isNew && (
              <Field label="Category">
                <select
                  className="select"
                  value={editor.categoryId}
                  onChange={(event) =>
                    setEditor({ ...editor, categoryId: event.target.value })
                  }
                >
                  {unused.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Monthly limit" hint={`You currently have ${state.budgets.length} budgets set.`}>
              <input
                className="input input--money"
                inputMode="decimal"
                placeholder="0.00"
                value={editor.amount}
                onChange={(event) => {
                  const cleaned = event.target.value.replace(/[^0-9.]/g, "");
                  if (/^\d*\.?\d{0,2}$/.test(cleaned)) setEditor({ ...editor, amount: cleaned });
                }}
              />
            </Field>
            {editorCategory && (
              <div className="budget-preview">
                <span
                  className="tx-icon"
                  style={{ background: `${editorCategory.color}1f`, color: editorCategory.color }}
                >
                  <CategoryIcon name={editorCategory.icon} size={17} />
                </span>
                <div>
                  <strong>{editorCategory.name}</strong>
                  <span>
                    Spent so far this month:{" "}
                    {formatMoney(
                      rows.find((row) => row.category.id === editorCategory.id)?.spent ?? 0,
                      currency,
                      { decimals: 0 },
                    )}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
