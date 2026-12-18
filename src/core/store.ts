import { useSyncExternalStore } from 'react';
import type { CollectionName, DB, Schema, Settings } from './types';
import { defaultSettings, seedMasters } from './seed';
import { findNegative } from './inventory';
import { nowIso, uid } from './format';
import { SAMPLE_COMPANY, SAMPLE_ENTRY_IDS, SAMPLE_GODOWN_DETAILS, SAMPLE_PARTY_IDS } from './sampleIds';

const PREFIX = 'ramfoods:v1:';
export const COLLECTIONS: CollectionName[] = [
  'suppliers', 'customers', 'jobWorkCompanies', 'brokers', 'categories', 'products', 'godowns', 'departments', 'divisions',
  'units', 'paymentModes', 'expenseCategories', 'jobWorkTypes', 'purchases', 'yardEntries', 'cheques', 'batches', 'stockMovements',
  'stockTransfers', 'brokerOrders', 'brokerage', 'salesOrders', 'salesInvoices', 'salesReturns', 'jobWorkGiven',
  'jobWorkReceived', 'payments', 'expenses', 'ledgerAccounts', 'vouchers',
];

export class AppError extends Error {}
export const fail = (msg: string): never => { throw new AppError(msg); };

// ---------- low level storage (the ONLY place that touches localStorage) ----------
export const storageIssues: string[] = [];
function readRaw(key: string): string | null {
  try { return localStorage.getItem(PREFIX + key); } catch { return null; }
}
function writeRaw(key: string, value: string): boolean {
  try { localStorage.setItem(PREFIX + key, value); return true; }
  catch { storageIssues.push('Browser storage is full or unavailable. Please export a backup and free some space.'); notifyError(); return false; }
}
/** Login accounts and the current session. Kept apart from business data: not in backups, not cleared by "Clear All Data". */
export function readAuth(name: string): string | null { return readRaw('auth_' + name); }
export function writeAuth(name: string, value: string | null): boolean {
  if (value === null) { try { localStorage.removeItem(PREFIX + 'auth_' + name); } catch { /* ignore */ } return true; }
  return writeRaw('auth_' + name, value);
}
export const isAuthKey = (key: string | null) => !!key && key.startsWith(PREFIX + 'auth_');
/** Small UI preferences (e.g. sidebar width). Not part of business data or backups. */
export function getUiPref(name: string): string | null { return readRaw('ui_' + name); }
export function setUiPref(name: string, value: string): void { try { localStorage.setItem(PREFIX + 'ui_' + name, value); } catch { /* ignore */ } }
function readJSON<T>(key: string, fallback: T, valid: (v: unknown) => boolean): T {
  const raw = readRaw(key);
  if (raw == null) return fallback;
  try {
    const v = JSON.parse(raw);
    if (valid(v)) return v as T;
    throw new Error('invalid');
  } catch {
    writeRaw(`${key}:corrupt:${Date.now()}`, raw);
    storageIssues.push(`Some saved data (${key}) could not be read and was safely set aside.`);
    return fallback;
  }
}
const errListeners = new Set<() => void>();
function notifyError() { errListeners.forEach((l) => l()); }
export const onStorageError = (l: () => void) => { errListeners.add(l); return () => errListeners.delete(l); };

// ---------- state ----------
let db: DB;
let settings: Settings;
let version = 0;
const listeners = new Set<() => void>();
let txDepth = 0;
const dirty = new Set<string>();

function emptyDB(): DB {
  const d = {} as Record<string, unknown[]>;
  COLLECTIONS.forEach((c) => (d[c] = []));
  return d as unknown as DB;
}
function mergeSettings(s: Partial<Settings> | null): Settings {
  const d = defaultSettings();
  if (!s) return d;
  return {
    ...d, ...s,
    company: { ...d.company, ...(s.company || {}) },
    gst: { ...d.gst, ...(s.gst || {}) },
    bag: { ...d.bag, ...(s.bag || {}) },
    invoice: { ...d.invoice, ...(s.invoice || {}), prefixes: { ...d.invoice.prefixes, ...(s.invoice?.prefixes || {}) } },
    counters: { ...(s.counters || {}) },
  };
}

