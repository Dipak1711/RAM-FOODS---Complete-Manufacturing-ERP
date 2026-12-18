import { fail, getDB, nextNumber, remove, save, transaction } from './store';
import type { LedgerAccount, Voucher, VoucherType } from './types';
import { num, round2 } from './format';
import { accountList, isBankGroup, isCashGroup } from './acct';

export function saveLedgerAccount(a: { id?: string; name: string; group: string; openingBalance: number; mobile?: string; city?: string; state?: string; gstin?: string; remarks?: string }): LedgerAccount {
  const name = a.name.trim();
  if (!name) fail('Account name is required.');
  if (!a.group) fail('Select a group.');
  const all = accountList(getDB());
  if (all.some((x) => x.id !== a.id && x.name.trim().toLowerCase() === name.toLowerCase())) fail(`An account named "${name}" already exists.`);
  return save('ledgerAccounts', { ...a, name, openingBalance: round2(num(a.openingBalance)) });
}
export function deleteLedgerAccount(id: string) {
  const db = getDB();
  if (db.vouchers.some((v) => v.fromId === id || v.toId === id || (v.lines || []).some((l) => l.accountId === id))) fail('This account has vouchers posted against it. Delete those vouchers first.');
  remove('ledgerAccounts', id);
}

const KIND: Record<VoucherType, string> = { bank_receipt: 'bankReceipt', bank_payment: 'bankPayment', cash_receipt: 'cashReceipt', cash_payment: 'cashPayment', contra: 'contra', journal: 'journal' };

export interface VoucherInput { id?: string; type: VoucherType; date: string; fromId: string; toId: string; amount: number; narration?: string; reference?: string; chequeDate?: string; primarySide?: 'debit' | 'credit'; lines?: { accountId: string; amount: number }[] }

export function saveVoucher(v: VoucherInput): Voucher {
  return transaction(() => {
    const db = getDB();
    const accts = accountList(db);
    const find = (id: string) => accts.find((a) => a.id === id);
    const amount = round2(num(v.amount));
    if (!v.date) fail('Select a date.');
    if (!(amount > 0)) fail('Amount must be greater than zero.');
    const from = find(v.fromId);
    if (!from) fail('Select the first account.');
    let toId = v.toId;
    let lines = v.lines;
    if (v.type === 'journal') {
      lines = (v.lines || []).filter((l) => l.accountId && num(l.amount) > 0).map((l) => ({ accountId: l.accountId, amount: round2(num(l.amount)) }));
      if (!lines.length) fail('Add at least one account on the other side.');
      if (lines.some((l) => !find(l.accountId))) fail('A journal line has an unknown account.');
      if (lines.some((l) => l.accountId === v.fromId)) fail('The primary account cannot also be on the other side.');
      const t = round2(lines.reduce((s, l) => s + l.amount, 0));
      if (Math.abs(t - amount) > 0.005) fail(`Both sides must match: primary ₹${amount} vs lines ₹${t}.`);
      toId = '';
    } else {
      const to = find(v.toId);
      if (!to) fail('Select the second account.');
      if (v.fromId === v.toId) fail('The two accounts must be different.');
      const cb = (g: string) => (v.type.startsWith('cash') ? isCashGroup(g) : isBankGroup(g));
      if (v.type === 'bank_receipt' || v.type === 'cash_receipt') { if (!cb(to!.group)) fail(v.type === 'cash_receipt' ? 'Deposit To must be a Cash-in-Hand account.' : 'Deposit To must be a bank account.'); }
      if (v.type === 'bank_payment' || v.type === 'cash_payment') { if (!cb(from!.group)) fail(v.type === 'cash_payment' ? 'Paid From must be a Cash-in-Hand account.' : 'Paid From must be a bank account.'); }
      if (v.type === 'contra') {
        const ok = (g: string) => isCashGroup(g) || isBankGroup(g);
        if (!ok(from!.group) || !ok(to!.group)) fail('A contra entry moves money between cash and bank accounts only.');
      }
    }
    const existing = v.id ? db.vouchers.find((x) => x.id === v.id) : undefined;
    return save('vouchers', {
      id: v.id, no: existing?.no || nextNumber(KIND[v.type]), type: v.type, date: v.date, fromId: v.fromId, toId, amount,
      narration: v.narration?.trim() || undefined, reference: v.reference?.trim() || undefined, chequeDate: v.chequeDate || undefined,
      primarySide: v.type === 'journal' ? v.primarySide || 'debit' : undefined, lines: v.type === 'journal' ? lines : undefined,
    });
  });
}
export const deleteVoucher = (id: string) => remove('vouchers', id);
