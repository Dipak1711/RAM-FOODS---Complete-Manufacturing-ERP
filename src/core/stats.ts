import type { DB } from './types';
import { buildLedger, jwGivenTotals, jwReceivedTotals } from './ledger';
import { computeBalances } from './inventory';
import { kindOf, wasteProductIds } from './lookup';
import { monthKey, num, round2 } from './format';

export function computeStats(db: DB) {
  const waste = wasteProductIds(db);
  const ledger = buildLedger(db);
  const own = computeBalances(db.stockMovements.filter((m) => !m.external));
  let rawStock = 0, finStock = 0;
  const byProduct = new Map<string, number>(), byGodown = new Map<string, number>();
  for (const b of own.values()) {
    const k = kindOf(db, b.productId);
    if (k === 'raw') rawStock += b.available; else if (k === 'main' || k === 'flex' || k === 'other') finStock += b.available;
    byProduct.set(b.productId, (byProduct.get(b.productId) || 0) + b.available);
    byGodown.set(b.godownId, (byGodown.get(b.godownId) || 0) + b.available);
  }
  const done = db.batches.filter((b) => b.status === 'Completed');
  const finishedMade = done.reduce((s, b) => s + b.outputs.filter((o) => !waste.has(o.productId)).reduce((a, o) => a + o.qtyKg, 0), 0);
  const returns = db.salesReturns.reduce((s, r) => s + r.amount, 0);
  const pendingJW = db.jobWorkGiven.filter((j) => jwGivenTotals(j).pending > 0.0005).length + db.jobWorkReceived.filter((j) => jwReceivedTotals(j).pending > 0.0005).length;
  const pendingJWKg = db.jobWorkGiven.reduce((s, j) => s + Math.max(0, jwGivenTotals(j).pending), 0) + db.jobWorkReceived.reduce((s, j) => s + Math.max(0, jwReceivedTotals(j).pending), 0);
  const brokerage = db.brokerage.reduce((s, b) => s + b.amount, 0);
  const brokerPending = ledger.filter((d) => d.refType === 'brokerage').reduce((s, d) => s + Math.max(0, d.outstanding), 0);
  const months = (f: (m: string) => number) => f;
  void months;
  return {
    ledger, waste,
    rawPurchased: db.purchases.filter((p) => kindOf(db, p.productId) === 'raw').reduce((s, p) => s + p.qtyKg, 0),
    sentToYard: db.yardEntries.reduce((s, y) => s + y.qtySentKg, 0),
    processed: db.batches.reduce((s, b) => s + b.inputKg, 0),
    finishedMade, rawStock, finStock,
    purchaseValue: db.purchases.reduce((s, p) => s + p.finalCost, 0),
    salesValue: round2(db.salesInvoices.reduce((s, i) => s + i.total, 0) - returns),
    receivable: ledger.filter((d) => d.direction === 'receivable').reduce((s, d) => s + Math.max(0, d.outstanding), 0),
    payable: ledger.filter((d) => d.direction === 'payable').reduce((s, d) => s + Math.max(0, d.outstanding), 0),
    brokerage, brokerPending, pendingJW, pendingJWKg, byProduct, byGodown,
    monthly: (m: string) => ({
      purchase: db.purchases.filter((p) => monthKey(p.date) === m).reduce((s, p) => s + p.finalCost, 0),
      sales: db.salesInvoices.filter((i) => monthKey(i.date) === m).reduce((s, i) => s + i.total, 0),
      input: db.batches.filter((b) => monthKey(b.date) === m).reduce((s, b) => s + b.inputKg, 0),
      output: db.batches.filter((b) => b.status === 'Completed' && monthKey(b.date) === m).reduce((s, b) => s + b.outputs.reduce((a, o) => a + num(o.qtyKg), 0), 0),
    }),
  };
}
