import type { AppState } from "../types";

/**
 * Rolling local snapshots in IndexedDB. localStorage is a single string that a
 * "clear site data", a quota reset or a failed write can wipe; these snapshots
 * are the safety net behind the manual JSON export.
 */
const DB_NAME = "ledger.backups";
const STORE = "snapshots";
const MAX_SNAPSHOTS = 12;
const META_KEY = "ledger.backup.meta.v1";
const SNAPSHOT_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface SnapshotMeta {
  id: number;
  createdAt: number;
  transactions: number;
  bytes: number;
}

interface SnapshotRecord extends SnapshotMeta {
  json: string;
}

interface BackupMeta {
  lastSnapshotAt?: number;
  lastReminderAt?: number;
}

export const snapshotsSupported = (): boolean =>
  typeof indexedDB !== "undefined" && typeof window !== "undefined";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB unavailable"));
  });
}

function readMeta(): BackupMeta {
  try {
    const raw = localStorage.getItem(META_KEY);
    return raw ? (JSON.parse(raw) as BackupMeta) : {};
  } catch {
    return {};
  }
}

function writeMeta(meta: BackupMeta): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    /* not fatal */
  }
}

export function lastSnapshotAt(): number | undefined {
  return readMeta().lastSnapshotAt;
}

export async function saveSnapshot(state: AppState): Promise<SnapshotMeta | null> {
  if (!snapshotsSupported()) return null;
  try {
    const json = JSON.stringify(state);
    const record: SnapshotRecord = {
      id: 0,
      createdAt: Date.now(),
      transactions: state.transactions.length,
      bytes: json.length,
      json,
    };
    const db = await openDb();
    const meta = await new Promise<SnapshotMeta>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const request = store.add(record);
      request.onsuccess = () => {
        const { id, createdAt, transactions, bytes } = record;
        resolve({ id: Number(request.result) || id, createdAt, transactions, bytes });
      };
      request.onerror = () => reject(request.error ?? new Error("snapshot failed"));
    });
    await pruneSnapshots(db);
    db.close();
    writeMeta({ ...readMeta(), lastSnapshotAt: meta.createdAt });
    return meta;
  } catch {
    return null;
  }
}

async function pruneSnapshots(db: IDBDatabase): Promise<void> {
  const all = await new Promise<SnapshotMeta[]>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result as SnapshotMeta[]);
    request.onerror = () => reject(request.error ?? new Error("snapshot read failed"));
  });
  const stale = all.sort((a, b) => b.createdAt - a.createdAt).slice(MAX_SNAPSHOTS);
  if (stale.length === 0) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    for (const item of stale) store.delete(item.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function listSnapshots(): Promise<SnapshotMeta[]> {
  if (!snapshotsSupported()) return [];
  try {
    const db = await openDb();
    const rows = await new Promise<SnapshotRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result as SnapshotRecord[]);
      request.onerror = () => reject(request.error ?? new Error("snapshot read failed"));
    });
    db.close();
    return rows
      .map(({ id, createdAt, transactions, bytes }) => ({ id, createdAt, transactions, bytes }))
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function readSnapshot(id: number): Promise<AppState | null> {
  if (!snapshotsSupported()) return null;
  try {
    const db = await openDb();
    const row = await new Promise<SnapshotRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(id);
      request.onsuccess = () => resolve(request.result as SnapshotRecord | undefined);
      request.onerror = () => reject(request.error ?? new Error("snapshot read failed"));
    });
    db.close();
    if (!row) return null;
    return JSON.parse(row.json) as AppState;
  } catch {
    return null;
  }
}

export async function clearSnapshots(): Promise<void> {
  if (!snapshotsSupported()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    /* ignore */
  }
}

/** Throttled snapshot used by the app shell; at most one every six hours. */
export async function maybeAutoSnapshot(state: AppState): Promise<void> {
  if (!state.settings.autoBackup) return;
  const last = lastSnapshotAt() ?? 0;
  if (Date.now() - last < SNAPSHOT_INTERVAL_MS) return;
  await saveSnapshot(state);
}

export function daysSince(isoOrTime?: string | number): number | null {
  if (!isoOrTime) return null;
  const time = typeof isoOrTime === "number" ? isoOrTime : Date.parse(isoOrTime);
  if (!Number.isFinite(time)) return null;
  return Math.max(0, Math.floor((Date.now() - time) / 86_400_000));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
