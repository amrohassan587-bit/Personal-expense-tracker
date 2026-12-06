import type {
  Account,
  AppState,
  Budget,
  Category,
  Goal,
  Recurring,
  Transaction,
} from "../types";
import { iso, todayISO, addMonths } from "./format";

/** Small deterministic PRNG so the demo data looks the same on every fresh load. */
function mulberry32(seed: number) {
  let a = seed;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EXPENSE_CATEGORIES: Category[] = [
  { id: "food", name: "Dining", type: "expense", icon: "utensils", color: "#ff9f0a" },
  { id: "groceries", name: "Groceries", type: "expense", icon: "carrot", color: "#30d158" },
  { id: "transport", name: "Transport", type: "expense", icon: "car", color: "#5e5ce6" },
  { id: "shopping", name: "Shopping", type: "expense", icon: "shopping-bag", color: "#ff375f" },
  { id: "housing", name: "Housing", type: "expense", icon: "home", color: "#64d2ff" },
  { id: "utilities", name: "Utilities", type: "expense", icon: "zap", color: "#ffd60a" },
  { id: "entertainment", name: "Entertainment", type: "expense", icon: "film", color: "#bf5af2" },
  { id: "health", name: "Health", type: "expense", icon: "heart-pulse", color: "#ff453a" },
  { id: "travel", name: "Travel", type: "expense", icon: "plane", color: "#0a84ff" },
  { id: "coffee", name: "Coffee", type: "expense", icon: "coffee", color: "#ac8e68" },
  { id: "subscriptions", name: "Subscriptions", type: "expense", icon: "repeat", color: "#5ac8fa" },
  { id: "education", name: "Education", type: "expense", icon: "book-open", color: "#32ade6" },
  { id: "gifts", name: "Gifts", type: "expense", icon: "gift", color: "#ff2d55" },
  { id: "other", name: "Other", type: "expense", icon: "tag", color: "#8e8e93" },
];

const INCOME_CATEGORIES: Category[] = [
  { id: "salary", name: "Salary", type: "income", icon: "briefcase", color: "#30d158" },
  { id: "freelance", name: "Freelance", type: "income", icon: "laptop", color: "#64d2ff" },
  { id: "interest", name: "Interest", type: "income", icon: "trending-up", color: "#5e5ce6" },
  { id: "gift-income", name: "Gifts", type: "income", icon: "gift", color: "#ff9f0a" },
];

const ACCOUNTS: Account[] = [
  { id: "checking", name: "Everyday", kind: "checking", color: "#0a84ff", openingBalance: 4380 },
  { id: "savings", name: "Savings", kind: "savings", color: "#30d158", openingBalance: 12400 },
  { id: "credit", name: "Credit card", kind: "credit", color: "#5e5ce6", openingBalance: -640 },
  { id: "cash", name: "Cash", kind: "cash", color: "#ff9f0a", openingBalance: 260 },
];

const BUDGETS: Budget[] = [
  { categoryId: "food", amount: 360 },
  { categoryId: "groceries", amount: 520 },
  { categoryId: "transport", amount: 180 },
  { categoryId: "shopping", amount: 320 },
  { categoryId: "housing", amount: 1700 },
  { categoryId: "utilities", amount: 240 },
  { categoryId: "entertainment", amount: 160 },
  { categoryId: "health", amount: 150 },
  { categoryId: "travel", amount: 420 },
  { categoryId: "coffee", amount: 70 },
  { categoryId: "subscriptions", amount: 95 },
  { categoryId: "education", amount: 120 },
];

const DINING = ["Sweetgreen", "Nobu Downtown", "Sushi Ko", "Pizzeria Bianco", "The Corner Table", "Burma Superstar"];
const GROCERY = ["Whole Foods", "Trader Joe's", "Safeway", "Farmers market"];
const COFFEE = ["Blue Bottle", "Stumptown", "Verve Coffee", "Local Roastery"];
const TRANSPORT = ["Uber", "Lyft", "Shell", "Metro card"];
const SHOPPING = ["Amazon", "Uniqlo", "Apple Store", "IKEA", "Nike"];
const FUN = ["AMC Theatres", "Steam", "Live Nation", "Museum tickets"];
const HEALTH = ["CVS Pharmacy", "Ritual", "Dental co-pay"];

export function buildSeedState(): AppState {
  const rnd = mulberry32(20261130);
  const now = new Date();
  const transactions: Transaction[] = [];
  let seq = 1;

  const pick = <T,>(items: T[]): T => items[Math.floor(rnd() * items.length)];
  const between = (min: number, max: number) =>
    Math.round((min + rnd() * (max - min)) * 100) / 100;

  const push = (date: string, data: Omit<Transaction, "id" | "date">) => {
    transactions.push({ id: `seed-${seq++}`, date, ...data });
  };

  for (let back = 5; back >= 0; back--) {
    const monthStart = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const y = monthStart.getFullYear();
    const m = monthStart.getMonth();
    const lastDay = new Date(y, m + 1, 0).getDate();
    const limit = back === 0 ? now.getDate() : lastDay;
    const dateOn = (day: number) => iso(new Date(y, m, Math.min(day, limit)));

    const add = (day: number, data: Omit<Transaction, "id" | "date">) => {
      if (day > limit) return;
      push(dateOn(day), data);
    };

    // Income
    add(1, {
      type: "income",
      amount: 5200,
      categoryId: "salary",
      accountId: "checking",
      note: "Monthly salary",
    });
    if (back === 3 || back === 1 || back === 0) {
      add(14, {
        type: "income",
        amount: between(420, 1250),
        categoryId: "freelance",
        accountId: "checking",
        note: "Design retainer",
      });
    }
    add(28, {
      type: "income",
      amount: between(8, 26),
      categoryId: "interest",
      accountId: "savings",
      note: "High-yield interest",
    });

    // Fixed costs
    add(2, {
      type: "expense",
      amount: 1650,
      categoryId: "housing",
      accountId: "checking",
      note: "Apartment rent",
    });
    add(5, {
      type: "expense",
      amount: between(110, 190),
      categoryId: "utilities",
      accountId: "checking",
      note: "Electricity & water",
    });
    add(9, {
      type: "expense",
      amount: 55,
      categoryId: "utilities",
      accountId: "credit",
      note: "Internet",
    });
    add(12, {
      type: "expense",
      amount: 15.49,
      categoryId: "subscriptions",
      accountId: "credit",
      note: "Netflix",
    });
    add(18, {
      type: "expense",
      amount: 11.99,
      categoryId: "subscriptions",
      accountId: "credit",
      note: "Spotify",
    });
    add(6, {
      type: "expense",
      amount: 2.99,
      categoryId: "subscriptions",
      accountId: "credit",
      note: "iCloud+",
    });
    add(3, {
      type: "expense",
      amount: 29,
      categoryId: "health",
      accountId: "credit",
      note: "Gym membership",
    });

    // Variable spending
    const groceryRuns = 3 + Math.floor(rnd() * 3);
    for (let i = 0; i < groceryRuns; i++) {
      add(3 + Math.floor(rnd() * 24), {
        type: "expense",
        amount: between(42, 128),
        categoryId: "groceries",
        accountId: pick(["credit", "checking", "cash"]),
        note: pick(GROCERY),
      });
    }

    const diningRuns = 4 + Math.floor(rnd() * 3);
    for (let i = 0; i < diningRuns; i++) {
      add(2 + Math.floor(rnd() * 25), {
        type: "expense",
        amount: between(16, 92),
        categoryId: "food",
        accountId: pick(["credit", "checking"]),
        note: pick(DINING),
      });
    }

    const coffeeRuns = 5 + Math.floor(rnd() * 4);
    for (let i = 0; i < coffeeRuns; i++) {
      add(1 + Math.floor(rnd() * 27), {
        type: "expense",
        amount: between(4.5, 9.5),
        categoryId: "coffee",
        accountId: pick(["cash", "credit"]),
        note: pick(COFFEE),
      });
    }

    const transportRuns = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < transportRuns; i++) {
      add(2 + Math.floor(rnd() * 25), {
        type: "expense",
        amount: between(11, 58),
        categoryId: "transport",
        accountId: "credit",
        note: pick(TRANSPORT),
      });
    }

    const shoppingRuns = 1 + Math.floor(rnd() * 2);
    for (let i = 0; i < shoppingRuns; i++) {
      add(4 + Math.floor(rnd() * 24), {
        type: "expense",
        amount: between(38, 240),
        categoryId: "shopping",
        accountId: "credit",
        note: pick(SHOPPING),
      });
    }

    add(7 + Math.floor(rnd() * 18), {
      type: "expense",
      amount: between(14, 64),
      categoryId: "entertainment",
      accountId: "credit",
      note: pick(FUN),
    });

    if (rnd() > 0.4) {
      add(10 + Math.floor(rnd() * 15), {
        type: "expense",
        amount: between(18, 96),
        categoryId: "health",
        accountId: "checking",
        note: pick(HEALTH),
      });
    }

    if (back === 4 || back === 1) {
      add(20, {
        type: "expense",
        amount: between(240, 540),
        categoryId: "travel",
        accountId: "credit",
        note: "Weekend trip",
      });
    }

    if (back === 3) {
      add(16, {
        type: "expense",
        amount: 96,
        categoryId: "education",
        accountId: "checking",
        note: "Online course",
      });
    }

    if (back === 2) {
      add(22, {
        type: "expense",
        amount: 120,
        categoryId: "gifts",
        accountId: "checking",
        note: "Birthday gift",
      });
    }
  }

  const monthly = (day: number) => {
    const nowDate = new Date();
    let d = new Date(nowDate.getFullYear(), nowDate.getMonth(), day);
    if (d <= nowDate) d = new Date(nowDate.getFullYear(), nowDate.getMonth() + 1, day);
    return iso(d);
  };

  const recurring: Recurring[] = [
    {
      id: "rec-rent",
      name: "Apartment rent",
      amount: 1650,
      type: "expense",
      categoryId: "housing",
      accountId: "checking",
      frequency: "monthly",
      nextDate: monthly(2),
      active: true,
    },
    {
      id: "rec-netflix",
      name: "Netflix",
      amount: 15.49,
      type: "expense",
      categoryId: "subscriptions",
      accountId: "credit",
      frequency: "monthly",
      nextDate: monthly(12),
      active: true,
    },
    {
      id: "rec-spotify",
      name: "Spotify",
      amount: 11.99,
      type: "expense",
      categoryId: "subscriptions",
      accountId: "credit",
      frequency: "monthly",
      nextDate: monthly(18),
      active: true,
    },
    {
      id: "rec-icloud",
      name: "iCloud+",
      amount: 2.99,
      type: "expense",
      categoryId: "subscriptions",
      accountId: "credit",
      frequency: "monthly",
      nextDate: monthly(6),
      active: true,
    },
    {
      id: "rec-gym",
      name: "Gym membership",
      amount: 29,
      type: "expense",
      categoryId: "health",
      accountId: "credit",
      frequency: "monthly",
      nextDate: monthly(3),
      active: true,
    },
    {
      id: "rec-internet",
      name: "Home internet",
      amount: 55,
      type: "expense",
      categoryId: "utilities",
      accountId: "credit",
      frequency: "monthly",
      nextDate: monthly(9),
      active: true,
    },
  ];

  const goals: Goal[] = [
    {
      id: "goal-emergency",
      name: "Emergency fund",
      target: 15000,
      saved: 8200,
      color: "#30d158",
      deadline: addMonths(todayISO(), 10),
    },
    {
      id: "goal-japan",
      name: "Japan trip",
      target: 4800,
      saved: 1750,
      color: "#0a84ff",
      deadline: addMonths(todayISO(), 7),
    },
    {
      id: "goal-macbook",
      name: "New MacBook",
      target: 2400,
      saved: 960,
      color: "#bf5af2",
      deadline: addMonths(todayISO(), 4),
    },
  ];

  return {
    schemaVersion: 3,
    settings: {
      currency: "USD",
      theme: "system",
      name: "Alex",
      autoBackup: true,
      onboarded: true,
      autoPostBills: true,
    },
    accounts: ACCOUNTS,
    categories: [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES],
    transactions,
    budgets: BUDGETS,
    recurring,
    goals,
    rules: [],
    importProfiles: [],
  };
}

export function buildEmptyState(): AppState {
  return {
    schemaVersion: 3,
    settings: {
      currency: "USD",
      theme: "system",
      name: "You",
      autoBackup: true,
      onboarded: false,
      autoPostBills: true,
    },
    accounts: [
      { id: "checking", name: "Everyday", kind: "checking", color: "#0a84ff", openingBalance: 0 },
      { id: "savings", name: "Savings", kind: "savings", color: "#30d158", openingBalance: 0 },
      { id: "cash", name: "Cash", kind: "cash", color: "#ff9f0a", openingBalance: 0 },
    ],
    categories: [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES],
    transactions: [],
    budgets: [],
    recurring: [],
    goals: [],
    rules: [],
    importProfiles: [],
  };
}
