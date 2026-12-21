import { useMemo, useState } from 'react';
import { useDB, peekNumber } from '../core/store';
import { DataTable, Column } from '../components/DataTable';
import { Badge, Card, Field, FormGrid, Input, MasterSelect, Modal, NumInput, PageHeader, ReadOnly, RowActions, Select, Stat, SummaryRow, Tabs, Textarea, confirmDelete } from '../components/ui';
import { FormModal } from '../components/FormModal';
import { DateRange, FilterSelect, inRange } from '../components/Filters';
import { availableStock, bkey, computeBalances, reservedStock, Balance } from '../core/inventory';
import { deleteAdjustment, deleteMaster, deleteTransfer, saveAdjustment, saveTransfer } from '../core/services';
import { fmtDate, fmtDateTime, nf, num, pct, todayStr } from '../core/format';
import { catName, nm } from '../core/lookup';
import { Icon } from '../components/Icon';
import { useOpenNew } from '../components/Layout';
import { MASTERS } from '../core/masterdefs';
import { MasterForm } from './MasterManager';
import { toKg } from '../core/calc';
import type { Godown, StockMovement, StockTransfer } from '../core/types';

const REASONS: Record<string, string> = {
  opening: 'Opening Stock', 'adjustment-in': 'Adjustment (+)', 'adjustment-out': 'Adjustment (−)', purchase: 'Purchase Inward', 'yard-out': 'Sent to Yard', 'yard-in': 'Received from Yard',
  'production-in': 'Production Output', 'production-use': 'Used in Production', sale: 'Sales Outward', 'sale-return': 'Sales Return', 'jobwork-out': 'Job Work Outward', 'jobwork-in': 'Job Work Inward',
  'jobwork-material-in': 'Client Material Received', 'jobwork-delivery': 'Client Work Delivered', 'transfer-out': 'Transfer Out', 'transfer-in': 'Transfer In',
};
export const reasonLabel = (r: string) => REASONS[r] || r;

type StockTab = 'raw' | 'finished' | 'waste';
const STOCK_TABS: [StockTab, string][] = [['raw', 'Raw Material'], ['finished', 'Finished Goods'], ['waste', 'Waste / Rejected']];

