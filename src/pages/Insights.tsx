import { useMemo } from "react";
import { ArrowDownRight, ArrowUpRight, BarChart3, CalendarDays, Receipt, Wallet } from "lucide-react";
import type { Transaction } from "../types";
import { useStore } from "../lib/store";
import { addMonthsToKey, formatDayLabel, formatMoney, monthLabel } from "../lib/format";
import {
  averageDailySpend,
  biggestExpenses,
  changePct,
  monthTransactions,
  monthlySeries,
  savingsRate,
  spendWithCategories,
  sum,
  totals,
  weekdayTotals,
} from "../lib/compute";
import { Card } from "../components/ui";
import { CashflowBars, RankBar, WeekdayBars } from "../components/charts";
import { CategoryIcon } from "../components/CategoryIcon";
import { TransactionRow } from "../components/TransactionRow";

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function Insights({
  monthKey,
  onEdit,
}: {
  monthKey: string;
  onEdit: (tx: Transaction) => void;
}) {
  const { state } = useStore();
  const currency = state.settings.currency;

  const txs = useMemo(() => monthTransactions(state, monthKey), [state, monthKey]);
  const totalsNow = useMemo(() => totals(txs), [txs]);
  const prev = useMemo(
    () => totals(monthTransactions(state, addMonthsToKey(monthKey, -1))),
    [state, monthKey],
  );
  const prevCount = useMemo(
    () => monthTransactions(state, addMonthsToKey(monthKey, -1)).filter((t) => t.type !== "transfer").length,
    [state, monthKey],
  );
  const countChange = prevCount > 0 ? (txs.length - prevCount) / prevCount : null;
  const series = useMemo(() => monthlySeries(state, monthKey, 6), [state, monthKey]);
  const categories = useMemo(() => spendWithCategories(state, txs, "expense"), [state, txs]);
  const average = averageDailySpend(state, monthKey);
  const biggest = biggestExpenses(txs, 1)[0];
  const rate = savingsRate(totalsNow.income, totalsNow.expense);

  const recentKeys = useMemo(
    () => [monthKey, addMonthsToKey(monthKey, -1), addMonthsToKey(monthKey, -2)],
    [monthKey],
  );
  const weekdays = useMemo(() => weekdayTotals(state, recentKeys), [state, recentKeys]);
  const bestDayIndex = weekdays.indexOf(Math.max(...weekdays));
  const topCategory = categories[0];
  const dining = categories.find((item) => item.category.id === "food");
  const diningPrev = spendWithCategories(
    state,
    monthTransactions(state, addMonthsToKey(monthKey, -1)),
    "expense",
  ).find((item) => item.category.id === "food");
  const diningChange =
    dining && diningPrev ? changePct(dining.amount, diningPrev.amount) : null;

  const months = useMemo(
    () => [addMonthsToKey(monthKey, -2), addMonthsToKey(monthKey, -1), monthKey],
    [monthKey],
  );

  const topExpenses = biggestExpenses(txs, 5);
  const spendChange = changePct(totalsNow.expense, prev.expense);

  return (
    <div className="stack">
      <section className="insight-grid">
        <Card className="stat stat--slim">
          <div className="stat-head">
            <span>Average per day</span>
            <span className="stat-icon stat-icon--soft">
              <CalendarDays size={17} />
            </span>
          </div>
          <div className="stat-value">{formatMoney(average, currency, { decimals: 0 })}</div>
          <div className="stat-foot">
            <span className="stat-note">so far in {monthLabel(monthKey, "short")}</span>
          </div>
        </Card>
        <Card className="stat stat--slim">
          <div className="stat-head">
            <span>Biggest expense</span>
            <span className="stat-icon stat-icon--red">
              <Receipt size={17} />
            </span>
          </div>
          <div className="stat-value">
            {biggest ? formatMoney(biggest.amount, currency, { decimals: 0 }) : "—"}
          </div>
          <div className="stat-foot">
            <span className="stat-note">
              {biggest ? `${biggest.note || "Unnamed"} · ${formatDayLabel(biggest.date)}` : "No expenses yet"}
            </span>
          </div>
        </Card>
        <Card className="stat stat--slim">
          <div className="stat-head">
            <span>Savings rate</span>
            <span className="stat-icon stat-icon--green">
              <Wallet size={17} />
            </span>
          </div>
          <div className="stat-value">{Math.round(Math.max(0, rate) * 100)}%</div>
          <div className="stat-foot">
            <span className={`delta ${rate >= 0.2 ? "up" : "down"}`}>
              {rate >= 0.2 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
              {rate >= 0.2 ? "Healthy" : "Below target"}
            </span>
            <span className="stat-note">20% target</span>
          </div>
        </Card>
        <Card className="stat stat--slim">
          <div className="stat-head">
            <span>Transactions</span>
            <span className="stat-icon stat-icon--purple">
              <BarChart3 size={17} />
            </span>
          </div>
          <div className="stat-value">{txs.filter((t) => t.type !== "transfer").length}</div>
          <div className="stat-foot">
            <span className={`delta ${countChange !== null && countChange < 0 ? "down" : "up"}`}>
              {countChange !== null
                ? `${countChange >= 0 ? "+" : "−"}${Math.abs(countChange * 100).toFixed(0)}%`
                : "—"}
            </span>
            <span className="stat-note">vs last month</span>
          </div>
        </Card>
      </section>

      <div className="grid grid--main">
        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Income vs spending</h2>
              <p>Six-month comparison</p>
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
          <CashflowBars points={series} currency={currency} height={210} />
          <div className="cashflow-foot">
            <span>
              {spendChange === null ? (
                <>No spending recorded in {monthLabel(addMonthsToKey(monthKey, -1), "short")} to compare.</>
              ) : spendChange > 0 ? (
                <>
                  Spending is up{" "}
                  <strong className="amount-expense">{Math.round(spendChange * 100)}%</strong> vs{" "}
                  {monthLabel(addMonthsToKey(monthKey, -1), "short")}
                </>
              ) : (
                <>
                  Spending is down{" "}
                  <strong className="amount-income">
                    {Math.round(Math.abs(spendChange) * 100)}%
                  </strong>{" "}
                  vs {monthLabel(addMonthsToKey(monthKey, -1), "short")}
                </>
              )}
            </span>
          </div>
        </Card>

        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Category ranking</h2>
              <p>Where the money goes</p>
            </div>
            {topCategory && (
              <span className="pill">
                Top: {topCategory.category.name}
              </span>
            )}
          </div>
          {categories.length > 0 ? (
            <div className="rank-list">
              {categories.slice(0, 7).map((item, index) => (
                <div className="rank-row" key={item.category.id}>
                  <span
                    className="tx-icon tx-icon--sm"
                    style={{
                      background: `${item.category.color}1f`,
                      color: item.category.color,
                    }}
                  >
                    <CategoryIcon name={item.category.icon} size={15} />
                  </span>
                  <div className="rank-main">
                    <div className="rank-head">
                      <span>{item.category.name}</span>
                      <span>{formatMoney(item.amount, currency, { decimals: 0 })}</span>
                    </div>
                    <RankBar share={item.share} color={item.category.color} delay={index * 0.05} />
                  </div>
                  <span className="rank-share">{Math.round(item.share * 100)}%</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">No spending recorded this month.</p>
          )}
        </Card>
      </div>

      <div className="grid grid--main">
        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Spending rhythm</h2>
              <p>Average by weekday over 3 months</p>
            </div>
          </div>
          <WeekdayBars values={weekdays} />
          <div className="weekday-caption">
            <span>
              <strong>{WEEKDAYS[bestDayIndex]}</strong> is your heaviest day at{" "}
              {formatMoney(weekdays[bestDayIndex], currency, { decimals: 0 })} on average.
            </span>
          </div>
        </Card>

        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Highlights</h2>
              <p>What stands out this month</p>
            </div>
          </div>
          <ul className="insight-list">
            {topCategory && (
              <li>
                <span className="legend-dot" style={{ background: topCategory.category.color }} />
                <p>
                  <strong>{topCategory.category.name}</strong> makes up{" "}
                  {Math.round(topCategory.share * 100)}% of your spending (
                  {formatMoney(topCategory.amount, currency, { decimals: 0 })}).
                </p>
              </li>
            )}
            {diningChange !== null && (
              <li>
                <span className="legend-dot" style={{ background: "#ff9f0a" }} />
                <p>
                  Dining is{" "}
                  <strong>
                    {diningChange >= 0 ? "up" : "down"} {Math.round(Math.abs(diningChange) * 100)}%
                  </strong>{" "}
                  compared with last month.
                </p>
              </li>
            )}
            <li>
              <span className="legend-dot" style={{ background: "var(--accent)" }} />
              <p>
                You've kept <strong>{Math.round(Math.max(0, rate) * 100)}%</strong> of every dollar
                earned this month.
              </p>
            </li>
            <li>
              <span className="legend-dot" style={{ background: "var(--positive)" }} />
              <p>
                {series.filter((point) => point.net > 0).length} of the last 6 months ended with a
                positive balance.
              </p>
            </li>
          </ul>
        </Card>
      </div>

      <div className="grid grid--main">
        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Largest expenses</h2>
              <p>Tap to edit an entry</p>
            </div>
          </div>
          {topExpenses.length > 0 ? (
            <div className="tx-list">
              {topExpenses.map((tx, index) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  onEdit={onEdit}
                  index={index}
                  showDate
                />
              ))}
            </div>
          ) : (
            <p className="muted">No expenses this month.</p>
          )}
        </Card>

        <Card className="panel">
          <div className="panel-head">
            <div>
              <h2>Month over month</h2>
              <p>Income, spending and net</p>
            </div>
          </div>
          <div className="mom">
            <div className="mom-row mom-row--head">
              <span>Month</span>
              <span>Income</span>
              <span>Spent</span>
              <span>Net</span>
            </div>
            {months.map((key) => {
              const monthTotals = totals(monthTransactions(state, key));
              return (
                <div className="mom-row" key={key}>
                  <span className="mom-month">{monthLabel(key, "short").split(" ")[0]}</span>
                  <span className="amount-income">
                    {formatMoney(monthTotals.income, currency, { decimals: 0 })}
                  </span>
                  <span>{formatMoney(monthTotals.expense, currency, { decimals: 0 })}</span>
                  <span className={monthTotals.net >= 0 ? "amount-income" : "amount-expense"}>
                    {formatMoney(monthTotals.net, currency, { decimals: 0 })}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="muted small mom-note">
            Average spending across these months:{" "}
            {formatMoney(
              sum(
                months.map(
                  (key) => totals(monthTransactions(state, key)).expense,
                ),
              ) / months.length,
              currency,
              { decimals: 0 },
            )}
            .
          </p>
        </Card>
      </div>
    </div>
  );
}