function load() {
  db = emptyDB();
  for (const c of COLLECTIONS) (db as any)[c] = readJSON<unknown[]>(c, [], Array.isArray);
  settings = mergeSettings(readJSON<Partial<Settings> | null>('settings', null, (v) => typeof v === 'object' && v !== null));
  if (!readRaw('__seeded')) {
    const seeds = seedMasters();
    for (const c of COLLECTIONS) if (!(db as any)[c].length && (seeds as any)[c]) (db as any)[c] = (seeds as any)[c];
    COLLECTIONS.forEach((c) => writeRaw(c, JSON.stringify((db as any)[c])));
    writeRaw('settings', JSON.stringify(settings));
    writeRaw('__seeded', '1');
  }
  // Maan (1 Maan = 20 KG) was added later: give it to existing data once, so a user who deletes it does not get it back.
  if (readRaw('__seeded') && !readRaw('__unit_maan')) {
    if (!db.units.some((u) => u.name.trim().toLowerCase() === 'maan')) {
      db.units = [...db.units, { id: uid(), createdAt: nowIso(), updatedAt: nowIso(), name: 'Maan', toKg: 20 }];
      writeRaw('units', JSON.stringify(db.units));
    }
    writeRaw('__unit_maan', '1');
  }
  // Pink Onion and Garlic were added later: give them to existing data once (editable or deletable afterwards in Masters).
  if (readRaw('__seeded') && !readRaw('__prod_pink_garlic')) {
    const raw = db.categories.find((c) => c.kind === 'raw');
    if (raw) {
      const add = ['Pink Onion', 'Garlic'].filter((n) => !db.products.some((p) => p.name.trim().toLowerCase() === n.toLowerCase()));
      if (add.length) { db.products = [...db.products, ...add.map((name) => ({ id: uid(), createdAt: nowIso(), updatedAt: nowIso(), name, categoryId: raw.id }))]; writeRaw('products', JSON.stringify(db.products)); }
    }
    writeRaw('__prod_pink_garlic', '1');
  }
  // Job work types (dropdown for "Work Description") were added later: give the starter list to existing data once.
  if (readRaw('__seeded') && !readRaw('__jw_types')) {
    if (!db.jobWorkTypes.length) {
      db.jobWorkTypes = ['Dehydration', 'Packing', 'Grinding / Powder Making', 'Sorting & Grading', 'Peeling & Cutting', 'Other'].map((name) => ({ id: uid(), createdAt: nowIso(), updatedAt: nowIso(), name }));
      writeRaw('jobWorkTypes', JSON.stringify(db.jobWorkTypes));
    }
    writeRaw('__jw_types', '1');
  }
  // "Number" (count of items such as bags or packing) was added later: give it to existing data once.
  if (readRaw('__seeded') && !readRaw('__unit_number')) {
    if (!db.units.some((u) => u.name.trim().toLowerCase() === 'number')) {
      db.units = [...db.units, { id: uid(), createdAt: nowIso(), updatedAt: nowIso(), name: 'Number', toKg: 1 }];
      writeRaw('units', JSON.stringify(db.units));
    }
    writeRaw('__unit_number', '1');
  }
  db = { ...db };
}

function persist() {
  dirty.forEach((c) => {
    if (c === 'settings') writeRaw('settings', JSON.stringify(settings));
    else writeRaw(c, JSON.stringify((db as any)[c]));
  });
  dirty.clear();
}
function emit() { version++; db = { ...db }; listeners.forEach((l) => l()); }
function touch(name: string) { dirty.add(name); if (txDepth === 0) { persist(); emit(); } }

export const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
export const getDB = () => db;
export const getSettings = () => settings;
export const useDB = (): DB => useSyncExternalStore(subscribe, getDB);
export const useSettings = (): Settings => { useSyncExternalStore(subscribe, getDB); return settings; };

// ---------- transaction with stock protection ----------
export function transaction<T>(fn: () => T): T {
  if (txDepth > 0) return fn();
  const snapDB = db; const snapSettings = settings;
  db = { ...db };
  txDepth++; dirty.clear();
  try {
    const r = fn();
    const neg = findNegative(snapDB, db);
    if (neg) {
      const p = db.products.find((x) => x.id === neg.productId)?.name || 'product';
      const g = db.godowns.find((x) => x.id === neg.godownId)?.name || 'godown';
      throw new AppError(`Not enough stock of "${p}" in "${g}". You are short by ${neg.short.toLocaleString('en-IN')} KG.`);
    }
    txDepth--; persist(); emit();
    return r;
  } catch (e) {
    if (txDepth > 0) txDepth--;
    db = snapDB; settings = snapSettings; dirty.clear();
    throw e;
  }
}

// ---------- generic CRUD ----------
export function list<K extends CollectionName>(name: K): Schema[K][] { return db[name] as Schema[K][]; }
export function get<K extends CollectionName>(name: K, id?: string): Schema[K] | undefined {
  if (!id) return undefined;
  return (db[name] as Schema[K][]).find((r) => r.id === id);
}
type Input<K extends CollectionName> = Omit<Schema[K], 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

