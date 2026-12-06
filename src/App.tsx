import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import {
  ArrowLeftRight,
  BarChart3,
  ChevronRight,
  LayoutDashboard,
  Menu,
  PieChart,
  Plus,
  Repeat,
  Settings as SettingsIcon,
  Target,
  type LucideIcon,
} from "lucide-react";
import type { Page, Transaction } from "./types";
import { StoreProvider, useStore } from "./lib/store";
import { currentMonthKey, formatMoney, monthLabel } from "./lib/format";
import { monthTransactions, totals } from "./lib/compute";
import { Button, MonthStepper, Sheet, ToastProvider, spring, useToast } from "./components/ui";
import { TransactionEditor, type EditorPrefill } from "./components/TransactionEditor";
import { Onboarding } from "./components/Onboarding";
import { dueOccurrences } from "./lib/recurring";
import { Overview } from "./pages/Overview";
import { Transactions } from "./pages/Transactions";
import { Budgets } from "./pages/Budgets";
import { Recurring } from "./pages/Recurring";
import { Goals } from "./pages/Goals";
import { Insights } from "./pages/Insights";
import { Settings } from "./pages/Settings";
import { maybeAutoSnapshot } from "./lib/backup";
import { extractSharedAmount } from "./lib/importer";

const NAV: { id: Page; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "transactions", label: "Transactions", icon: ArrowLeftRight },
  { id: "budgets", label: "Budgets", icon: PieChart },
  { id: "recurring", label: "Recurring", icon: Repeat },
  { id: "goals", label: "Goals", icon: Target },
  { id: "insights", label: "Insights", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: SettingsIcon },
];

const TABS: { id: Page | "more"; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Home", icon: LayoutDashboard },
  { id: "transactions", label: "Activity", icon: ArrowLeftRight },
  { id: "budgets", label: "Budgets", icon: PieChart },
  { id: "insights", label: "Insights", icon: BarChart3 },
  { id: "more", label: "More", icon: Menu },
];

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function useInitialShare(): EditorPrefill | null {
  return useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const shared = params.get("share");
    const note = params.get("note") ?? (shared ? shared.split("\n")[0] : "");
    const amount = params.get("amount") ?? (shared ? extractSharedAmount(shared) : undefined);
    if (!note && !amount) return null;
    return { note: note.slice(0, 140), amount };
  }, []);
}

/**
 * Posts bills whose due date has arrived, once per launch. Reopening the app
 * after a break backfills each missed period instead of skipping it.
 */
function BillPoster() {
  const { state, dispatch } = useStore();
  const { toast } = useToast();
  const posted = useRef(false);

  useEffect(() => {
    if (posted.current || !state.settings.onboarded || !state.settings.autoPostBills) return;
    const due = dueOccurrences(state);
    if (due.length === 0) return;
    posted.current = true;
    const count = due.reduce((total, entry) => total + entry.dates.length, 0);
    dispatch({ type: "recurring/postDue" });
    toast(`${count} recurring ${count === 1 ? "payment" : "payments"} posted`);
  }, [state, dispatch, toast]);

  return null;
}

/** Keeps a rolling local snapshot without blocking the UI. */
function BackupKeeper() {
  const { state } = useStore();
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void maybeAutoSnapshot(state);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [state]);
  return null;
}

function ThemeSync() {
  const { state } = useStore();
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const theme = state.settings.theme;
      const dark = theme === "dark" || (theme === "system" && media.matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", dark ? "#0a0a0c" : "#f5f5f7");
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [state.settings.theme]);
  return null;
}

const PAGE_SUBTITLES: Record<Page, string> = {
  overview: "",
  transactions: "Search, filter and edit every entry.",
  budgets: "Monthly limits that keep spending in check.",
  recurring: "Bills and subscriptions, always in view.",
  goals: "Put money aside for what matters.",
  insights: "Patterns and trends across your spending.",
  settings: "Currency, accounts, categories and your data.",
};