export function StockOverview() {
  const db = useDB();
  const [godown, setGodown] = useState(''); const [cat, setCat] = useState(''); const [prod, setProd] = useState('');
  const [tab, setTab] = useState<StockTab>('raw');
  const [adj, setAdj] = useState(false);
  const [hist, setHist] = useState<Balance | null>(null);
  const reserved = useMemo(() => reservedStock(db), [db]);
  const balances = useMemo(() => [...computeBalances(db.stockMovements).values()], [db.stockMovements]);
  const tabOfCat = (categoryId?: string): StockTab => { const k = db.categories.find((c) => c.id === categoryId)?.kind; return k === 'raw' || k === 'waste' ? k : 'finished'; };
  const tabOf = (productId: string) => tabOfCat(db.products.find((p) => p.id === productId)?.categoryId);
  const tabName = STOCK_TABS.find((t) => t[0] === tab)![1];
  const rows = balances.filter((b) => tabOf(b.productId) === tab && (!godown || b.godownId === godown) && (!prod || b.productId === prod) && (!cat || db.products.find((p) => p.id === b.productId)?.categoryId === cat)).map((b) => ({ ...b, id: bkey(b.productId, b.godownId) }));
  const own = db.stockMovements.filter((m) => !m.external);
  const bal = (kinds: string[]) => [...computeBalances(own).values()].filter((b) => kinds.includes(db.categories.find((c) => c.id === db.products.find((p) => p.id === b.productId)?.categoryId)?.kind || '')).reduce((s, b) => s + b.available, 0);
  const cols: Column<(typeof rows)[number]>[] = [
    { header: 'Product', text: (b) => nm(db.products, b.productId), render: (b) => <><b>{nm(db.products, b.productId)}</b><span className="cell-sub">{catName(db, b.productId)}</span></> },
    { header: 'Godown', text: (b) => nm(db.godowns, b.godownId) },
    { header: 'Opening', align: 'right', text: (b) => b.opening, render: (b) => nf(b.opening, 3) },
    { header: 'Stock In', align: 'right', text: (b) => b.in, render: (b) => <span className="pos">{nf(b.in, 3)}</span> },
    { header: 'Stock Out', align: 'right', text: (b) => b.out, render: (b) => nf(b.out, 3) },
    { header: 'Available (KG)', align: 'right', text: (b) => b.available, render: (b) => <b className={b.available < 0 ? 'neg' : ''}>{nf(b.available, 3)}</b> },
    { header: 'Reserved', align: 'right', text: (b) => reserved.get(bkey(b.productId, b.godownId)) || 0, render: (b) => nf(reserved.get(bkey(b.productId, b.godownId)) || 0, 3) },
    { header: 'Last Updated', text: (b) => b.last, render: (b) => fmtDateTime(b.last) },
    { header: '', noExport: true, noSort: true, render: (b) => <RowActions onView={() => setHist(b)} /> },
  ];
  return (
    <>
      <PageHeader title="Stock Overview" subtitle="Available Stock = Opening Stock + Stock In − Stock Out. All figures in KG." actions={<button className="btn btn-primary" onClick={() => setAdj(true)}><Icon name="plus" size={16} />Opening Stock / Adjustment</button>} />
      <div className="stat-grid">
        <Stat label="Raw Material Stock" value={`${nf(bal(['raw']), 0)} KG`} icon="leaf" />
        <Stat label="Finished Product Stock" value={`${nf(bal(['main', 'flex', 'other']), 0)} KG`} icon="box" tone="orange" />
        <Stat label="Waste / Rejected" value={`${nf(bal(['waste']), 0)} KG`} icon="trash" tone="red" />
        <Stat label="Godowns" value={db.godowns.length} icon="yard" tone="blue" />
      </div>
      <div className="page-tabs" role="tablist">{STOCK_TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => { setTab(k); setCat(''); setProd(''); }}>{label}<span>{balances.filter((b) => tabOf(b.productId) === k).length}</span></button>)}</div>
      <DataTable key={tab} rows={rows} columns={cols} exportName={`${tabName} Stock`} title={`${tabName} Stock`} pageSize={50}
        exportTotals={(r) => cols.filter((c) => !c.noExport && c.text).map((c, i) => (i === 0 ? 'Total' : c.header === 'Available (KG)' ? Math.round(r.reduce((s, b) => s + b.available, 0) * 1000) / 1000 : ''))}
        filters={<><FilterSelect label="Godown" value={godown} onChange={setGodown} options={db.godowns.map((g) => ({ value: g.id, label: g.name }))} /><FilterSelect label="Category" value={cat} onChange={setCat} options={db.categories.filter((c) => tabOfCat(c.id) === tab).map((c) => ({ value: c.id, label: c.name }))} /><FilterSelect label="Product" value={prod} onChange={setProd} options={db.products.filter((p) => tabOf(p.id) === tab).map((p) => ({ value: p.id, label: p.name }))} /></>}
        emptyTitle="No stock recorded yet" emptyText="Stock appears here after purchases, production or an opening stock entry." emptyAction={<button className="btn btn-primary" onClick={() => setAdj(true)}>Add Opening Stock</button>}
        footer={(r) => <tr><td colSpan={5}>Total</td><td className="t-right">{nf(r.reduce((s, b) => s + b.available, 0), 3)}</td><td colSpan={3} /></tr>} />
      {adj && <AdjustmentForm onClose={() => setAdj(false)} />}
      {hist && <MovementList title={`${nm(db.products, hist.productId)} · ${nm(db.godowns, hist.godownId)}`} productId={hist.productId} godownId={hist.godownId} onClose={() => setHist(null)} />}
    </>
  );
}

function MovementList({ title, productId, godownId, onClose }: { title: string; productId: string; godownId: string; onClose: () => void }) {
  const db = useDB();
  const rows = db.stockMovements.filter((m) => m.productId === productId && m.godownId === godownId).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  let run = 0;
  return (
    <Modal title={`Stock history – ${title}`} size="lg" onClose={onClose} footer={<button className="btn btn-primary" onClick={onClose}>Close</button>}>
      <table className="table"><thead><tr><th>Date</th><th>Transaction</th><th>Reference</th><th className="t-right">In</th><th className="t-right">Out</th><th className="t-right">Balance</th></tr></thead>
        <tbody>{rows.map((m) => { run += m.direction === 'IN' ? m.qtyKg : -m.qtyKg; return <tr key={m.id}><td>{fmtDate(m.date)}</td><td>{reasonLabel(m.reason)}</td><td>{m.refNo}</td><td className="t-right">{m.direction === 'IN' ? nf(m.qtyKg, 3) : ''}</td><td className="t-right">{m.direction === 'OUT' ? nf(m.qtyKg, 3) : ''}</td><td className="t-right"><b>{nf(run, 3)}</b></td></tr>; })}</tbody></table>
    </Modal>
  );
}

