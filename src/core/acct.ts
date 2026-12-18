import { useSyncExternalStore } from 'react';
import type { DB, VoucherType } from './types';
import { buildLedger } from './ledger';
import { round2, todayStr } from './format';
import { getUiPref, setUiPref } from './store';

/* ---------- Groups ---------- */
export type Nature = 'asset' | 'liability' | 'capital' | 'income' | 'expense';
export const GROUP_NATURE: Record<string, Nature> = {
  'Advance Receipt': 'liability', 'Bank Accounts (Banks)': 'asset', 'Bank OCC a/c': 'liability', 'Capital Account': 'capital', 'Cash-in-Hand': 'asset',
  'Current Assets': 'asset', 'Current Liabilities': 'liability', 'Deposits (Asset)': 'asset', 'Duties & Taxes': 'liability', 'Expense Account': 'expense',
  'Expenses (Direct)': 'expense', 'Fixed Assets': 'asset', 'Income': 'income', 'Income (Other Than Sales)': 'income', 'Income (Trading)': 'income',
  'Investments': 'asset', 'Jobwork Expense': 'expense', 'Jobwork Income (Trading)': 'income', 'Loans & Advances (Asset)': 'asset', 'Loans (Liability)': 'liability',
  'Misc. Expenses (Asset)': 'asset', 'Provisions': 'liability', 'Purchase Account': 'expense', 'Reserves & Surplus': 'capital', 'Revenue Accounts': 'income',
  'Sales Account': 'income', 'Secured Loans': 'liability', 'Stock-in-hand': 'asset', 'Sundry Creditors': 'liability', 'Sundry Debtors': 'asset',
  'Suspense Account': 'asset', 'Unsecured Loans': 'liability',
};
export const GROUP_NAMES = Object.keys(GROUP_NATURE);
export const BANK_GROUPS = ['Bank Accounts (Banks)', 'Bank OCC a/c'];
export const CASH_GROUP = 'Cash-in-Hand';
export const isCashGroup = (g: string) => g === CASH_GROUP;
export const isBankGroup = (g: string) => BANK_GROUPS.includes(g);

/* ---------- Accounts ---------- */
export interface Acct { id: string; name: string; group: string; opening: number; kind: 'system' | 'party' | 'manual'; source: string; mobile?: string; city?: string; state?: string; gstin?: string }
export const CASH_ID = 'sys:cash';
export const BANK_ID = 'sys:bank';
export const partyAcctId = (id: string) => `p:${id}`;

export function accountList(db: DB): Acct[] {
  const out: Acct[] = [
    { id: CASH_ID, name: 'Cash', group: CASH_GROUP, opening: 0, kind: 'system', source: 'Built-in' },
    { id: BANK_ID, name: 'Bank Account', group: 'Bank Accounts (Banks)', opening: 0, kind: 'system', source: 'Built-in' },
  ];
  const party = (arr: { id: string; name: string; mobile?: string; city?: string; state?: string; gstin?: string }[], group: string, source: string) =>
    arr.forEach((p) => out.push({ id: partyAcctId(p.id), name: p.name, group, opening: 0, kind: 'party', source, mobile: p.mobile, city: p.city, state: p.state, gstin: p.gstin }));
  party(db.customers, 'Sundry Debtors', 'Customer');
  party(db.suppliers, 'Sundry Creditors', 'Supplier');
  party(db.jobWorkCompanies, 'Sundry Creditors', 'Job Work Company');
  party(db.brokers, 'Sundry Creditors', 'Broker');
  db.expenseCategories.forEach((c) => out.push({ id: `x:${c.id}`, name: c.name, group: 'Expense Account', opening: 0, kind: 'system', source: 'Expense Category' }));
  out.push({ id: 'x:none', name: 'General Expenses', group: 'Expense Account', opening: 0, kind: 'system', source: 'Built-in' });
  db.ledgerAccounts.forEach((a) => out.push({ id: a.id, name: a.name, group: a.group, opening: a.openingBalance || 0, kind: 'manual', source: 'Added here', mobile: a.mobile, city: a.city, state: a.state, gstin: a.gstin }));
  return out;
}
export const cashBankAccounts = (accts: Acct[]) => accts.filter((a) => isCashGroup(a.group) || isBankGroup(a.group));

