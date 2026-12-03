import { motion } from "framer-motion";
import { ArrowLeftRight, SplitSquareHorizontal } from "lucide-react";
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
  const destination = state.accounts.find((a) => a.id === tx.toAccountId);
  const transfer = tx.type === "transfer";
  const color = transfer ? "#8e8e93" : category?.color ?? "#8e8e93";
  const isIncome = tx.type === "income";
  const splitCount = tx.splits?.length ?? 0;

  const subtitle = transfer
    ? `${account?.name ?? "Account"} → ${destination?.name ?? "Account"}`
    : `${category?.name ?? "Uncategorised"}${account ? ` · ${account.name}` : ""}${
        splitCount > 1 ? ` · split ${splitCount} ways` : ""
      }`;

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
        {transfer ? (
          <ArrowLeftRight size={17} />
        ) : (
          <CategoryIcon name={category?.icon ?? "tag"} size={17} />
        )}
      </span>
      <span className="tx-main">
        <span className="tx-title">
          {tx.note || (transfer ? "Transfer" : category?.name) || "Transaction"}
          {splitCount > 1 && (
            <span className="tx-badge" title="Split transaction">
              <SplitSquareHorizontal size={11} /> {splitCount}
            </span>
          )}
        </span>
        <span className="tx-sub">
          {subtitle}
          {showDate ? ` · ${tx.date}` : ""}
          {transfer ? " · transfer" : ""}
        </span>
      </span>
      <span className={`tx-amount ${isIncome ? "is-income" : ""} ${transfer ? "is-transfer" : ""}`}>
        {isIncome ? "+" : transfer ? "" : "−"}
        {formatMoney(tx.amount, state.settings.currency)}
      </span>
    </motion.button>
  );
}