/** Insert or update by id. Re-submitting the same id never creates a duplicate. */
export function save<K extends CollectionName>(name: K, data: Input<K>): Schema[K] {
  const arr = db[name] as Schema[K][];
  const idx = data.id ? arr.findIndex((r) => r.id === data.id) : -1;
  const now = nowIso();
  let rec: Schema[K];
  let next: Schema[K][];
  if (idx >= 0) {
    rec = { ...arr[idx], ...(data as object), id: arr[idx].id, createdAt: arr[idx].createdAt, updatedAt: now } as Schema[K];
    next = arr.slice(); next[idx] = rec;
  } else {
    rec = { ...(data as object), id: data.id || uid(), createdAt: now, updatedAt: now } as Schema[K];
    next = [...arr, rec];
  }
  (db as any)[name] = next;
  touch(name);
  return rec;
}
export function remove<K extends CollectionName>(name: K, id: string) {
  (db as any)[name] = (db[name] as Schema[K][]).filter((r) => r.id !== id);
  touch(name);
}
export function removeWhere<K extends CollectionName>(name: K, pred: (r: Schema[K]) => boolean) {
  const arr = db[name] as Schema[K][];
  const next = arr.filter((r) => !pred(r));
  if (next.length !== arr.length) { (db as any)[name] = next; touch(name); }
}

export function peekNumber(kind: string): string {
  const prefix = settings.invoice.prefixes[kind] || kind.toUpperCase();
  const n = (settings.counters[kind] || 0) + 1;
  return `${prefix}-${String(n).padStart(4, '0')}`;
}
export function nextNumber(kind: string): string {
  const no = peekNumber(kind);
  settings = { ...settings, counters: { ...settings.counters, [kind]: (settings.counters[kind] || 0) + 1 } };
  touch('settings');
  return no;
}
export function saveSettings(patch: Partial<Settings>) {
  settings = mergeSettings({ ...settings, ...patch });
  touch('settings');
}

/** Is this record id used anywhere else? Used to protect master data from accidental deletion. */
export function isReferenced(id: string, exceptCollection?: CollectionName): boolean {
  const has = (v: unknown): boolean => {
    if (v === id) return true;
    if (Array.isArray(v)) return v.some(has);
    if (v && typeof v === 'object') return Object.entries(v as object).some(([k, x]) => k !== 'id' && has(x));
    return false;
  };
  return COLLECTIONS.some((c) => c !== exceptCollection && (db[c] as unknown[]).some(has));
}

