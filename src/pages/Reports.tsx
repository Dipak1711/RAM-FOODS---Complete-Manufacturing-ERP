import { useMemo, useState } from 'react';
import { useDB } from '../core/store';
import { DataTable, Column } from '../components/DataTable';
import { PageHeader, SummaryRow } from '../components/ui';
import { DateRange, FilterSelect, inRange } from '../components/Filters';
import { Icon } from '../components/Icon';
import { buildLedger, jwGivenStatus, jwGivenTotals, jwReceivedStatus, jwReceivedTotals, refLabels } from '../core/ledger';
import { computeBalances } from '../core/inventory';
import { batchStats } from './Production';
import { nm, catName, wasteProductIds } from '../core/lookup';
import { fmtDate, round2, round3, yieldPctSafe } from './reportUtil';
import { reasonLabel } from './Inventory';
import type { DB } from '../core/types';

type Cell = string | number;
interface Filters { from: string; to: string; product: string; party: string; godown: string }
interface Result { cols: { header: string; num?: boolean }[]; rows: Cell[][]; totals?: Cell[]; note?: string }
interface Def { id: string; title: string; use: ('date' | 'product' | 'party' | 'godown')[]; build: (db: DB, f: Filters) => Result }

const sum = (rows: Cell[][], i: number) => round2(rows.reduce((s, r) => s + (Number(r[i]) || 0), 0));
const mk = (cols: Result['cols'], rows: Cell[][], totalCols: number[] = [], label = 0): Result => ({ cols, rows, totals: totalCols.length ? cols.map((_, i) => (i === label ? 'Total' : totalCols.includes(i) ? sum(rows, i) : '')) : undefined });
const N = (header: string) => ({ header, num: true });

