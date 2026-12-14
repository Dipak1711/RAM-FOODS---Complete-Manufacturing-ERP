import type { DB, PayRefType } from './types';
import { round2, round3, num } from './format';
import { statusOf } from './calc';

export interface LedgerDoc {
  key: string; refType: PayRefType; refId: string; no: string; date: string;
  partyId: string; partyName: string; direction: 'receivable' | 'payable';
  label: string; total: number; paid: number; outstanding: number; status: 'Unpaid' | 'Partial' | 'Paid';
}

export const refLabels: Record<PayRefType, string> = {
  purchase: 'Purchase', brokerage: 'Brokerage', jobGiven: 'Job Work Given', sale: 'Sales Invoice', jobReceived: 'Job Work Received',
};

export function jwGivenTotals(j: DB['jobWorkGiven'][number]) {
  const received = round3(j.receipts.reduce((s, r) => s + num(r.qtyKg), 0));
  const rejected = round3(j.receipts.reduce((s, r) => s + num(r.rejectedKg), 0));
  const pending = round3(j.sentKg - received - rejected);
  return { received, rejected, pending, charges: round2(received * j.rate), expected: round2(j.sentKg * j.rate) };
}
export function jwGivenStatus(j: DB['jobWorkGiven'][number]): 'Sent' | 'In Progress' | 'Completed' {
  const t = jwGivenTotals(j);
  if (t.pending <= 0.0005) return 'Completed';
  return t.received + t.rejected > 0 ? 'In Progress' : 'Sent';
}
export function jwReceivedTotals(j: DB['jobWorkReceived'][number]) {
  const delivered = round3(j.deliveries.reduce((s, d) => s + num(d.qtyKg), 0));
  return {
    delivered, pending: round3(j.receivedKg - delivered), toDeliver: round3(j.completedKg - delivered),
    charges: round2(j.completedKg * j.rate),
  };
}
export function jwReceivedStatus(j: DB['jobWorkReceived'][number]): 'Received' | 'In Process' | 'Ready to Deliver' | 'Completed' {
  const t = jwReceivedTotals(j);
  if (t.pending <= 0.0005 && j.receivedKg > 0) return 'Completed';
  if (t.toDeliver > 0.0005) return 'Ready to Deliver';
  return j.completedKg > 0 ? 'In Process' : 'Received';
}

export function buildLedger(db: DB): LedgerDoc[] {
  const paidMap = new Map<string, number>();
  for (const p of db.payments) {
    const k = `${p.refType}:${p.refId}`;
    paidMap.set(k, round2((paidMap.get(k) || 0) + p.amount));
  }
  const name = (arr: { id: string; name: string }[], id: string) => arr.find((x) => x.id === id)?.name || 'Unknown';
  const docs: LedgerDoc[] = [];
  const push = (d: Omit<LedgerDoc, 'key' | 'paid' | 'outstanding' | 'status'>) => {
    const paid = paidMap.get(`${d.refType}:${d.refId}`) || 0;
    docs.push({ ...d, key: `${d.refType}:${d.refId}`, paid, outstanding: round2(d.total - paid), status: statusOf(d.total, paid) });
  };
  for (const p of db.purchases) push({ refType: 'purchase', refId: p.id, no: p.no, date: p.date, partyId: p.supplierId, partyName: name(db.suppliers, p.supplierId), direction: 'payable', label: 'Purchase', total: p.total });
  for (const b of db.brokerage) push({ refType: 'brokerage', refId: b.id, no: b.no, date: b.date, partyId: b.brokerId, partyName: name(db.brokers, b.brokerId), direction: 'payable', label: 'Brokerage', total: b.amount });
  for (const j of db.jobWorkGiven) { const t = jwGivenTotals(j); if (t.charges > 0) push({ refType: 'jobGiven', refId: j.id, no: j.no, date: j.date, partyId: j.companyId, partyName: name(db.jobWorkCompanies, j.companyId), direction: 'payable', label: 'Job Work Charges', total: t.charges }); }
  const returned = new Map<string, number>();
  for (const r of db.salesReturns) returned.set(r.invoiceId, (returned.get(r.invoiceId) || 0) + r.amount);
  for (const s of db.salesInvoices) push({ refType: 'sale', refId: s.id, no: s.no, date: s.date, partyId: s.customerId, partyName: name(db.customers, s.customerId), direction: 'receivable', label: 'Sales Invoice', total: round2(s.total - (returned.get(s.id) || 0)) });
  for (const j of db.jobWorkReceived) { const t = jwReceivedTotals(j); if (t.charges > 0) push({ refType: 'jobReceived', refId: j.id, no: j.no, date: j.date, partyId: j.clientId, partyName: name(db.jobWorkCompanies, j.clientId), direction: 'receivable', label: 'Job Work Invoice', total: t.charges }); }
  return docs;
}