// ---------- backup / restore ----------
export interface BackupFile { app: 'RAM FOODS ERP'; version: 1; exportedAt: string; data: Record<string, unknown>; settings: Settings }
export function exportAll(markExport = true): BackupFile {
  if (markExport) { settings = { ...settings, lastExportAt: nowIso() }; touch('settings'); }
  return { app: 'RAM FOODS ERP', version: 1, exportedAt: nowIso(), data: { ...(db as object) }, settings };
}
export function validateBackup(obj: any): string | null {
  if (!obj || typeof obj !== 'object') return 'This file is not a valid RAM FOODS backup.';
  if (obj.app !== 'RAM FOODS ERP') return 'This file was not created by RAM FOODS.';
  if (!obj.data || typeof obj.data !== 'object') return 'Backup file has no data.';
  for (const c of COLLECTIONS) {
    const v = obj.data[c];
    if (v === undefined) continue;
    if (!Array.isArray(v)) return `Backup is damaged: "${c}" is not a list.`;
    if (v.some((r: any) => !r || typeof r.id !== 'string')) return `Backup is damaged: some "${c}" records have no ID.`;
  }
  if (obj.settings && typeof obj.settings !== 'object') return 'Backup settings are damaged.';
  return null;
}
export function summarizeBackup(obj: BackupFile) {
  const counts: Record<string, number> = {};
  COLLECTIONS.forEach((c) => (counts[c] = Array.isArray(obj.data[c]) ? (obj.data[c] as unknown[]).length : 0));
  return { exportedAt: obj.exportedAt, counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
}
interface Snapshot { createdAt: string; reason: string; file: BackupFile }
export function takeSnapshot(reason: string) {
  const snap: Snapshot = { createdAt: nowIso(), reason, file: exportAll(false) };
  return writeRaw('__snapshot', JSON.stringify(snap));
}
export function getSnapshotInfo(): { createdAt: string; reason: string } | null {
  const raw = readRaw('__snapshot');
  if (!raw) return null;
  try { const s = JSON.parse(raw) as Snapshot; return { createdAt: s.createdAt, reason: s.reason }; } catch { return null; }
}
function applyBackup(file: BackupFile) {
  const nd = emptyDB();
  for (const c of COLLECTIONS) (nd as any)[c] = Array.isArray(file.data[c]) ? file.data[c] : [];
  db = nd;
  settings = mergeSettings(file.settings || null);
  COLLECTIONS.forEach((c) => dirty.add(c)); dirty.add('settings');
  persist(); emit();
}
export function importAll(file: BackupFile) {
  const err = validateBackup(file);
  if (err) throw new AppError(err);
  if (!takeSnapshot('Before importing a backup')) throw new AppError('Could not save a safety copy of your current data, so nothing was changed.');
  applyBackup(file);
}
export function restorePrevious() {
  const raw = readRaw('__snapshot');
  if (!raw) throw new AppError('There is no previous backup to restore.');
  let snap: Snapshot;
  try { snap = JSON.parse(raw); } catch { throw new AppError('The previous backup is damaged.'); }
  const err = validateBackup(snap.file);
  if (err) throw new AppError(err);
  const current = exportAll(false);
  applyBackup(snap.file);
  writeRaw('__snapshot', JSON.stringify({ createdAt: nowIso(), reason: 'Before restoring previous backup', file: current }));
}
export function clearAll() {
  if (!takeSnapshot('Before clearing all data')) throw new AppError('Could not save a safety copy of your data, so nothing was cleared.');
  const seeds = seedMasters();
  const nd = emptyDB();
  for (const c of COLLECTIONS) if ((seeds as any)[c]) (nd as any)[c] = (seeds as any)[c];
  db = nd;
  settings = defaultSettings();
  COLLECTIONS.forEach((c) => dirty.add(c)); dirty.add('settings');
  persist(); emit();
}
/** Daily automatic safety copy (kept as the "previous backup"). */
export function autoSnapshot() {
  const info = getSnapshotInfo();
  const hasData = db.purchases.length + db.salesInvoices.length + db.batches.length + db.payments.length > 0;
  if (!hasData) return;
  if (info && Date.now() - new Date(info.createdAt).getTime() < 24 * 3600 * 1000) return;
  takeSnapshot('Automatic daily backup');
}

/** True when this browser once received the sample (demo) data and it has not been removed yet. */
export function needsSampleCleanup(): boolean {
  return !readRaw('__sample_removed') && !!(readRaw('__starter_v2') || readRaw('__starter_loaded'));
}

/**
 * Removes the sample (demo) records loaded by earlier versions, matched by record ID, so anything the user entered stays.
 * Keeps the dropdown lists. Clears sample company and godown details only if they were never edited.
 * Saves a safety copy first ("Restore Previous Backup" brings the samples back).
 */
export function removeSampleRecords(): number {
  const entryIds = new Set(Object.values(SAMPLE_ENTRY_IDS).flat());
  const partyIds = new Set(Object.values(SAMPLE_PARTY_IDS).flat());
  const has = COLLECTIONS.some((c) => (db[c] as { id: string }[]).some((r) => entryIds.has(r.id) || partyIds.has(r.id)));
  if (!has) { writeRaw('__sample_removed', '1'); return 0; }
  if (!takeSnapshot('Before removing sample (demo) records')) return 0;
  let removed = 0;
  const drop = (c: CollectionName, gone: (r: { id: string }) => boolean) => {
    const arr = db[c] as { id: string }[];
    const next = arr.filter((r) => !gone(r));
    if (next.length !== arr.length) { removed += arr.length - next.length; (db as any)[c] = next; dirty.add(c); }
  };
  // business entries first, then sample parties that nothing points to any more
  for (const c of Object.keys(SAMPLE_ENTRY_IDS) as CollectionName[]) drop(c, (r) => entryIds.has(r.id));
  for (const c of Object.keys(SAMPLE_PARTY_IDS) as CollectionName[]) drop(c, (r) => partyIds.has(r.id) && !isReferenced(r.id, c));
  // sample godown details (names stay: they are dropdown values)
  const gd = db.godowns.map((g) => {
    const s = SAMPLE_GODOWN_DETAILS[g.id] as Record<string, unknown> | undefined;
    if (!s) return g;
    const x = { ...g } as Record<string, unknown>;
    for (const k of Object.keys(s)) if (x[k] === s[k]) x[k] = k === 'capacityKg' ? undefined : '';
    return x as unknown as typeof g;
  });
  db.godowns = gd; dirty.add('godowns');
  // sample company details
  const comp = { ...settings.company } as Record<string, string>;
  for (const [k, v] of Object.entries(SAMPLE_COMPANY)) if (comp[k] === v) comp[k] = '';
  const noEntries = Object.keys(SAMPLE_ENTRY_IDS).every((c) => (db[c as CollectionName] as unknown[]).length === 0);
  settings = { ...settings, company: comp as unknown as Settings['company'], counters: noEntries ? {} : settings.counters };
  dirty.add('settings');
  persist(); emit();
  writeRaw('__sample_removed', '1');
  return removed;
}

// keep several browser tabs in sync
if (typeof window !== 'undefined') {
  load();
  window.addEventListener('storage', (e) => {
    if (e.key && e.key.startsWith(PREFIX) && !e.key.includes(':corrupt:') && !e.key.endsWith('__snapshot') && !isAuthKey(e.key)) { load(); emit(); }
  });
}
