import { useDB } from '../core/store';
import { Icon } from './Icon';
import { MasterSelect, NumInput } from './ui';
import { availableStock } from '../core/inventory';
import { inr, nf, num, uid } from '../core/format';
import { toKg } from '../core/calc';
import type { SaleLine } from '../core/types';

export interface LineState { id: string; productId: string; godownId: string; qty: string | number; unitId: string; rate: string | number }
export const newLine = (unitId: string, godownId = ''): LineState => ({ id: uid(), productId: '', godownId, qty: '', unitId, rate: '' });
export const linesFrom = (lines: SaleLine[], unitId: string): LineState[] => lines.map((l) => ({ id: l.id, productId: l.productId, godownId: l.godownId, qty: l.qtyKg, unitId, rate: l.rate }));

export function LineEditor({ lines, onChange, checkStock = true, excludeRef }: { lines: LineState[]; onChange: (l: LineState[]) => void; checkStock?: boolean; excludeRef?: { refType: string; refId: string } }) {
  const db = useDB();
  const units = db.units; const kgUnit = units.find((u) => u.toKg === 1)?.id || '';
  const finished = db.products.filter((p) => db.categories.find((c) => c.id === p.categoryId)?.kind !== 'waste');
  const upd = (id: string, patch: Partial<LineState>) => onChange(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  return (
    <div className="lines">
      <table>
        <thead><tr><th style={{ width: '26%' }}>Product</th><th style={{ width: '20%' }}>Godown</th><th>Quantity</th><th style={{ width: 110 }}>Unit</th><th>Rate / KG (₹)</th><th className="t-right">Amount</th><th /></tr></thead>
        <tbody>
          {lines.map((l) => {
            const kg = toKg(num(l.qty), units.find((u) => u.id === l.unitId)?.toKg || 1);
            const av = checkStock && l.productId && l.godownId ? availableStock(db, l.productId, l.godownId, excludeRef) : null;
            const short = av !== null && kg > av + 0.0005;
            return (
              <tr key={l.id}>
                <td><MasterSelect master="products" value={l.productId} onChange={(v) => upd(l.id, { productId: v })} filter={(p) => finished.some((x) => x.id === p.id)} defaults={{ categoryId: db.categories.find((c) => c.kind === 'main')?.id }} /></td>
                <td><MasterSelect master="godowns" value={l.godownId} onChange={(v) => upd(l.id, { godownId: v })} /></td>
                <td><NumInput value={l.qty} onChange={(v) => upd(l.id, { qty: v })} />{av !== null && <small className={short ? 'err' : 'hint'}>{short ? `Only ${nf(av, 2)} KG in stock` : `In stock: ${nf(av, 2)} KG`}</small>}</td>
                <td><select className="input" value={l.unitId} onChange={(e) => upd(l.id, { unitId: e.target.value })}>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></td>
                <td><NumInput value={l.rate} onChange={(v) => upd(l.id, { rate: v })} /></td>
                <td className="t-right" style={{ paddingTop: 14 }}><b>{inr(kg * num(l.rate))}</b></td>
                <td><button className="icon-btn danger" disabled={lines.length === 1} onClick={() => onChange(lines.filter((x) => x.id !== l.id))} title="Remove"><Icon name="trash" size={16} /></button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="foot"><button className="btn btn-outline btn-sm" onClick={() => onChange([...lines, newLine(kgUnit, lines[lines.length - 1]?.godownId || '')])}><Icon name="plus" size={15} />Add Product</button></div>
    </div>
  );
}