function AdjustmentForm({ onClose }: { onClose: () => void }) {
  const db = useDB();
  const [f, setF] = useState({ date: todayStr(), productId: '', godownId: db.godowns[0]?.id || '', kind: 'opening', qty: '' as string | number, remarks: '' });
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const cur = f.productId && f.godownId ? availableStock(db, f.productId, f.godownId) : null;
  return (
    <FormModal title="Opening Stock / Stock Adjustment" size="md" onClose={onClose} onSubmit={() => { saveAdjustment({ date: f.date, productId: f.productId, godownId: f.godownId, kind: f.kind as any, qtyKg: num(f.qty), remarks: f.remarks }); return 'Stock updated.'; }}>
      <FormGrid cols={2}>
        <Field label="What do you want to do?" required><Select value={f.kind} onChange={set('kind')} placeholder="Select" options={[{ value: 'opening', label: 'Add opening stock' }, { value: 'increase', label: 'Increase stock (correction)' }, { value: 'decrease', label: 'Decrease stock (damage / loss)' }]} /></Field>
        <Field label="Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
        <Field label="Product" required><MasterSelect master="products" value={f.productId} onChange={set('productId')} defaults={{ categoryId: db.categories[0]?.id }} /></Field>
        <Field label="Godown" required><MasterSelect master="godowns" value={f.godownId} onChange={set('godownId')} /></Field>
        <Field label="Quantity (KG)" required hint={cur !== null ? `Current stock: ${nf(cur, 3)} KG` : undefined}><NumInput value={f.qty} onChange={set('qty')} /></Field>
        <Field label="Reason / Remarks"><Input value={f.remarks} onChange={set('remarks')} /></Field>
      </FormGrid>
    </FormModal>
  );
}

