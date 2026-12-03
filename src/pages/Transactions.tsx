import { useMemo, useState } from "react";
import { Download, FileSpreadsheet, Plus, Receipt, Search } from "lucide-react";
import type { Transaction } from "../types";
import { useStore } from "../lib/store";
import { exportCSV } from "../lib/data";
import { formatDayLabel, formatMoney, monthLabel } from "../lib/format";
import { monthTransactions, netEffect, sum, totals } from "../lib/compute";
import { Button, Card, EmptyState, IconButton, Segmented, spring, useToast } from "../components/ui";
import { TransactionRow } from "../components/TransactionRow";
import { ImportSheet } from "../components/ImportSheet";
import { motion } from "framer-motion";

type TypeFilter = "all" | "expense" | "income" | "transfer";
type SortOrder = "newest" | "oldest" | "largest";

export function Transactions({
  monthKey,
  onAdd,
  onEdit,
}: {
  monthKey: string;
  onAdd: () => void;
  onEdit: (tx: Transaction) => void;
}) {
  const { state } = useStore();
  const { toast } = useToast();
  const currency = state.settings.currency;

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sort, setSort] = useState<SortOrder>("newest");
  const [importOpen, setImportOpen] = useState(false);

  const txs = useMemo(() => monthTransactions(state, monthKey), [state, monthKey]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return txs.filter((tx) => {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (accountFilter !== "all" && tx.accountId !== accountFilter) return false;
      if (categoryFilter !== "all" && tx.categoryId !== categoryFilter) return false;
      if (!needle) return true;
      const category = state.categories.find((c) => c.id === tx.categoryId)?.name ?? "";
      const account = state.accounts.find((a) => a.id === tx.accountId)?.name ?? "";
      return `${tx.note} ${category} ${account} ${tx.amount}`.toLowerCase().includes(needle);
    });
  }, [txs, query, typeFilter, accountFilter, categoryFilter, state.categories, state.accounts]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    if (sort === "largest") return list.sort((a, b) => b.amount - a.amount);
    if (sort === "oldest") return list.sort((a, b) => a.date.localeCompare(b.date));
    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [filtered, sort]);

  const groups = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const tx of sorted) {
      const bucket = map.get(tx.date) ?? [];
      bucket.push(tx);
      map.set(tx.date, bucket);
    }
    return [...map.entries()];
  }, [sorted]);

  const totalsNow = useMemo(() => totals(filtered), [filtered]);
  const isFiltered =
    query.trim() !== "" || typeFilter !== "all" || accountFilter !== "all" || categoryFilter !== "all";

  return (
    <div className="stack">
      <Card className="toolbar-card">
        <div className="toolbar">
          <div className="search">
            <Search size={16} />
            <input
              className="input"
              placeholder="Search transactions"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search transactions"
            />
          </div>
          <Segmented
            ariaLabel="Filter by type"
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { value: "all", label: "All" },
              { value: "expense", label: "Expenses" },
              { value: "income", label: "Income" },
              { value: "transfer", label: "Transfers" },
            ]}
          />
          <select
            className="select select--auto"
            value={accountFilter}
            onChange={(event) => setAccountFilter(event.target.value)}
            aria-label="Filter by account"
          >
            <option value="all">All accounts</option>
            {state.accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
          <select
            className="select select--auto"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label="Filter by category"
          >
            <option value="all">All categories</option>
            {state.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <select
            className="select select--auto"
            value={sort}
            onChange={(event) => setSort(event.target.value as SortOrder)}
            aria-label="Sort transactions"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="largest">Largest first</option>
          </select>
          <IconButton
            label="Import statement"
            onClick={() => setImportOpen(true)}
          >
            <FileSpreadsheet size={17} />
          </IconButton>
          <IconButton
            label="Export CSV"
            onClick={() => {
              exportCSV(state);
              toast("Transactions exported as CSV");
            }}
          >
            <Download size={17} />
          </IconButton>
        </div>
        <div className="toolbar-meta">
          <span>
            {filtered.length} {filtered.length === 1 ? "transaction" : "transactions"} ·{" "}
            {monthLabel(monthKey, "short")}
          </span>
          <span className="toolbar-summary">
            <span className="amount-expense">
              −{formatMoney(totalsNow.expense, currency, { decimals: 0 })}
            </span>
            <span className="dot-sep">·</span>
            <span className="amount-income">
              +{formatMoney(totalsNow.income, currency, { decimals: 0 })}
            </span>
          </span>
        </div>
      </Card>

      {groups.length > 0 ? (
        <motion.div
          className="panel panel--list"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={spring}
        >
          {groups.map(([date, items], groupIndex) => {
            const dayNet = sum(items.map(netEffect));
            return (
              <div className="day-group" key={date}>
                <div className="day-head">
                  <span>{formatDayLabel(date)}</span>
                  <span className={dayNet >= 0 ? "amount-income" : ""}>
                    {dayNet >= 0 ? "+" : "−"}
                    {formatMoney(Math.abs(dayNet), currency, { decimals: 0 })}
                  </span>
                </div>
                <div className="tx-list">
                  {items.map((tx, index) => (
                    <TransactionRow
                      key={tx.id}
                      tx={tx}
                      onEdit={onEdit}
                      index={Math.min(groupIndex * 2 + index, 12)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </motion.div>
      ) : (
        <Card>
          <EmptyState
            icon={<Receipt size={28} />}
            title={isFiltered ? "No matching transactions" : `Nothing in ${monthLabel(monthKey)}`}
            description={
              isFiltered
                ? "Try a different search or clear your filters."
                : "Log your first expense or income for this month."
            }
            action={
              isFiltered ? (
                <Button
                  variant="soft"
                  onClick={() => {
                    setQuery("");
                    setTypeFilter("all");
                    setAccountFilter("all");
                    setCategoryFilter("all");
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <Button onClick={onAdd}>
                  <Plus size={16} /> Add transaction
                </Button>
              )
            }
          />
        </Card>
      )}

      <ImportSheet open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
