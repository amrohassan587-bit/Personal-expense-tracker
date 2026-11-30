# Ledger — Personal Expense Tracker

A local-first personal expense tracker with a smooth, Apple-inspired interface. All data stays in the browser, so there is nothing to sign up for and no server involved.

## Features

- **Overview** — balance, monthly spending, income and savings rate, six-month cash flow, category breakdown, recent activity, budget/bill/goal summaries.
- **Transactions** — add, edit and delete entries (with undo), search, filter by type/account/category, sort, day-grouped totals and CSV export.
- **Budgets** — per-category monthly limits with progress rings, over-budget states and quick editing.
- **Recurring** — bills and subscriptions with weekly/monthly/yearly frequencies, pause switches, and a **Pay** action that logs the transaction and rolls the next date forward.
- **Goals** — savings goals with contributions, withdrawals, target dates and the monthly amount needed to hit them.
- **Insights** — daily average, biggest expense, category ranking, weekday rhythm, highlights and a month-over-month table.
- **Settings** — name, nine currencies, light/dark/system themes, accounts, custom categories, JSON backup/restore, CSV export, demo data and erase.

## Getting started

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # typecheck + production build
npm run preview  # serve the production build
```

## Data

Everything is stored in `localStorage` under `ledger.state.v1`. The app opens with realistic demo data across six months; use **Settings → Load demo data** or **Erase all data** to reset. Backups are JSON files that can be re-imported from the same screen.

## Tech

React 18, TypeScript, Vite, Framer Motion and Lucide icons. Charts are hand-built SVG for full control over the animation.
