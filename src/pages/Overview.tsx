import { useMemo } from "react";
import { motion } from "framer-motion";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  CreditCard,
  PiggyBank,
  Plus,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { Page, Transaction } from "../types";
import { useStore } from "../lib/store";
import {
  addMonthsToKey,
  currentMonthKey,
  formatMoney,
  money0,
  monthLabel,
  monthOf,
  relativeDue,
} from "../lib/format";
import {
  budgetRows,
  monthlySeries,
  monthTransactions,
  savingsRate,
  spendWithCategories,
  sum,
  totalBalance,
  totals,
  upcomingRecurring,
} from "../lib/compute";
import { AnimatedNumber, Button, Card, ProgressBar, ProgressRing } from "../components/ui";
import { CashflowBars, DonutChart, SparkArea } from "../components/charts";
import { TransactionRow } from "../components/TransactionRow";
import { CategoryIcon } from "../components/CategoryIcon";

export function Overview({
  monthKey,
  onAdd,
  onEdit,
  onNavigate,
}: {
  monthKey: string;
  onAdd: () => void;
  onEdit: (tx: Transaction) => void;
  onNavigate: (page: Page) => void;
}) {
  const { state } = useStore();
  const currency = state.settings.currency;

  const txs = useMemo(() => monthTransactions(state, monthKey), [state, monthKey]);
  const totalsNow = useMemo(() => totals(txs), [txs]);
  const prevTotals = useMemo(
    () => totals(monthTransactions(state, addMonthsToKey(monthKey, -1))),
    [state, monthKey],
  );
  const balance = totalBalance(state);
  const series = useMemo(() => monthlySeries(state, monthKey, 6), [state, monthKey]);

  const balanceSeries = useMemo(() => {
    const startKey = addMonthsToKey(monthKey, -5);
    const opening = sum(state.accounts.map((account) => account.openingBalance));
    const prior = sum(
      state.transactions
        .filter((tx) => monthOf(tx.date) < startKey)
        .map((tx) => (tx.type === "income" ? tx.amount : -tx.amount)),
    );
    let running = opening + prior;
    return series.map((point) => {
      running += point.net;
      return running;
    });
  }, [state.accounts, state.transactions, series, monthKey]);

  const categories = useMemo(
    () => spendWithCategories(state, txs, "expense"),
    [state, txs],
  );
  const topCategories = categories.slice(0, 4);
  const rest = categories.slice(4);
  const legend = rest.length
    ? [
        ...topCategories,
        {
          ...rest[0],
          category: { ...rest[0].category, id: "rest", name: "Everything else", color: "#8e8e93", icon: "tag" },
          amount: sum(rest.map((item) => item.amount)),
          count: sum(rest.map((item) => item.count)),
          share: sum(rest.map((item) => item.share)),
        },
      ]
    : topCategories;

  const recent = useMemo(
    () => [...txs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6),
    [txs],
  );
  const budgets = useMemo(() => budgetRows(state, monthKey), [state, monthKey]);
  const bills = useMemo(() => upcomingRecurring(state, 3), [state]);
  const rate = savingsRate(totalsNow.income, totalsNow.expense);
  const budgetLimit = sum(budgets.map((row) => row.budget.amount));
  const budgetUsage = budgetLimit > 0 ? Math.min(1, totalsNow.expense / budgetLimit) : 0;
  const spentChange =
    prevTotals.expense > 0
      ? (totalsNow.expense - prevTotals.expense) / prevTotals.expense
      : 0;
  const netChange = totalsNow.net - prevTotals.net;
  const monthNet = totalsNow.net;
  const isCurrent = monthKey === currentMonthKey();
  const greetingHeader = monthLabel(monthKey);

  return (
    <div className="stack">
      <section className="stat-grid">
        <motion.div
          className="stat stat--primary"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="stat-head">
            <span>Total balance</span>
            <span className="stat-icon">
              <Wallet size={17} />
            </span>
          </div>
          <AnimatedNumber
            className="stat-value"
            value={balance}
            format={(value) => money0(value, currency)}
          />
          <div className="stat-foot">
            <span className={`delta ${monthNet >= 0 ? "delta--light" : "delta--warn"}`}>
              {monthNet >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
              {formatMoney(monthNet, currency, { decimals: 0, signed: true })}
            </span>
            <span className="stat-note">net this month</span>
          </div>
          <div className="stat-spark">
            <SparkArea
              values={balanceSeries}
              color="rgba(255,255,255,0.95)"
              height={64}
              width={340}
            />
          </div>
        </motion.div>

        <motion.div
          className="stat"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="stat-head">
            <span>Spent this month</span>
            <span className="stat-icon stat-icon--soft">
              <CreditCard size={17} />
            </span>
          </div>
          <AnimatedNumber
            className="stat-value"
            value={totalsNow.expense}
            format={(value) => money0(value, currency)}
          />
          <div className="stat-foot">
            <span className={`delta ${spentChange > 0 ? "down" : "up"}`}>
              {spentChange > 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
              {Math.abs(spentChange * 100).toFixed(0)}%
            </span>
            <span className="stat-note">vs {monthLabel(addMonthsToKey(monthKey, -1), "short")}</span>
          </div>
          <ProgressBar
            value={budgetUsage}
            color="linear-gradient(90deg, var(--accent), var(--accent-2))"
            delay={0.2}
          />
        </motion.div>

        <motion.div
          className="stat"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="stat-head">
            <span>Income</span>
            <span className="stat-icon stat-icon--green">
              <TrendingUp size={17} />
            </span>
          </div>
          <AnimatedNumber
            className="stat-value"
            value={totalsNow.income}
            format={(value) => money0(value, currency)}
          />
          <div className="stat-foot">
            <span className={`delta ${totalsNow.income >= prevTotals.income ? "up" : "down"}`}>
              {totalsNow.income >= prevTotals.income ? (
                <ArrowUpRight size={13} />
              ) : (
                <ArrowDownRight size={13} />
              )}
              {formatMoney(Math.abs(totalsNow.income - prevTotals.income), currency, {
                decimals: 0,
              })}
            </span>
            <span className="stat-note">vs last month</span>
          </div>
        </motion.div>

        <motion.div
          className="stat"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="stat-head">
            <span>Savings rate</span>
            <span className="stat-icon stat-icon--purple">
              <PiggyBank size={17} />
            </span>
          </div>
          <AnimatedNumber
            className="stat-value"
            value={Math.max(0, rate) * 100}
            format={(value) => `${Math.round(value)}%`}
          />
          <div className="stat-foot">
            <span className="stat-note">
              {formatMoney(Math.max(0, totalsNow.net), currency, { decimals: 0 })} kept of{" "}
              {formatMoney(totalsNow.income, currency, { decimals: 0 })}
            </span>
          </div>
          <div className="mini-track">
            <motion.div
              className="mini-fill"
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, Math.max(0, rate * 100))}%` }}
              transition={{ type: "spring", stiffness: 90, damping: 20, delay: 0.25 }}
            />
          </div>
        </motion.div>
      </section>

      <div className="grid grid--main">
        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Cash flow</h2>
              <p>Income and spending over the last six months</p>
            </div>
            <div className="legend-inline">
              <span>
                <i className="dot dot--income" /> Income
              </span>
              <span>
                <i className="dot dot--expense" /> Spending
              </span>
            </div>
          </div>
          <CashflowBars points={series} currency={currency} />
          <div className="cashflow-foot">
            <span>
              Average monthly net{" "}
              <strong>
                {formatMoney(
                  sum(series.map((point) => point.net)) / Math.max(1, series.length),
                  currency,
                  { decimals: 0 },
                )}
              </strong>
            </span>
            <span className="pill">{monthLabel(monthKey, "short")}</span>
          </div>
        </Card>

        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Where it went</h2>
              <p>Spending by category</p>
            </div>
            <span className="pill">{greetingHeader}</span>
          </div>
          {categories.length > 0 ? (
            <>
              <div className="donut-row">
                <DonutChart
                  size={168}
                  data={legend.map((item) => ({
                    label: item.category.name,
                    value: item.amount,
                    color: item.category.color,
                  }))}
                >
                  <span>Spent</span>
                  <strong>{formatMoney(totalsNow.expense, currency, { decimals: 0 })}</strong>
                </DonutChart>
                <div className="legend-list">
                  {legend.map((item) => (
                    <div className="legend-row" key={item.category.id}>
                      <i className="legend-dot" style={{ background: item.category.color }} />
                      <span className="legend-name">{item.category.name}</span>
                      <span className="legend-value">
                        {formatMoney(item.amount, currency, { decimals: 0 })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <button className="text-link" onClick={() => onNavigate("budgets")}>
                Review budgets <ChevronRight size={15} />
              </button>
            </>
          ) : (
            <div className="panel-empty">
              <Sparkles size={22} />
              <p>No spending logged for {monthLabel(monthKey)}.</p>
              <Button variant="soft" size="sm" onClick={onAdd}>
                <Plus size={15} /> Add an expense
              </Button>
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid--main">
        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Recent activity</h2>
              <p>Tap an entry to edit it</p>
            </div>
            <button className="text-link" onClick={() => onNavigate("transactions")}>
              See all <ArrowRight size={14} />
            </button>
          </div>
          {recent.length > 0 ? (
            <div className="tx-list">
              {recent.map((tx, index) => (
                <TransactionRow key={tx.id} tx={tx} onEdit={onEdit} index={index} />
              ))}
            </div>
          ) : (
            <div className="panel-empty">
              <p>Nothing here yet for this month.</p>
              <Button variant="soft" size="sm" onClick={onAdd}>
                <Plus size={15} /> Add your first entry
              </Button>
            </div>
          )}
        </Card>

        <div className="stack">
          <Card className="panel panel--tight">
            <div className="panel-head">
              <div>
                <h2>Budgets</h2>
                <p>{budgets.filter((row) => row.pct <= 1).length} of {budgets.length} on track</p>
              </div>
              <button className="text-link" onClick={() => onNavigate("budgets")}>
                Manage
              </button>
            </div>
            {budgets.length > 0 ? (
              <div className="budget-mini">
                {budgets.slice(0, 3).map((row) => (
                  <div className="budget-mini-row" key={row.category.id}>
                    <div className="budget-mini-head">
                      <span className="budget-mini-name">
                        <i
                          className="legend-dot"
                          style={{ background: row.category.color }}
                        />
                        {row.category.name}
                      </span>
                      <span className={row.pct > 1 ? "budget-over" : ""}>
                        {Math.round(row.pct * 100)}%
                      </span>
                    </div>
                    <ProgressBar
                      value={row.pct}
                      color={row.pct > 1 ? "var(--negative)" : row.category.color}
                      height={6}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted small">No budgets yet — set one to start tracking limits.</p>
            )}
          </Card>

          <Card className="panel panel--tight">
            <div className="panel-head">
              <div>
                <h2>Next bills</h2>
                <p>Recurring payments</p>
              </div>
              <button className="text-link" onClick={() => onNavigate("recurring")}>
                All
              </button>
            </div>
            {bills.length > 0 ? (
              <div className="bill-mini">
                {bills.map((bill) => {
                  const category = state.categories.find((c) => c.id === bill.categoryId);
                  return (
                    <div className="bill-mini-row" key={bill.id}>
                      <span
                        className="tx-icon tx-icon--sm"
                        style={{
                          background: `${category?.color ?? "#8e8e93"}1f`,
                          color: category?.color ?? "#8e8e93",
                        }}
                      >
                        <CategoryIcon name={category?.icon ?? "tag"} size={15} />
                      </span>
                      <div className="bill-mini-main">
                        <span>{bill.name}</span>
                        <small>{relativeDue(bill.nextDate)}</small>
                      </div>
                      <span className="bill-mini-amount">
                        {formatMoney(bill.amount, currency, { decimals: 0 })}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="muted small">No recurring payments set up.</p>
            )}
          </Card>

          {state.goals[0] && (
            <Card className="panel panel--tight">
              <div className="panel-head">
                <div>
                  <h2>Goals</h2>
                  <p>Money set aside</p>
                </div>
                <button className="text-link" onClick={() => onNavigate("goals")}>
                  All
                </button>
              </div>
              <div className="goal-mini">
                <ProgressRing
                  value={state.goals[0].saved / Math.max(1, state.goals[0].target)}
                  size={58}
                  thickness={6}
                  color={state.goals[0].color}
                >
                  <span className="ring-percent">
                    {Math.round(
                      (state.goals[0].saved / Math.max(1, state.goals[0].target)) * 100,
                    )}
                    %
                  </span>
                </ProgressRing>
                <div className="goal-mini-main">
                  <strong>{state.goals[0].name}</strong>
                  <span>
                    {formatMoney(state.goals[0].saved, currency, { decimals: 0 })} of{" "}
                    {formatMoney(state.goals[0].target, currency, { decimals: 0 })}
                  </span>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>

      {isCurrent && (
        <div className="hint-row">
          <span className="pill pill--soft">
            <Sparkles size={13} /> Tip
          </span>
          <p>
            Everything saves instantly to this device. Press <kbd>N</kbd> to log a
            transaction from anywhere.
          </p>
        </div>
      )}
    </div>
  );
}
