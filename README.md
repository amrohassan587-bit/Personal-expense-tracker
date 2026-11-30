# Ledger — Personal Expense Tracker

A local-first personal expense tracker with a smooth, Apple-inspired interface. It runs as a website and installs as an app on phones and desktops. All data stays in the browser, so there is nothing to sign up for and no server involved.

## Download

| | |
| --- | --- |
| **Android** | **[Ledger-1.0.0.apk](https://github.com/amrohassan587-bit/Personal-expense-tracker/raw/main/release/ledger-1.0.0.apk)** (0.19 MB, Android 10 and newer) |
| **iPhone / iPad** | [Open Ledger in Safari](https://ledger-expense-tracker-vvaiic.freebuff.site) → Share → **Add to Home Screen** |
| **Open the website** | https://ledger-expense-tracker-vvaiic.freebuff.site |
| **Download the source** | https://github.com/amrohassan587-bit/Personal-expense-tracker/archive/refs/heads/main.zip |

The APK, the installed web app and the website are all the same build of the same code. Every version keeps your data on your own device.

### Installing the Android app

1. Download the APK on your phone and open it.
2. Allow **Install unknown apps** for your browser or file manager when Android asks.
3. Play Protect may warn that the app is from an unknown developer — that is expected, the APK is signed with this project's own key rather than an app-store key. Choose **Install anyway**.

It opens full screen, works with no connection, and stores everything locally — there is no account, no backend and nothing to sync.

### Why iPhone and iPad install from Safari

Apple only installs iOS apps from the App Store (or TestFlight), so an APK-style download does not exist on iPhone. Adding Ledger to the Home Screen from Safari gives the same full-screen, offline app from the same build, with no developer account or review needed.

## Screenshots

Taken from the live app above with its bundled demo data (November 2026).

### Overview

![Overview dashboard with balance, monthly totals, cash flow chart and spending breakdown](docs/screenshots/overview.png)

### Transactions

![Transaction list with search, type filters, account and category dropdowns](docs/screenshots/transactions.png)

### Budgets

![Budget cards with progress rings and over-budget states](docs/screenshots/budgets.png)

### Insights

![Insights page with income vs spending chart, category ranking and spending rhythm](docs/screenshots/insights.png)

### Goals

![Savings goals with contribution progress](docs/screenshots/goals.png)

### On your phone

The same build, installed as an app — the bottom tab bar, floating action button and full-screen layout.

<p align="center">
  <img src="docs/screenshots/overview-mobile.png" alt="Ledger running on a phone in full screen with the bottom tab bar" width="320" />
</p>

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
npm run apk      # build + package release/ledger-<version>.apk
```

`npm run apk` needs a JDK 17 (`JAVA_HOME`) and Android SDK build-tools 34 (`ANDROID_HOME`) but no Gradle: `android/build.mjs` runs the vite build, copies `dist/` into the APK assets, then calls `aapt2`, `javac`, `d8`, `zipalign` and `apksigner`. The signing key is generated on first build in `android/signing/` (not committed), so rebuilds on another machine produce an APK that Android treats as a different app.

## Use it as an app

The production build is an installable PWA: a web manifest, maskable icons and a service worker that caches the app shell for offline use.

- **Android** — install the [APK](https://github.com/amrohassan587-bit/Personal-expense-tracker/raw/main/release/ledger-1.0.0.apk), or open the site in Chrome and choose **Install app**.
- **iPhone / iPad** — open the site in Safari, Share → **Add to Home Screen**.
- **Desktop** — click the install icon in the browser's address bar.

Once installed it opens full screen with its own icon, keeps working without a connection, and stores everything on the device. App icons live in `public/` and are generated by `node scripts/generate-icons.mjs`.

## Hosting

The app is fully static. `npm run build` writes `dist/`, which can be served by any static host. This repository also includes a Cloudflare Workers entrypoint and deploy manifest:

- `deploy/worker.js` — serves the built assets and falls back to `index.html` for client-side routes.
- `deploy.manifest.json` — points at `./dist` plus that worker.

## Project layout

```
src/
  App.tsx            shell, navigation, month state, theme sync
  components/        UI primitives, transaction editor, install card
  pages/             Overview, Transactions, Budgets, Recurring, Goals, Insights, Settings
  lib/               store + reducer, calculations, formatting, demo data
public/              icons, manifest and service worker
scripts/             icon generator
deploy/              hosting worker
android/             APK shell (WebView + asset loader) and its build script
release/             built APK
```

## Data

Everything is stored in `localStorage` under `ledger.state.v1`. The app opens with realistic demo data across six months; use **Settings → Load demo data** or **Erase all data** to reset. Backups are JSON files that can be re-imported from the same screen.

## Tech

React 18, TypeScript, Vite, Framer Motion and Lucide icons. Charts are hand-built SVG for full control over the animation.