function Shell() {
  const { state } = useStore();
  const initialShare = useInitialShare();
  const [prefill, setPrefill] = useState<EditorPrefill | null>(initialShare);
  const [page, setPage] = useState<Page>(() => {
    const requested = new URLSearchParams(window.location.search).get("page");
    return NAV.some((item) => item.id === requested) ? (requested as Page) : "overview";
  });
  const [month, setMonth] = useState(currentMonthKey());
  const [editorOpen, setEditorOpen] = useState(
    () =>
      new URLSearchParams(window.location.search).get("new") === "1" ||
      !!new URLSearchParams(window.location.search).get("share"),
  );
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const currency = state.settings.currency;

  const monthly = useMemo(() => {
    const txs = monthTransactions(state, month);
    const value = totals(txs);
    return { ...value, count: txs.length };
  }, [state, month]);

  const openNew = () => {
    setEditing(null);
    setPrefill(null);
    setEditorOpen(true);
  };
  const openEdit = (tx: Transaction) => {
    setEditing(tx);
    setEditorOpen(true);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      if (typing || editorOpen) return;
      if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        setEditing(null);
        setPrefill(null);
        setEditorOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editorOpen]);

  const showMonth = ["overview", "transactions", "budgets", "insights"].includes(page);
  const meta =
    page === "overview"
      ? {
          title: `${greeting()}, ${state.settings.name || "there"}`,
          subtitle: `Here's how ${monthLabel(month)} is shaping up.`,
        }
      : { title: NAV.find((item) => item.id === page)?.label ?? "Ledger", subtitle: PAGE_SUBTITLES[page] };

  const defaultDate = useMemo(() => {
    if (month === currentMonthKey()) return undefined;
    const daysInSelected = new Date(
      Number(month.slice(0, 4)),
      Number(month.slice(5, 7)),
      0,
    ).getDate();
    const day = Math.min(new Date().getDate(), daysInSelected);
    return `${month}-${String(day).padStart(2, "0")}`;
  }, [month]);

  const initials = (state.settings.name || "You")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const renderPage = () => {
    switch (page) {
      case "overview":
        return <Overview monthKey={month} onAdd={openNew} onEdit={openEdit} onNavigate={setPage} />;
      case "transactions":
        return <Transactions monthKey={month} onAdd={openNew} onEdit={openEdit} />;
      case "budgets":
        return <Budgets monthKey={month} />;
      case "recurring":
        return <Recurring />;
      case "goals":
        return <Goals />;
      case "insights":
        return <Insights monthKey={month} onEdit={openEdit} />;
      case "settings":
        return <Settings />;
      default:
        return null;
    }
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            L
          </div>
          <div className="brand-name">
            Ledger
            <span>Personal finance</span>
          </div>
        </div>

        <nav className="nav" aria-label="Main">
          {NAV.map((item) => {
            const active = page === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${active ? "is-active" : ""}`}
                onClick={() => setPage(item.id)}
              >
                {active && (
                  <motion.span
                    layoutId="nav-pill"
                    className="nav-pill"
                    transition={spring}
                  />
                )}
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-foot">
          <div className="side-card">
            <span className="side-card-label">Net this month</span>
            <div className={`side-card-value ${monthly.net < 0 ? "is-negative" : ""}`}>
              {formatMoney(monthly.net, currency, { decimals: 0, signed: true })}
            </div>
            <span className="side-card-sub">
              {monthly.count} entries · {monthLabel(month, "short")}
            </span>
            <button className="side-card-link" onClick={() => setPage("insights")}>
              View insights <ChevronRight size={13} />
            </button>
          </div>
          <button className="user-chip" onClick={() => setPage("settings")}>
            <span className="avatar">{initials}</span>
            <span className="user-chip-main">
              <strong>{state.settings.name || "You"}</strong>
              <small>Local · saved on device</small>
            </span>
            <ChevronRight size={15} />
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-title">
            <button
              className="icon-btn mobile-menu"
              aria-label="Open menu"
              onClick={() => setMoreOpen(true)}
            >
              <Menu size={19} />
            </button>
            <div>
              <h1 className="page-title">{meta.title}</h1>
              {meta.subtitle && <p className="page-sub">{meta.subtitle}</p>}
            </div>
          </div>
          <div className="topbar-actions">
            {showMonth && <MonthStepper monthKey={month} onChange={setMonth} />}
            <Button onClick={openNew} className="add-desktop">
              <Plus size={16} /> Add
            </Button>
          </div>
        </header>

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={page}
            className="page"
            initial={{ opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ type: "spring", stiffness: 320, damping: 30, mass: 0.9 }}
          >
            {renderPage()}
          </motion.div>
        </AnimatePresence>
      </main>

      <button className="fab" onClick={openNew} aria-label="Add transaction">
        <Plus size={24} />
      </button>

      <nav className="tabbar" aria-label="Primary">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          if (tab.id === "more") {
            return (
              <button
                key="more"
                className={`tab-item ${moreOpen ? "is-active" : ""}`}
                onClick={() => setMoreOpen(true)}
              >
                <Icon size={20} />
                <span>More</span>
              </button>
            );
          }
          const active = page === tab.id;
          return (
            <button
              key={tab.id}
              className={`tab-item ${active ? "is-active" : ""}`}
              onClick={() => setPage(tab.id as Page)}
            >
              {active && (
                <motion.span layoutId="tab-pill" className="tab-pill" transition={spring} />
              )}
              <Icon size={20} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <Sheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title="More"
        size="sm"
        subtitle="Everything else in Ledger."
      >
        <div className="more-list">
          {NAV.filter((item) => ["recurring", "goals", "settings"].includes(item.id)).map(
            (item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  className="more-item"
                  onClick={() => {
                    setPage(item.id);
                    setMoreOpen(false);
                  }}
                >
                  <span className="more-icon">
                    <Icon size={18} />
                  </span>
                  <span>{item.label}</span>
                  <ChevronRight size={16} />
                </button>
              );
            },
          )}
          <div className="more-meta">
            Saved locally · {state.transactions.length} transactions
          </div>
        </div>
      </Sheet>

      {!state.settings.onboarded && <Onboarding onAddFirst={openNew} />}

      <TransactionEditor
        open={editorOpen}
        onClose={() => {
          setEditorOpen(false);
          setPrefill(null);
        }}
        editing={editing}
        defaultDate={defaultDate}
        prefill={prefill}
      />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <ThemeSync />
      <BackupKeeper />
      <ToastProvider>
        <BillPoster />
        <MotionConfig reducedMotion="user">
          <Shell />
        </MotionConfig>
      </ToastProvider>
    </StoreProvider>
  );
}
