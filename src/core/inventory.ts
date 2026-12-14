import type { DB, StockMovement } from './types';
import { round3 } from './format';

export interface Balance {
  productId: string; godownId: string;
  opening: number; in: number; out: number; available: number; last: string;
}
export const bkey = (p: string, g: string) => `${p}|${g}`;

/** One consistent stock formula: Available = Opening + Stock In − Stock Out */
export function computeBalances(movs: StockMovement[]): Map<string, Balance> {
  const map = new Map<string, Balance>();
  for (const m of movs) {
    const k = bkey(m.productId, m.godownId);
    let b = map.get(k);
    if (!b) { b = { productId: m.productId, godownId: m.godownId, opening: 0, in: 0, out: 0, available: 0, last: '' }; map.set(k, b); }
    if (m.reason === 'opening') b.opening += m.qtyKg;
    else if (m.direction === 'IN') b.in += m.qtyKg;
    else b.out += m.qtyKg;
    if (m.updatedAt > b.last) b.last = m.updatedAt;
  }
  for (const b of map.values()) {
    b.opening = round3(b.opening); b.in = round3(b.in); b.out = round3(b.out);
    b.available = round3(b.opening + b.in - b.out);
  }
  return map;
}

export function availableStock(db: DB, productId: string, godownId?: string, excludeRef?: { refType: string; refId: string }): number {
  let s = 0;
  for (const m of db.stockMovements) {
    if (m.productId !== productId) continue;
    if (godownId && m.godownId !== godownId) continue;
    if (excludeRef && m.refType === excludeRef.refType && m.refId === excludeRef.refId) continue;
    s += m.direction === 'IN' ? m.qtyKg : -m.qtyKg;
  }
  return round3(s);
}

export function reservedStock(db: DB): Map<string, number> {
  const map = new Map<string, number>();
  for (const o of db.salesOrders) {
    if (o.status !== 'Open') continue;
    for (const l of o.lines) {
      const k = bkey(l.productId, l.godownId);
      map.set(k, (map.get(k) || 0) + l.qtyKg);
    }
  }
  return map;
}

export function findNegative(before: DB, after: DB): { productId: string; godownId: string; short: number } | null {
  const b0 = computeBalances(before.stockMovements);
  const b1 = computeBalances(after.stockMovements);
  for (const [k, b] of b1) {
    if (b.available < -0.0005) {
      const prev = b0.get(k)?.available ?? 0;
      if (b.available < prev - 0.0005) return { productId: b.productId, godownId: b.godownId, short: round3(-b.available) };
    }
  }
  return null;
}
