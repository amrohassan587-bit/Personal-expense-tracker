# Ledger — Personal Expense Tracker

A local-first personal expense tracker with a smooth, Apple-inspired interface. It runs as a website and installs as an app on phones and desktops. All data stays in the browser, so there is nothing to sign up for and no server involved.

## Download

| | |
| --- | --- |
| **Android** | **[Download the latest APK](https://github.com/amrohassan587-bit/Personal-expense-tracker/raw/main/release/ledger-latest.apk)** (v1.1.0, ~0.2 MB, Android 10 and newer) |
| **iPhone / iPad** | [Open Ledger in Safari](https://ledger-expense-tracker-vvaiic.freebuff.site) → Share → **Add to Home Screen** · [TestFlight build guide](docs/ios.md) |
| **Open the website** | https://ledger-expense-tracker-vvaiic.freebuff.site |
| **Download the source** | https://github.com/amrohassan587-bit/Personal-expense-tracker/archive/refs/heads/main.zip |

The APK, the installed web app and the website are all the same build of the same code. Every version keeps your data on your own device.

The download link above is a stable filename (`release/ledger-latest.apk`) that is replaced by every `npm run apk`, so it always points at the newest build. Settings → **App & updates** shows the installed version and can check the site for a newer one.

### Installing the Android app

1. Download the APK on your phone and open it.
2. Allow **Install unknown apps** for your browser or file manager when Android asks.
3. Play Protect may warn that the app is from an unknown developer — that is expected, the APK is signed with this project's own key rather than an app-store key. Choose **Install anyway**.

It opens full screen, works with no connection, and stores everything locally — there is no account, no backend and nothing to sync.

### Why iPhone and iPad install from Safari

Apple only installs iOS apps from the App Store (or TestFlight), so an APK-style download does not exist on iPhone. Adding Ledger to the Home Screen from Safari gives the same full-screen, offline app from the same build, with no developer account or review needed.

If you want a real TestFlight build, [docs/ios.md](docs/ios.md) has the complete Capacitor + Xcode recipe, signing steps and App Review notes. It has to be run on macOS with an Apple Developer account — this repository deliberately does not ship an unsigned `.ipa`.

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
- **Transactions** — add, edit and delete entries (with undo), search, filter by type/account/category/sort, day-grouped totals, tags, CSV export and **statement import**.
- **Transfers & splits** — move money between your own accounts without distorting income/spending, and split one expense across several categories (charts and budgets follow each leg).
- **Statement import** — drop a bank **CSV, OFX or QIF** export, review what was recognised, adjust categories, and import only the rows that aren't already in the ledger.
- **Budgets** — per-category monthly limits with progress rings, over-budget states and quick editing.
- **Recurring** — bills and subscriptions with weekly/monthly/yearly frequencies, pause switches, a **Pay** action that logs the transaction and rolls the next date forward, and **detected subscriptions** found in your own history (including quiet price rises).
- **Goals** — savings goals with contributions, withdrawals, target dates and the monthly amount needed to hit them.
- **Insights** — daily average, biggest expense, category ranking, weekday rhythm, highlights and a month-over-month table.
- **Backups** — plain JSON, **password-protected AES-GCM backups**, restore as *replace* or *merge*, and rolling automatic snapshots in IndexedDB with a restore list.
- **Quick capture** — an Android share target (share a payment SMS into Ledger) plus PWA shortcuts for “Add expense”.
- **Settings** — name, nine currencies, light/dark/system themes, accounts, custom categories, backups, statement import, CSV export, update check, demo data and erase.

## Getting started

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # typecheck + production build (+ dist/version.json)
npm test         # unit tests for money, imports, detection and totals
npm run preview  # serve the production build
npm run apk      # build + package release/ledger-<version>.apk
```

`npm run apk` needs a JDK 17 (`JAVA_HOME`) and Android SDK build-tools 34 (`ANDROID_HOME`) but no Gradle: `android/build.mjs` runs the vite build, copies `dist/` into the APK assets, then calls `aapt2`, `javac`, `d8`, `zipalign` and `apksigner`. It writes both `release/ledger-<version>.apk` and `release/ledger-latest.apk`.

### Keeping the signing key

Android identifies an app by its signing key. If a rebuild uses a different key, the new APK cannot install over the old one — the user has to uninstall and lose local data first. The script generates a local key in `android/signing/` (git-ignored) for convenience, and supports CI or a second machine through three environment variables:

| Variable | Purpose |
| --- | --- |
| `LEDGER_KEYSTORE_BASE64` | Base64 of the `.jks` file, restored before signing |
| `LEDGER_KEYSTORE_PATH` | Path to an existing keystore instead |
| `LEDGER_KEY_PASS` / `LEDGER_KEY_ALIAS` | Store passphrase (default `ledger-local`) and alias (default `ledger`) |

Back the keystore up somewhere private: without it, no future APK can update an installed one.

## Use it as an app

The production build is an installable PWA: a web manifest, maskable icons and a service worker that caches the app shell for offline use.

- **Android** — install the [latest APK](https://github.com/amrohassan587-bit/Personal-expense-tracker/raw/main/release/ledger-latest.apk), or open the site in Chrome and choose **Install app**.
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
  App.tsx            shell, navigation, month state, theme sync, share capture
  components/        UI primitives, editor, statement import, install card
  pages/             Overview, Transactions, Budgets, Recurring, Goals, Insights, Settings
  lib/               store + migrations, money, compute, importer, detection,
                     crypto, IndexedDB backups, formatting, demo data
public/              icons, manifest, service worker (offline + share target)
scripts/             icon generator, version writer
deploy/              hosting worker
docs/                screenshots and the iOS/TestFlight guide
android/             APK shell (WebView + asset loader) and its build script
release/             built APK + ledger-latest.apk
```

## Data

Everything is stored in `localStorage` under `ledger.state.v1` (the key is stable; the payload carries a `schemaVersion` that is migrated on load). The app opens with realistic demo data across six months; use **Settings → Load demo data** or **Erase all data** to reset.

Backups can be plain JSON, or encrypted with a passphrase (AES-GCM, PBKDF2-SHA256) into a `.ledger` file. Restoring offers **replace** or **merge** — merge is the safe way to combine a phone and a laptop. Rolling snapshots are kept in IndexedDB (`ledger.backups`) and can be restored from Settings → Backup history.

Statement imports stay on the device: the file is parsed in the browser and only the rows you confirm are written to the ledger.

## Tech

React 18, TypeScript, Vite, Framer Motion and Lucide icons. Charts are hand-built SVG for full control over the animation. Money is summed in integer cents, the store validates and migrates anything it loads, and Vitest covers the money, import, detection and totals logic.
