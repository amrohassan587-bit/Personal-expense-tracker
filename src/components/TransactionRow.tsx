import { motion } from "framer-motion";
import type { Transaction } from "../types";
import { useStore } from "../lib/store";
import { formatMoney } from "../lib/format";
import { CategoryIcon } from "./CategoryIcon";

export function TransactionRow({
  tx,
  onEdit,
  index = 0,
  showDate = false,
}: {
  tx: Transaction;
  onEdit: (tx: Transaction) => void;
  index?: number;
  showDate?: boolean;
}) {
  const { state } = useStore();
  const category = state.categories.find((c) => c.id === tx.categoryId);
  const account = state.accounts.find((a) => a.id === tx.accountId);
  const color = category?.color ?? "#8e8e93";
  const isIncome = tx.type === "income";

  return (
    <motion.button
      type="button"
      className="tx-row"
      onClick={() => onEdit(tx)}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(index * 0.03, 0.24) }}
    >
      <span
        className="tx-icon"
        style={{ background: `${color}1f`, color }}
        aria-hidden="true"
      >
        <CategoryIcon name={category?.icon ?? "tag"} size={17} />
      </span>
      <span className="tx-main">
        <span className="tx-title">{tx.note || category?.name || "Transaction"}</span>
        <span className="tx-sub">
          {category?.name}
          {account ? ` · ${account.name}` : ""}
          {showDate ? ` · ${tx.date}` : ""}
        </span>
      </span>
      <span className={`tx-amount ${isIncome ? "is-income" : ""}`}>
        {isIncome ? "+" : "−"}
        {formatMoney(tx.amount, state.settings.currency)}
      </span>
    </motion.button>
  );
}