/* ---------- Transactions (double entry lines) ---------- */
export interface TxnLine { accountId: string | null; label?: string; dr: number; cr: number; synth?: 'sales' | 'purchase' }
export interface Txn {
  id: string; date: string; no: string; label: string; narration: string; src: 'voucher' | 'bill' | 'payment' | 'expense'; srcId: string;
  voucherType?: VoucherType; lines: TxnLine[]; amount: number;
}
export const VOUCHER_LABEL: Record<VoucherType, string> = {
  bank_receipt: 'Bank Receipt', bank_payment: 'Bank Payment', cash_receipt: 'Cash Receipt', cash_payment: 'Cash Payment', contra: 'Contra Entry', journal: 'Journal Voucher',
};

export function buildTxns(db: DB): Txn[] {
  const out: Txn[] = [];
  const modeAcct = (modeId?: string) => (db.paymentModes.find((m) => m.id === modeId)?.kind === 'Bank' ? BANK_ID : CASH_ID);
  for (const d of buildLedger(db)) {
    const rec = d.direction === 'receivable';
    const sale = d.refType === 'sale' || d.refType === 'jobReceived';
    out.push({
      id: `bill:${d.key}`, date: d.date, no: d.no, label: d.label, narration: '', src: 'bill', srcId: d.refId, amount: d.total,
      lines: [
        { accountId: partyAcctId(d.partyId), dr: rec ? d.total : 0, cr: rec ? 0 : d.total },
        { accountId: null, label: sale ? 'Sales' : 'Purchases', dr: rec ? 0 : d.total, cr: rec ? d.total : 0, synth: sale ? 'sales' : 'purchase' },
      ],
    });
  }
  for (const p of db.payments) {
    const rec = p.direction === 'receipt';
    const m = modeAcct(p.modeId);
    out.push({
      id: `pay:${p.id}`, date: p.date, no: p.no, label: rec ? 'Receipt' : 'Payment', narration: p.remarks || '', src: 'payment', srcId: p.id, amount: p.amount,
      lines: [{ accountId: partyAcctId(p.partyId), dr: rec ? 0 : p.amount, cr: rec ? p.amount : 0 }, { accountId: m, dr: rec ? p.amount : 0, cr: rec ? 0 : p.amount }],
    });
  }
  for (const e of db.expenses) {
    out.push({
      id: `exp:${e.id}`, date: e.date, no: e.no, label: 'Expense', narration: e.remarks || e.paidTo || '', src: 'expense', srcId: e.id, amount: e.amount,
      lines: [{ accountId: e.categoryId ? `x:${e.categoryId}` : 'x:none', dr: e.amount, cr: 0 }, { accountId: modeAcct(e.modeId), dr: 0, cr: e.amount }],
    });
  }
  for (const v of db.vouchers) {
    let lines: TxnLine[];
    if (v.type === 'journal') {
      const side = v.primarySide || 'debit';
      lines = [{ accountId: v.fromId, dr: side === 'debit' ? v.amount : 0, cr: side === 'credit' ? v.amount : 0 },
        ...(v.lines || []).map((l) => ({ accountId: l.accountId, dr: side === 'credit' ? l.amount : 0, cr: side === 'debit' ? l.amount : 0 }))];
    } else lines = [{ accountId: v.toId, dr: v.amount, cr: 0 }, { accountId: v.fromId, dr: 0, cr: v.amount }];
    out.push({ id: `v:${v.id}`, date: v.date, no: v.no, label: VOUCHER_LABEL[v.type], narration: v.narration || '', src: 'voucher', srcId: v.id, voucherType: v.type, amount: v.amount, lines });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no));
}

export interface Entry { txn: Txn; date: string; debit: number; credit: number; particulars: string }
export function entriesFor(txns: Txn[], accounts: Acct[], accountId: string): Entry[] {
  const nameOf = (id: string | null, label?: string) => (id ? accounts.find((a) => a.id === id)?.name || 'Unknown' : label || '');
  const out: Entry[] = [];
  for (const t of txns) {
    for (const l of t.lines) {
      if (l.accountId !== accountId) continue;
      const others = t.lines.filter((x) => x !== l && (l.dr > 0 ? x.cr > 0 : x.dr > 0)).map((x) => nameOf(x.accountId, x.label));
      const rest = [...new Set(others)].join(', ');
      out.push({ txn: t, date: t.date, debit: l.dr, credit: l.cr, particulars: `${t.label} ${t.no}${rest ? ` · ${rest}` : ''}` });
    }
  }
  return out;
}