export function Movements() {
  const db = useDB();
  const [range, setRange] = useState({ from: '', to: '' });
  const [prod, setProd] = useState(''); const [godown, setGodown] = useState(''); const [reason, setReason] = useState('');
  const rows = db.stockMovements.filter((m) => inRange(m.date, range) && (!prod || m.productId === prod) && (!godown || m.godownId === godown) && (!reason || m.reason === reason)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const cols: Column<StockMovement>[] = [
    { header: 'Date', text: (m) => m.date, render: (m) => fmtDate(m.date) }, { header: 'Transaction', text: (m) => reasonLabel(m.reason), render: (m) => <>{reasonLabel(m.reason)}{m.external && <span className="cell-sub">Client material</span>}</> },
    { header: 'Reference', text: (m) => m.refNo }, { header: 'Product', text: (m) => nm(db.products, m.productId) }, { header: 'Godown', text: (m) => nm(db.godowns, m.godownId) },
    { header: 'In (KG)', align: 'right', text: (m) => (m.direction === 'IN' ? m.qtyKg : 0), render: (m) => m.direction === 'IN' ? <span className="pos">{nf(m.qtyKg, 3)}</span> : '' },
    { header: 'Out (KG)', align: 'right', text: (m) => (m.direction === 'OUT' ? m.qtyKg : 0), render: (m) => m.direction === 'OUT' ? <span className="neg">{nf(m.qtyKg, 3)}</span> : '' },
    { header: 'Remarks', text: (m) => m.remarks || '' },
    { header: '', noExport: true, noSort: true, render: (m) => m.refType === 'adjustment' ? <RowActions onDelete={() => confirmDelete('this stock entry', () => deleteAdjustment(m.id))} /> : null },
  ];
  return (
    <>
      <PageHeader title="Stock Movements" subtitle="Complete stock ledger. Every purchase, production, sale, transfer and job work creates an entry here automatically." />
      <DataTable rows={rows} columns={cols} exportName="Stock Movements" title="Stock Movement Report" pageSize={50}
        filters={<><DateRange value={range} onChange={setRange} /><FilterSelect label="Product" value={prod} onChange={setProd} options={db.products.map((p) => ({ value: p.id, label: p.name }))} /><FilterSelect label="Godown" value={godown} onChange={setGodown} options={db.godowns.map((g) => ({ value: g.id, label: g.name }))} /><FilterSelect label="Type" value={reason} onChange={setReason} options={Object.entries(REASONS).map(([value, label]) => ({ value, label }))} /></>}
        emptyTitle="No stock movements yet" emptyText="Stock movements will be recorded automatically as you work." />
    </>
  );
}

function TransferForm({ record, onClose }: { record?: StockTransfer; onClose: () => void }) {
  const db = useDB();
  const kgUnit = db.units.find((u) => u.toKg === 1)?.id || '';
  const [f, setF] = useState({ date: record?.date || todayStr(), productId: record?.productId || '', fromGodownId: record?.fromGodownId || '', toGodownId: record?.toGodownId || '', qty: (record?.qtyKg ?? '') as string | number, unitId: kgUnit, remarks: record?.remarks || '' });
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const avail = f.productId && f.fromGodownId ? availableStock(db, f.productId, f.fromGodownId, record ? { refType: 'transfer', refId: record.id } : undefined) : null;
  const kg = toKg(num(f.qty), db.units.find((u) => u.id === f.unitId)?.toKg || 1);
  return (
    <FormModal title={record ? `Edit Transfer ${record.no}` : 'New Stock Transfer'} size="md" onClose={onClose} onSubmit={() => { saveTransfer({ id: record?.id, date: f.date, productId: f.productId, fromGodownId: f.fromGodownId, toGodownId: f.toGodownId, qty: num(f.qty), unitId: f.unitId, remarks: f.remarks }); return 'Stock transferred.'; }}>
      <FormGrid cols={2}>
        <Field label="Transfer No."><ReadOnly>{record?.no || peekNumber('transfer')}</ReadOnly></Field>
        <Field label="Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
        <Field label="Product" required span={2}><MasterSelect master="products" value={f.productId} onChange={set('productId')} defaults={{ categoryId: db.categories[0]?.id }} /></Field>
        <Field label="From Godown" required><MasterSelect master="godowns" value={f.fromGodownId} onChange={set('fromGodownId')} /></Field>
        <Field label="To Godown" required><MasterSelect master="godowns" value={f.toGodownId} onChange={set('toGodownId')} /></Field>
        <Field label="Quantity" required hint={avail !== null ? `Available in "from" godown: ${nf(avail, 3)} KG` : undefined}><NumInput value={f.qty} onChange={set('qty')} /></Field>
        <Field label="Unit"><MasterSelect master="units" value={f.unitId} onChange={set('unitId')} /></Field>
        <Field label="Remarks" span={2}><Textarea value={f.remarks} onChange={set('remarks')} /></Field>
      </FormGrid>
      {avail !== null && kg > avail + 0.0005 && <div className="form-error"><Icon name="alert" size={16} />Not enough stock in the "from" godown.</div>}
    </FormModal>
  );
}

export function Transfers() {
  const db = useDB();
  const [form, setForm] = useState<StockTransfer | null | undefined>(undefined);
  useOpenNew(() => setForm(null));
  const rows = [...db.stockTransfers].sort((a, b) => b.date.localeCompare(a.date));
  const cols: Column<StockTransfer>[] = [
    { header: 'Transfer No.', text: (t) => t.no, render: (t) => <b>{t.no}</b> }, { header: 'Date', text: (t) => t.date, render: (t) => fmtDate(t.date) }, { header: 'Product', text: (t) => nm(db.products, t.productId) },
    { header: 'From', text: (t) => nm(db.godowns, t.fromGodownId) }, { header: 'To', text: (t) => nm(db.godowns, t.toGodownId) },
    { header: 'Quantity', align: 'right', text: (t) => t.qtyKg, render: (t) => `${nf(t.qtyKg, 3)} KG` }, { header: 'Remarks', text: (t) => t.remarks || '' },
    { header: '', noExport: true, noSort: true, render: (t) => <RowActions onEdit={() => setForm(t)} onDelete={() => confirmDelete(t.no, () => deleteTransfer(t.id))} /> },
  ];
  return (
    <>
      <PageHeader title="Stock Transfer" subtitle="Move stock from one godown to another." actions={<button className="btn btn-primary" onClick={() => setForm(null)}><Icon name="plus" size={16} />New Transfer</button>} />
      <DataTable rows={rows} columns={cols} exportName="Stock Transfers" title="Stock Transfers" onRowClick={setForm} emptyTitle="No transfers yet" emptyText="Transfer stock between godowns when you move goods." emptyAction={<button className="btn btn-primary" onClick={() => setForm(null)}>New Transfer</button>} />
      {form !== undefined && <TransferForm record={form || undefined} onClose={() => setForm(undefined)} />}
    </>
  );
}

export function Godowns() {
  const db = useDB();
  const [form, setForm] = useState<Godown | null | undefined>(undefined);
  const [view, setView] = useState<Godown | null>(null);
  useOpenNew(() => setForm(null));
  const balances = useMemo(() => [...computeBalances(db.stockMovements).values()], [db.stockMovements]);
  const total = (g: Godown) => balances.filter((b) => b.godownId === g.id).reduce((s, b) => s + b.available, 0);
  const cols: Column<Godown>[] = [
    { header: 'Godown', text: (g) => g.name, render: (g) => <b>{g.name}</b> }, { header: 'Location', text: (g) => g.location || '—' }, { header: 'Manager', text: (g) => g.manager || '—' },
    { header: 'Capacity', align: 'right', text: (g) => g.capacityKg || 0, render: (g) => g.capacityKg ? `${nf(g.capacityKg, 0)} KG` : '—' },
    { header: 'Current Stock', align: 'right', text: (g) => total(g), render: (g) => <b>{nf(total(g), 2)} KG</b> },
    { header: 'Used', align: 'right', text: (g) => (g.capacityKg ? total(g) / g.capacityKg : 0), render: (g) => g.capacityKg ? <Badge tone={total(g) / g.capacityKg > 0.9 ? 'red' : total(g) / g.capacityKg > 0.7 ? 'orange' : 'green'}>{pct((total(g) / g.capacityKg) * 100)}</Badge> : '—' },
    { header: '', noExport: true, noSort: true, render: (g) => <RowActions onView={() => setView(g)} onEdit={() => setForm(g)} onDelete={() => confirmDelete(g.name, () => deleteMaster('godowns', g.id))} /> },
  ];
  const vb = view ? balances.filter((b) => b.godownId === view.id && Math.abs(b.available) > 0.0005) : [];
  return (
    <>
      <PageHeader title="Godown Management" subtitle="Create godowns, assign managers and see what is stored in each." actions={<button className="btn btn-primary" onClick={() => setForm(null)}><Icon name="plus" size={16} />Add Godown</button>} />
      <DataTable rows={db.godowns} columns={cols} exportName="Godowns" title="Godowns" onRowClick={setView} emptyTitle="No godowns yet" emptyText="Add a godown to start storing stock." />
      {form !== undefined && <MasterForm def={MASTERS.godowns} record={form || undefined} onClose={() => setForm(undefined)} />}
      {view && (
        <Modal title={view.name} size="md" onClose={() => setView(null)} footer={<button className="btn btn-primary" onClick={() => setView(null)}>Close</button>}>
          <div className="detail-grid"><div><span>Location</span><b>{view.location || '—'}</b></div><div><span>Manager</span><b>{view.manager || '—'}</b></div><div><span>Capacity</span><b>{view.capacityKg ? `${nf(view.capacityKg, 0)} KG` : 'Not set'}</b></div></div>
          <h4 style={{ margin: '4px 0 8px' }}>Stock in this godown</h4>
          {vb.length ? <table className="table"><thead><tr><th>Product</th><th>Category</th><th className="t-right">Available</th></tr></thead><tbody>{vb.map((b) => <tr key={b.productId}><td>{nm(db.products, b.productId)}</td><td>{catName(db, b.productId)}</td><td className="t-right"><b>{nf(b.available, 3)} KG</b></td></tr>)}</tbody></table> : <p className="muted">No stock in this godown.</p>}
        </Modal>
      )}
    </>
  );
}
export { Card, Tabs, SummaryRow, Select };
