import { motion } from "framer-motion";
import { useId, type ReactNode } from "react";
import { formatMoney, monthLabel } from "../lib/format";

const DONUT_R = 42;
const DONUT_C = 2 * Math.PI * DONUT_R;

export function DonutChart({
  data,
  size = 188,
  thickness = 15,
  children,
}: {
  data: { label: string; value: number; color: string }[];
  size?: number;
  thickness?: number;
  children?: ReactNode;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  let accumulated = 0;

  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" role="img" aria-label="Spending by category">
        <circle
          cx="50"
          cy="50"
          r={DONUT_R}
          fill="none"
          stroke="var(--ring-track)"
          strokeWidth={thickness}
        />
        <g transform="rotate(-90 50 50)">
          {total > 0 &&
            data.slice(0, 7).map((item, index) => {
              const fraction = item.value / total;
              const length = Math.max(0, fraction * DONUT_C - 1.4);
              const offset = -accumulated * DONUT_C;
              accumulated += fraction;
              return (
                <motion.circle
                  key={item.label}
                  cx="50"
                  cy="50"
                  r={DONUT_R}
                  fill="none"
                  stroke={item.color}
                  strokeWidth={thickness}
                  strokeLinecap="round"
                  strokeDasharray={`${length} ${DONUT_C - length}`}
                  initial={{ strokeDashoffset: DONUT_C / 4, opacity: 0 }}
                  animate={{ strokeDashoffset: offset, opacity: 1 }}
                  transition={{ duration: 0.9, delay: index * 0.07, ease: [0.22, 1, 0.36, 1] }}
                />
              );
            })}
        </g>
      </svg>
      {children && <div className="donut-center">{children}</div>}
    </div>
  );
}

export function CashflowBars({
  points,
  currency,
  height = 190,
}: {
  points: { key: string; income: number; expense: number }[];
  currency: string;
  height?: number;
}) {
  const max = Math.max(1, ...points.map((p) => Math.max(p.income, p.expense)));
  const plotHeight = Math.max(40, height - 34);

  return (
    <div className="cashflow" style={{ height }}>
      {[0, 0.25, 0.5, 0.75, 1].map((fraction) => (
        <div
          key={fraction}
          className="cashflow-grid"
          style={{ bottom: `${fraction * 100}%` }}
        />
      ))}
      <div className="cashflow-bars">
        {points.map((point, index) => (
          <div className="bar-group" key={point.key}>
            <div className="bar-pair">
              <motion.div
                className="bar bar--income"
                initial={{ height: 0 }}
                animate={{ height: Math.max(2, (point.income / max) * plotHeight) }}
                transition={{ type: "spring", stiffness: 90, damping: 20, delay: index * 0.05 }}
                title={`Income ${formatMoney(point.income, currency, { decimals: 0 })}`}
              />
              <motion.div
                className="bar bar--expense"
                initial={{ height: 0 }}
                animate={{ height: Math.max(2, (point.expense / max) * plotHeight) }}
                transition={{
                  type: "spring",
                  stiffness: 90,
                  damping: 20,
                  delay: 0.05 + index * 0.05,
                }}
                title={`Expenses ${formatMoney(point.expense, currency, { decimals: 0 })}`}
              />
            </div>
            <span className="bar-label">{monthLabel(point.key, "short").split(" ")[0]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function smoothPath(values: number[], width: number, height: number, padding = 6) {
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (width - padding * 2) / (values.length - 1) : 0;
  const points = values.map((value, index) => ({
    x: padding + index * step,
    y: height - padding - (value / max) * (height - padding * 2),
  }));
  if (points.length === 0) return { line: "", area: "", points };
  let line = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const current = points[i];
    const mid = (prev.x + current.x) / 2;
    line += ` C ${mid.toFixed(2)} ${prev.y.toFixed(2)}, ${mid.toFixed(2)} ${current.y.toFixed(
      2,
    )}, ${current.x.toFixed(2)} ${current.y.toFixed(2)}`;
  }
  const area = `${line} L ${points[points.length - 1].x.toFixed(2)} ${height} L ${
    points[0].x.toFixed(2)
  } ${height} Z`;
  return { line, area, points };
}

export function SparkArea({
  values,
  color = "var(--accent)",
  height = 92,
  width = 640,
}: {
  values: number[];
  color?: string;
  height?: number;
  width?: number;
}) {
  const gradientId = useId().replace(/:/g, "");
  const { line, area } = smoothPath(values.length > 0 ? values : [0], width, height);

  return (
    <svg
      className="spark"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      height={height}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <motion.path
        d={area}
        fill={`url(#${gradientId})`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.3 }}
      />
      <motion.path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        initial={{ pathLength: 0 } as never}
        animate={{ pathLength: 1 } as never}
        transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function WeekdayBars({
  values,
  color = "var(--accent)",
}: {
  values: number[];
  color?: string;
}) {
  const max = Math.max(1, ...values);
  const labels = ["M", "T", "W", "T", "F", "S", "S"];
  return (
    <div className="weekday">
      {values.map((value, index) => (
        <div className="weekday-item" key={`${labels[index]}-${index}`}>
          <div className="weekday-track">
            <motion.div
              className="weekday-bar"
              style={{ background: color }}
              initial={{ height: 0, opacity: 0.45 }}
              animate={{ height: `${Math.max(6, (value / max) * 100)}%`, opacity: 1 }}
              transition={{ type: "spring", stiffness: 100, damping: 20, delay: index * 0.04 }}
            />
          </div>
          <span>{labels[index]}</span>
        </div>
      ))}
    </div>
  );
}

export function RankBar({
  share,
  color,
  delay = 0,
}: {
  share: number;
  color: string;
  delay?: number;
}) {
  return (
    <div className="rank-track">
      <motion.div
        className="rank-fill"
        style={{ background: color }}
        initial={{ width: 0 }}
        animate={{ width: `${Math.min(100, Math.max(2, share * 100))}%` }}
        transition={{ type: "spring", stiffness: 90, damping: 20, delay }}
      />
    </div>
  );
}