/* ---------- Financial year ---------- */
export interface FyRange { startYear: number; label: string; start: string; end: string }
export const fyRange = (y: number): FyRange => ({ startYear: y, start: `${y}-04-01`, end: `${y + 1}-03-31`, label: `01/04/${y} - 31/03/${y + 1}` });
export const fyStartYearOf = (d: string) => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 4 ? y : y - 1; };
export function listFys(txns: Txn[]): FyRange[] {
  const cur = fyStartYearOf(todayStr());
  const first = Math.min(cur, txns.length ? fyStartYearOf(txns[0].date) : cur);
  const out: FyRange[] = [];
  for (let y = cur; y >= first; y--) out.push(fyRange(y));
  return out;
}
let fyChoice: number | null = (() => { const v = getUiPref('fy'); return v ? +v : null; })();
const fyListeners = new Set<() => void>();
export function setFy(y: number) { fyChoice = y; setUiPref('fy', String(y)); fyListeners.forEach((l) => l()); }
export function useFy(txns: Txn[]): { fy: FyRange; fys: FyRange[]; setFy: (y: number) => void } {
  useSyncExternalStore((l) => { fyListeners.add(l); return () => fyListeners.delete(l); }, () => fyChoice);
  const fys = listFys(txns);
  const fy = fys.find((f) => f.startYear === fyChoice) || fys[0];
  return { fy, fys, setFy };
}

/* ---------- Balances ---------- */
export interface Bal { opening: number; dr: number; cr: number; closing: number }
const isNominal = (group: string) => { const n = GROUP_NATURE[group]; return n === 'income' || n === 'expense'; };

/** Signed balances (Dr positive). Carry-forward accounts open with everything before FY start; income/expense open at zero. */
export function balances(accts: Acct[], txns: Txn[], range?: FyRange): Map<string, Bal> {
  const m = new Map<string, Bal>();
  const acc = new Map<string, Acct>();
  for (const a of accts) { acc.set(a.id, a); m.set(a.id, { opening: isNominal(a.group) ? 0 : a.opening, dr: 0, cr: 0, closing: 0 }); }
  for (const t of txns) {
    if (range && t.date > range.end) continue;
    for (const l of t.lines) {
      const b = l.accountId ? m.get(l.accountId) : undefined; if (!b) continue;
      if (range && t.date < range.start) { if (!isNominal(acc.get(l.accountId!)!.group)) b.opening += l.dr - l.cr; }
      else { b.dr += l.dr; b.cr += l.cr; }
    }
  }
  m.forEach((b) => { b.opening = round2(b.opening); b.dr = round2(b.dr); b.cr = round2(b.cr); b.closing = round2(b.opening + b.dr - b.cr); });
  return m;
}
export const drCr = (n: number) => ({ abs: Math.abs(n), type: n < 0 ? 'Cr' : 'Dr' as 'Dr' | 'Cr' });

/** Trading figures from bills, which have no ledger account of their own. */
export function synth(txns: Txn[], from?: string, to?: string) {
  let sales = 0, purchase = 0;
  for (const t of txns) {
    if ((from && t.date < from) || (to && t.date > to)) continue;
    for (const l of t.lines) { if (l.synth === 'sales') sales += l.cr; if (l.synth === 'purchase') purchase += l.dr; }
  }
  return { sales: round2(sales), purchase: round2(purchase) };
}

/** Net profit of a period = income − expense accounts + sales − purchases. */
export function profitOf(accts: Acct[], txns: Txn[], from: string | undefined, to: string) {
  const grp = new Map(accts.map((a) => [a.id, a.group]));
  let inc = 0, exp = 0;
  for (const t of txns) {
    if ((from && t.date < from) || t.date > to) continue;
    for (const l of t.lines) {
      const n = l.accountId ? GROUP_NATURE[grp.get(l.accountId) || ''] : undefined;
      if (n === 'income') inc += l.cr - l.dr; else if (n === 'expense') exp += l.dr - l.cr;
    }
  }
  const s = synth(txns, from, to);
  return { sales: s.sales, purchase: s.purchase, income: round2(inc), expense: round2(exp), net: round2(inc - exp + s.sales - s.purchase) };
}