const REPORTS: Def[] = [
  { id: 'purchase', title: 'Purchase Report', use: ['date', 'product', 'party', 'godown'], build: (db, f) => {
    const l = new Map(buildLedger(db).filter((d) => d.refType === 'purchase').map((d) => [d.refId, d]));
    const rows = db.purchases.filter((p) => inRange(p.date, f) && (!f.product || p.productId === f.product) && (!f.party || p.supplierId === f.party || p.brokerId === f.party) && (!f.godown || p.godownId === f.godown)).sort((a, b) => a.date.localeCompare(b.date))
      .map((p) => [p.no, fmtDate(p.date), nm(db.suppliers, p.supplierId), nm(db.products, p.productId), round3(p.qtyKg), p.rate, p.total, p.brokerageAmount, p.finalCost, l.get(p.id)?.paid || 0, Math.max(0, l.get(p.id)?.outstanding || 0)] as Cell[]);
    return mk([{ header: 'Purchase No.' }, { header: 'Date' }, { header: 'Supplier' }, { header: 'Product' }, N('Qty (KG)'), N('Rate'), N('Supplier Amount'), N('Brokerage'), N('Final Cost'), N('Paid'), N('Balance')], rows, [4, 6, 7, 8, 9, 10]);
  } },
  { id: 'yard', title: 'Marketing Yard Report', use: ['date', 'product', 'party'], build: (db, f) => {
    const rows = db.yardEntries.filter((y) => inRange(y.date, f) && (!f.product || y.productId === f.product) && (!f.party || y.supplierId === f.party)).sort((a, b) => a.date.localeCompare(b.date))
      .map((y) => { const c = db.cheques.find((x) => x.id === y.chequeId); return [y.no, fmtDate(y.date), nm(db.suppliers, y.supplierId), y.yardName, y.vehicleNo || '', round3(y.qtySentKg), y.qtyReceivedKg === undefined ? 'Pending' : round3(y.qtyReceivedKg), y.qtyReceivedKg === undefined ? 0 : round3(y.qtySentKg - y.qtyReceivedKg), c ? `${c.chequeNo} (${c.status})` : '', c?.amount || 0] as Cell[]; });
    return mk([{ header: 'Entry No.' }, { header: 'Date' }, { header: 'Supplier' }, { header: 'Yard' }, { header: 'Vehicle' }, N('Sent KG'), N('Received KG'), N('Difference KG'), { header: 'Cheque' }, N('Cheque Amount')], rows, [5, 7, 9]);
  } },
  { id: 'processing', title: 'Onion Processing Report', use: ['date', 'product', 'godown'], build: (db, f) => {
    const rows = db.batches.filter((b) => inRange(b.date, f) && (!f.product || b.rawProductId === f.product) && (!f.godown || b.godownId === f.godown)).sort((a, b) => a.date.localeCompare(b.date))
      .map((b) => { const s = batchStats(db, b); return [b.no, fmtDate(b.date), nm(db.products, b.rawProductId), nm(db.departments, b.departmentId), nm(db.divisions, b.divisionId), round3(b.inputKg), s.totalOutput, s.difference, s.expenses, s.costPerKg, b.status] as Cell[]; });
    return mk([{ header: 'Batch' }, { header: 'Date' }, { header: 'Raw Material' }, { header: 'Department' }, { header: 'Division' }, N('Input KG'), N('Output KG'), N('Difference KG'), N('Expenses'), N('Cost / KG'), { header: 'Status' }], rows, [5, 6, 7, 8]);
  } },
  { id: 'yield', title: 'Production Yield Report', use: ['date', 'product'], build: (db, f) => {
    const rows: Cell[][] = [];
    db.batches.filter((b) => b.status === 'Completed' && inRange(b.date, f)).sort((a, b) => a.date.localeCompare(b.date)).forEach((b) => b.outputs.filter((o) => !f.product || o.productId === f.product).forEach((o) => rows.push([b.no, fmtDate(b.date), nm(db.products, b.rawProductId), round3(b.inputKg), nm(db.products, o.productId), round3(o.qtyKg), yieldPctSafe(o.qtyKg, b.inputKg)])));
    return mk([{ header: 'Batch' }, { header: 'Date' }, { header: 'Raw Material' }, N('Input KG'), { header: 'Output Product' }, N('Output KG'), N('Yield %')], rows, [5]);
  } },
  { id: 'stock', title: 'Product Stock Report', use: ['product', 'godown'], build: (db, f) => {
    const m = new Map<string, { o: number; i: number; u: number; a: number }>();
    for (const b of computeBalances(db.stockMovements).values()) { if ((f.godown && b.godownId !== f.godown) || (f.product && b.productId !== f.product)) continue; const x = m.get(b.productId) || { o: 0, i: 0, u: 0, a: 0 }; x.o += b.opening; x.i += b.in; x.u += b.out; x.a += b.available; m.set(b.productId, x); }
    const rows = [...m.entries()].map(([id, x]) => [nm(db.products, id), catName(db, id), round3(x.o), round3(x.i), round3(x.u), round3(x.a)] as Cell[]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    return mk([{ header: 'Product' }, { header: 'Category' }, N('Opening KG'), N('Stock In KG'), N('Stock Out KG'), N('Available KG')], rows, [2, 3, 4, 5]);
  } },
  { id: 'godown', title: 'Godown Stock Report', use: ['product', 'godown'], build: (db, f) => {
    const rows = [...computeBalances(db.stockMovements).values()].filter((b) => (!f.godown || b.godownId === f.godown) && (!f.product || b.productId === f.product) && Math.abs(b.available) > 0.0005)
      .map((b) => [nm(db.godowns, b.godownId), nm(db.products, b.productId), catName(db, b.productId), round3(b.available)] as Cell[]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    return mk([{ header: 'Godown' }, { header: 'Product' }, { header: 'Category' }, N('Available KG')], rows, [3]);
  } },
  { id: 'movement', title: 'Stock Movement Report', use: ['date', 'product', 'godown'], build: (db, f) => {
    const rows = db.stockMovements.filter((m) => inRange(m.date, f) && (!f.product || m.productId === f.product) && (!f.godown || m.godownId === f.godown)).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
      .map((m) => [fmtDate(m.date), reasonLabel(m.reason), m.refNo, nm(db.products, m.productId), nm(db.godowns, m.godownId), m.direction === 'IN' ? round3(m.qtyKg) : 0, m.direction === 'OUT' ? round3(m.qtyKg) : 0] as Cell[]);
    return mk([{ header: 'Date' }, { header: 'Transaction' }, { header: 'Reference' }, { header: 'Product' }, { header: 'Godown' }, N('In KG'), N('Out KG')], rows, [5, 6]);
  } },
  { id: 'broker', title: 'Broker Commission Report', use: ['date', 'party'], build: (db, f) => {
    const l = new Map(buildLedger(db).filter((d) => d.refType === 'brokerage').map((d) => [d.refId, d]));
    const rows = db.brokerage.filter((b) => inRange(b.date, f) && (!f.party || b.brokerId === f.party)).sort((a, b) => a.date.localeCompare(b.date))
      .map((b) => [b.no, fmtDate(b.date), nm(db.brokers, b.brokerId), db.purchases.find((p) => p.id === b.purchaseId)?.no || '', round3(b.qtyKg), b.basicAmount, b.type === 'percent' ? `${b.rate}%` : b.type === 'perKg' ? `₹${b.rate}/KG` : 'Fixed', b.amount, l.get(b.id)?.paid || 0, Math.max(0, l.get(b.id)?.outstanding || 0)] as Cell[]);
    return mk([{ header: 'No.' }, { header: 'Date' }, { header: 'Broker' }, { header: 'Purchase' }, N('Qty KG'), N('Purchase Value'), { header: 'Rate' }, N('Commission'), N('Paid'), N('Pending')], rows, [4, 5, 7, 8, 9]);
  } },
  { id: 'sales', title: 'Sales Report', use: ['date', 'product', 'party', 'godown'], build: (db, f) => {
    const rows: Cell[][] = [];
    db.salesInvoices.filter((s) => inRange(s.date, f) && (!f.party || s.customerId === f.party)).sort((a, b) => a.date.localeCompare(b.date)).forEach((s) => s.lines.filter((l) => (!f.product || l.productId === f.product) && (!f.godown || l.godownId === f.godown)).forEach((l) => rows.push([s.no, fmtDate(s.date), nm(db.customers, s.customerId), nm(db.products, l.productId), nm(db.godowns, l.godownId), round3(l.qtyKg), l.rate, l.amount])));
    return mk([{ header: 'Invoice' }, { header: 'Date' }, { header: 'Customer' }, { header: 'Product' }, { header: 'Godown' }, N('Qty KG'), N('Rate'), N('Amount')], rows, [5, 7]);
  } },
  { id: 'jwgiven', title: 'Job Work Given Report', use: ['date', 'product', 'party', 'godown'], build: (db, f) => {
    const rows = db.jobWorkGiven.filter((j) => inRange(j.date, f) && (!f.product || j.productId === f.product) && (!f.party || j.companyId === f.party) && (!f.godown || j.godownId === f.godown)).sort((a, b) => a.date.localeCompare(b.date))
      .map((j) => { const t = jwGivenTotals(j); return [j.no, fmtDate(j.date), nm(db.jobWorkCompanies, j.companyId), j.description, round3(j.sentKg), t.received, t.rejected, t.pending, t.charges, jwGivenStatus(j)] as Cell[]; });
    return mk([{ header: 'Job No.' }, { header: 'Date' }, { header: 'Company' }, { header: 'Work' }, N('Sent KG'), N('Received KG'), N('Rejected KG'), N('Pending KG'), N('Charges'), { header: 'Status' }], rows, [4, 5, 6, 7, 8]);
  } },
  { id: 'jwreceived', title: 'Job Work Received Report', use: ['date', 'product', 'party', 'godown'], build: (db, f) => {
    const rows = db.jobWorkReceived.filter((j) => inRange(j.date, f) && (!f.product || j.productId === f.product) && (!f.party || j.clientId === f.party) && (!f.godown || j.godownId === f.godown)).sort((a, b) => a.date.localeCompare(b.date))
      .map((j) => { const t = jwReceivedTotals(j); return [j.no, fmtDate(j.date), nm(db.jobWorkCompanies, j.clientId), nm(db.products, j.productId), round3(j.receivedKg), j.completedKg, t.delivered, t.pending, t.charges, jwReceivedStatus(j)] as Cell[]; });
    return mk([{ header: 'Job No.' }, { header: 'Date' }, { header: 'Client' }, { header: 'Product' }, N('Received KG'), N('Completed KG'), N('Delivered KG'), N('Pending KG'), N('Charges'), { header: 'Status' }], rows, [4, 5, 6, 7, 8]);
  } },
  { id: 'custout', title: 'Customer Outstanding', use: ['date', 'party'], build: (db, f) => {
    const rows = buildLedger(db).filter((d) => d.direction === 'receivable' && d.outstanding > 0.005 && inRange(d.date, f) && (!f.party || d.partyId === f.party)).sort((a, b) => a.partyName.localeCompare(b.partyName) || a.date.localeCompare(b.date))
      .map((d) => [d.partyName, d.label, d.no, fmtDate(d.date), d.total, d.paid, d.outstanding] as Cell[]);
    return mk([{ header: 'Customer / Client' }, { header: 'Type' }, { header: 'Document' }, { header: 'Date' }, N('Bill Amount'), N('Received'), N('Outstanding')], rows, [4, 5, 6]);
  } },
  { id: 'suppout', title: 'Supplier Outstanding', use: ['date', 'party'], build: (db, f) => {
    const rows = buildLedger(db).filter((d) => d.direction === 'payable' && d.outstanding > 0.005 && inRange(d.date, f) && (!f.party || d.partyId === f.party)).sort((a, b) => a.partyName.localeCompare(b.partyName) || a.date.localeCompare(b.date))
      .map((d) => [d.partyName, d.label, d.no, fmtDate(d.date), d.total, d.paid, d.outstanding] as Cell[]);
    return mk([{ header: 'Supplier / Party' }, { header: 'Type' }, { header: 'Document' }, { header: 'Date' }, N('Bill Amount'), N('Paid'), N('Outstanding')], rows, [4, 5, 6]);
  } },
  { id: 'payments', title: 'Payment Report', use: ['date', 'party'], build: (db, f) => {
    const L = buildLedger(db);
    const rows = db.payments.filter((p) => inRange(p.date, f) && (!f.party || p.partyId === f.party)).sort((a, b) => a.date.localeCompare(b.date))
      .map((p) => { const d = L.find((x) => x.refType === p.refType && x.refId === p.refId); return [p.no, fmtDate(p.date), p.direction === 'receipt' ? 'Received' : 'Paid', d?.partyName || '', `${refLabels[p.refType]} ${d?.no || ''}`, nm(db.paymentModes, p.modeId), p.reference || '', p.direction === 'receipt' ? p.amount : 0, p.direction === 'payment' ? p.amount : 0] as Cell[]; });
    return mk([{ header: 'No.' }, { header: 'Date' }, { header: 'Type' }, { header: 'Party' }, { header: 'Against' }, { header: 'Mode' }, { header: 'Reference' }, N('Received'), N('Paid')], rows, [7, 8]);
  } },
  { id: 'expense', title: 'Expense Report', use: ['date'], build: (db, f) => {
    const rows = db.expenses.filter((e) => inRange(e.date, f)).sort((a, b) => a.date.localeCompare(b.date)).map((e) => [e.no, fmtDate(e.date), nm(db.expenseCategories, e.categoryId), e.paidTo || '', nm(db.paymentModes, e.modeId), e.remarks || '', e.amount] as Cell[]);
    return mk([{ header: 'No.' }, { header: 'Date' }, { header: 'Type' }, { header: 'Paid To' }, { header: 'Mode' }, { header: 'Remarks' }, N('Amount')], rows, [6]);
  } },
  { id: 'profit', title: 'Product Profitability Report', use: ['date', 'product'], build: (db, f) => {
    const waste = wasteProductIds(db);
    const cost = new Map<string, { q: number; c: number }>();
    db.batches.filter((b) => b.status === 'Completed').forEach((b) => { const s = batchStats(db, b); b.outputs.filter((o) => !waste.has(o.productId)).forEach((o) => { const x = cost.get(o.productId) || { q: 0, c: 0 }; x.q += o.qtyKg; x.c += o.qtyKg * s.costPerKg; cost.set(o.productId, x); }); });
    const buy = new Map<string, { q: number; c: number }>();
    db.purchases.forEach((p) => { const x = buy.get(p.productId) || { q: 0, c: 0 }; x.q += p.qtyKg; x.c += p.finalCost; buy.set(p.productId, x); });
    const sold = new Map<string, { q: number; v: number }>();
    db.salesInvoices.filter((s) => inRange(s.date, f)).forEach((s) => { const k = s.subtotal > 0 ? 1 - s.discount / s.subtotal : 1; s.lines.forEach((l) => { const x = sold.get(l.productId) || { q: 0, v: 0 }; x.q += l.qtyKg; x.v += l.amount * k; sold.set(l.productId, x); }); });
    const rows = [...sold.entries()].filter(([id]) => !f.product || id === f.product).map(([id, s]) => {
      const c = cost.get(id), b = buy.get(id); const unit = c && c.q ? c.c / c.q : b && b.q ? b.c / b.q : 0;
      const totalCost = unit * s.q; const profit = s.v - totalCost;
      return [nm(db.products, id), round3(s.q), round2(s.v), round2(s.q ? s.v / s.q : 0), round2(unit), round2(totalCost), round2(profit), s.v ? round2((profit / s.v) * 100) : 0] as Cell[];
    }).sort((a, b) => Number(b[6]) - Number(a[6]));
    const r = mk([{ header: 'Product' }, N('Qty Sold KG'), N('Sales Value'), N('Avg Rate / KG'), N('Cost / KG'), N('Total Cost'), N('Profit'), N('Margin %')], rows, [1, 2, 5, 6]);
    if (r.totals) r.totals[7] = r.totals[2] ? round2((Number(r.totals[6]) / Number(r.totals[2])) * 100) : 0;
    r.note = 'Cost per KG uses average production cost (raw material + expenses) for finished products, or average purchase cost for purchased goods. Sales value is after discount, before tax.';
    return r;
  } },
];

export default function Reports() {
  const db = useDB();
  const [id, setId] = useState('purchase');
  const [f, setF] = useState<Filters>({ from: '', to: '', product: '', party: '', godown: '' });
  const def = REPORTS.find((r) => r.id === id)!;
  const res = useMemo(() => def.build(db, f), [def, db, f]);
  const parties = useMemo(() => [...db.suppliers.map((p) => ({ value: p.id, label: `${p.name} (Supplier)` })), ...db.customers.map((p) => ({ value: p.id, label: `${p.name} (Customer)` })), ...db.brokers.map((p) => ({ value: p.id, label: `${p.name} (Broker)` })), ...db.jobWorkCompanies.map((p) => ({ value: p.id, label: `${p.name} (Company)` }))], [db]);
  const rows = res.rows.map((cells, i) => ({ id: String(i), cells }));
  const cols: Column<(typeof rows)[number]>[] = res.cols.map((c, i) => ({ header: c.header, align: c.num ? 'right' : undefined, text: (r) => r.cells[i], render: (r) => typeof r.cells[i] === 'number' ? (r.cells[i] as number).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : String(r.cells[i]) }));
  return (
    <>
      <PageHeader title="Reports" subtitle="Choose a report, apply filters, then export to Excel or PDF. All figures come from your saved records." />
      <div className="report-list">{REPORTS.map((r) => <button key={r.id} className={`report-pill ${r.id === id ? 'active' : ''}`} onClick={() => setId(r.id)}><Icon name="file" size={17} />{r.title}</button>)}</div>
      <div className="filters">
        {def.use.includes('date') && <DateRange value={f} onChange={(v) => setF({ ...f, ...v })} />}
        {def.use.includes('product') && <FilterSelect label="Product" value={f.product} onChange={(v) => setF({ ...f, product: v })} options={db.products.map((p) => ({ value: p.id, label: p.name }))} />}
        {def.use.includes('party') && <FilterSelect label="Party" value={f.party} onChange={(v) => setF({ ...f, party: v })} options={parties} />}
        {def.use.includes('godown') && <FilterSelect label="Godown" value={f.godown} onChange={(v) => setF({ ...f, godown: v })} options={db.godowns.map((g) => ({ value: g.id, label: g.name }))} />}
        <button className="btn btn-ghost btn-sm" onClick={() => setF({ from: '', to: '', product: '', party: '', godown: '' })}>Clear filters</button>
      </div>
      <SummaryRow items={[{ label: def.title, value: `${rows.length} rows` }]} />
      {res.note && <div className="info-box">{res.note}</div>}
      <DataTable rows={rows} columns={cols} exportName={def.title.replace(/\s+/g, '-')} title={def.title} pageSize={50} exportTotals={res.totals ? () => res.totals! : undefined}
        footer={res.totals ? () => <tr>{res.totals!.map((v, i) => <td key={i} className={res.cols[i].num ? 't-right' : ''}>{typeof v === 'number' ? v.toLocaleString('en-IN', { maximumFractionDigits: 2 }) : v}</td>)}</tr> : undefined}
        emptyTitle="No data for this report" emptyText="Try changing the filters, or record some transactions first." />
    </>
  );
}
