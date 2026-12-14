import { useMemo, useState } from 'react';
import { useDB, peekNumber } from '../core/store';
import { DataTable, Column } from '../components/DataTable';
import { Badge, Card, Field, FormGrid, Input, MasterSelect, Modal, NumInput, PageHeader, ReadOnly, RowActions, Section, Select, SummaryRow, Textarea, confirmDelete } from '../components/ui';
import { FormModal } from '../components/FormModal';
import { DateRange, FilterSelect, inRange } from '../components/Filters';
import { batchSummary, toKg, yieldPct } from '../core/calc';
import { deleteBatch, saveBatch, rawRate } from '../core/services';
import { availableStock } from '../core/inventory';
import { fmtDate, inr, nf, num, pct, round2, round3, todayStr, uid } from '../core/format';
import { nm, wasteProductIds } from '../core/lookup';
import { useOpenNew } from '../components/Layout';
import { Icon } from '../components/Icon';
import { PALETTE } from '../components/Charts';
import { exportExcel, printHtml, reportHtml } from '../core/export';
import type { Batch, DB } from '../core/types';

export const batchStats = (db: DB, b: Batch) => batchSummary(b, wasteProductIds(db), rawRate(b.rawProductId, b.purchaseId));

function BatchForm({ record, onClose }: { record?: Batch; onClose: () => void }) {
  const db = useDB();
  const kgUnit = db.units.find((u) => u.toKg === 1)?.id || '';
  const [f, setF] = useState({
    date: record?.date || todayStr(), purchaseId: record?.purchaseId || '', rawProductId: record?.rawProductId || '', inputQty: (record?.inputKg ?? '') as string | number, unitId: kgUnit,
    departmentId: record?.departmentId || '', divisionId: record?.divisionId || '', location: record?.location || '', responsible: record?.responsible || '',
    godownId: record?.godownId || db.godowns[0]?.id || '', outputGodownId: record?.outputGodownId || db.godowns.find((g) => /finish/i.test(g.name))?.id || db.godowns[0]?.id || '',
    labour: (record?.labour ?? '') as string | number, processingExpenses: (record?.processingExpenses ?? '') as string | number, otherExpenses: (record?.otherExpenses ?? '') as string | number,
    status: (record?.status || 'Completed') as Batch['status'], remarks: record?.remarks || '',
  });
  const [outs, setOuts] = useState<{ id: string; productId: string; qty: string | number }[]>(() => record?.outputs.length ? record.outputs.map((o) => ({ id: o.id, productId: o.productId, qty: o.qtyKg })) : [{ id: uid(), productId: '', qty: '' }]);
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const factor = db.units.find((u) => u.id === f.unitId)?.toKg || 1;
  const inputKg = toKg(num(f.inputQty), factor);
  const waste = wasteProductIds(db);
  const rate = rawRate(f.rawProductId, f.purchaseId);
  const s = batchSummary({ inputKg, outputs: outs.map((o) => ({ id: o.id, productId: o.productId, qtyKg: num(o.qty) })), labour: num(f.labour), processingExpenses: num(f.processingExpenses), otherExpenses: num(f.otherExpenses) }, waste, rate);
  const avail = f.rawProductId && f.godownId ? availableStock(db, f.rawProductId, f.godownId, record ? { refType: 'batch', refId: record.id } : undefined) : null;
  const over = avail !== null && inputKg > avail + 0.0005;
  const rawProducts = db.products.filter((p) => db.categories.find((c) => c.id === p.categoryId)?.kind === 'raw');
  const outProducts = db.products.filter((p) => db.categories.find((c) => c.id === p.categoryId)?.kind !== 'raw');
  const rawCat = db.categories.find((c) => c.kind === 'raw')?.id;
  const setOut = (id: string, patch: Partial<(typeof outs)[number]>) => setOuts((o) => o.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const pickPurchase = (id: string) => { const p = db.purchases.find((x) => x.id === id); setF((x) => ({ ...x, purchaseId: id, rawProductId: p ? p.productId : x.rawProductId, godownId: p ? p.godownId : x.godownId })); };
  return (
    <FormModal title={record ? `Edit Batch ${record.no}` : 'New Processing Batch'} size="xl" onClose={onClose}
      onSubmit={() => { saveBatch({ id: record?.id, date: f.date, purchaseId: f.purchaseId, rawProductId: f.rawProductId, inputQty: num(f.inputQty), unitId: f.unitId, departmentId: f.departmentId, divisionId: f.divisionId, location: f.location, responsible: f.responsible, godownId: f.godownId, outputGodownId: f.outputGodownId, labour: num(f.labour), processingExpenses: num(f.processingExpenses), otherExpenses: num(f.otherExpenses), outputs: outs.map((o) => ({ id: o.id, productId: o.productId, qtyKg: num(o.qty) })).filter((o) => o.productId || o.qtyKg), status: f.status, remarks: f.remarks }); return f.status === 'Completed' ? 'Batch saved. Raw material used and finished stock added.' : 'Batch saved. Raw material has been deducted.'; }}>
      <Section title="Input material">
        <FormGrid cols={4}>
          <Field label="Batch No."><ReadOnly>{record?.no || peekNumber('batch')}</ReadOnly></Field>
          <Field label="Processing Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
          <Field label="Purchase Reference (optional)" span={2}><Select value={f.purchaseId} onChange={pickPurchase} options={db.purchases.map((p) => ({ value: p.id, label: `${p.no} · ${nm(db.suppliers, p.supplierId)} · ${nm(db.products, p.productId)} · ${nf(p.qtyKg)} KG` }))} placeholder="Not linked" /></Field>
          <Field label="Raw Material" required><MasterSelect master="products" value={f.rawProductId} onChange={set('rawProductId')} filter={(p) => rawProducts.some((r) => r.id === p.id)} defaults={{ categoryId: rawCat }} /></Field>
          <Field label="Input Quantity" required><NumInput value={f.inputQty} onChange={set('inputQty')} /></Field>
          <Field label="Unit"><MasterSelect master="units" value={f.unitId} onChange={set('unitId')} /></Field>
          <Field label="Take Raw Material From Godown" required><MasterSelect master="godowns" value={f.godownId} onChange={set('godownId')} /></Field>
        </FormGrid>
        {avail !== null && <p className={over ? 'form-error' : 'hint'}>{over ? <><Icon name="alert" size={16} /> Not enough stock. Available: {nf(avail, 3)} KG, needed: {nf(inputKg, 3)} KG.</> : <>Available in this godown: <b>{nf(avail, 3)} KG</b></>}</p>}
      </Section>
      <Section title="Processing details">
        <FormGrid cols={4}>
          <Field label="Processing Department"><MasterSelect master="departments" value={f.departmentId} onChange={set('departmentId')} /></Field>
          <Field label="Division"><MasterSelect master="divisions" value={f.divisionId} onChange={set('divisionId')} /></Field>
          <Field label="Processing Location"><Input value={f.location} onChange={set('location')} placeholder="Plant / shed" /></Field>
          <Field label="Responsible Person"><Input value={f.responsible} onChange={set('responsible')} /></Field>
        </FormGrid>
      </Section>
      <Section title="Output products (add as many rows as needed)">
        <div className="lines">
          <table><thead><tr><th style={{ width: '38%' }}>Output Product</th><th>Quantity (KG)</th><th>Yield %</th><th /></tr></thead>
            <tbody>{outs.map((o) => (
              <tr key={o.id}>
                <td><MasterSelect master="products" value={o.productId} onChange={(v) => setOut(o.id, { productId: v })} filter={(p) => outProducts.some((x) => x.id === p.id)} placeholder="Select product" defaults={{ categoryId: db.categories.find((c) => c.kind === 'main')?.id }} /></td>
                <td><NumInput value={o.qty} onChange={(v) => setOut(o.id, { qty: v })} /></td>
                <td style={{ paddingTop: 14 }}><b>{pct(yieldPct(num(o.qty), inputKg))}</b> {waste.has(o.productId) && <Badge tone="gray">Waste</Badge>}</td>
                <td><button className="icon-btn danger" disabled={outs.length === 1} onClick={() => setOuts((x) => x.filter((r) => r.id !== o.id))} title="Remove row"><Icon name="trash" size={16} /></button></td>
              </tr>))}
            </tbody></table>
          <div className="foot"><button className="btn btn-outline btn-sm" onClick={() => setOuts((x) => [...x, { id: uid(), productId: '', qty: '' }])}><Icon name="plus" size={15} />Add Output Row</button>
            <span>Total output: <b>{nf(s.totalOutput, 3)} KG</b> · Difference: <b className={s.difference < 0 ? 'neg' : ''}>{nf(s.difference, 3)} KG</b></span></div>
        </div>
        <FormGrid cols={4}>
          <Field label="Store Finished Products In Godown" required span={2}><MasterSelect master="godowns" value={f.outputGodownId} onChange={set('outputGodownId')} /></Field>
          <Field label="Batch Status"><Select value={f.status} onChange={(v) => set('status')(v as Batch['status'])} options={[{ value: 'Completed', label: 'Completed – add output to stock' }, { value: 'In Process', label: 'In Process – only deduct raw material' }]} placeholder="Select" /></Field>
        </FormGrid>
      </Section>
      <Section title="Expenses & result">
        <FormGrid cols={4}>
          <Field label="Labour Charges (₹)"><NumInput value={f.labour} onChange={set('labour')} /></Field>
          <Field label="Processing Expenses (₹)"><NumInput value={f.processingExpenses} onChange={set('processingExpenses')} /></Field>
          <Field label="Other Expenses (₹)"><NumInput value={f.otherExpenses} onChange={set('otherExpenses')} /></Field>
          <Field label="Total Production Expenses"><ReadOnly strong>{inr(s.expenses)}</ReadOnly></Field>
          <Field label="Raw Material Cost" hint={`Avg purchase rate ${inr(rate)} / KG`}><ReadOnly>{inr(s.rawCost)}</ReadOnly></Field>
          <Field label="Cost per KG (finished)"><ReadOnly strong>{inr(s.costPerKg)}</ReadOnly></Field>
          <Field label="Good Output Yield"><ReadOnly strong>{pct(s.goodYield)}</ReadOnly></Field>
          <Field label="Total Input"><ReadOnly>{nf(inputKg, 3)} KG</ReadOnly></Field>
          <Field label="Remarks" span={4}><Textarea value={f.remarks} onChange={set('remarks')} /></Field>
        </FormGrid>
      </Section>
    </FormModal>
  );
}

export function BatchDetail({ b, onClose }: { b: Batch; onClose: () => void }) {
  const db = useDB();
  const s = batchStats(db, b);
  return (
    <Modal title={`Batch ${b.no}`} size="lg" onClose={onClose} footer={<button className="btn btn-primary" onClick={onClose}>Close</button>}>
      <div className="detail-grid">
        <div><span>Date</span><b>{fmtDate(b.date)}</b></div><div><span>Raw material</span><b>{nm(db.products, b.rawProductId)}</b></div><div><span>Status</span><Badge>{b.status}</Badge></div>
        <div><span>Department / Division</span><b>{nm(db.departments, b.departmentId)} / {nm(db.divisions, b.divisionId)}</b></div><div><span>Location</span><b>{b.location || '—'}</b></div><div><span>Responsible</span><b>{b.responsible || '—'}</b></div>
        <div><span>Raw material from</span><b>{nm(db.godowns, b.godownId)}</b></div><div><span>Finished stock in</span><b>{nm(db.godowns, b.outputGodownId)}</b></div><div><span>Purchase</span><b>{db.purchases.find((p) => p.id === b.purchaseId)?.no || '—'}</b></div>
      </div>
      <div className="yield-bar">{b.outputs.map((o, i) => <div key={o.id} style={{ width: `${yieldPct(o.qtyKg, b.inputKg)}%`, background: PALETTE[i % PALETTE.length] }} title={nm(db.products, o.productId)}>{yieldPct(o.qtyKg, b.inputKg) > 6 ? pct(yieldPct(o.qtyKg, b.inputKg)) : ''}</div>)}</div>
      <table className="table"><thead><tr><th>Output Product</th><th className="t-right">Quantity</th><th className="t-right">Yield %</th></tr></thead>
        <tbody>{b.outputs.map((o) => <tr key={o.id}><td>{nm(db.products, o.productId)}</td><td className="t-right">{nf(o.qtyKg, 3)} KG</td><td className="t-right">{pct(yieldPct(o.qtyKg, b.inputKg))}</td></tr>)}</tbody>
        <tfoot><tr><td>Total Output</td><td className="t-right">{nf(s.totalOutput, 3)} KG</td><td className="t-right">{pct(yieldPct(s.totalOutput, b.inputKg))}</td></tr><tr><td>Processing Difference (Input − Output)</td><td className="t-right">{nf(s.difference, 3)} KG</td><td className="t-right">{pct(yieldPct(s.difference, b.inputKg))}</td></tr></tfoot></table>
      <div style={{ height: 14 }} />
      <SummaryRow items={[{ label: 'Input', value: `${nf(b.inputKg, 3)} KG` }, { label: 'Labour', value: inr(b.labour), tone: 'blue' }, { label: 'Processing + Other', value: inr(b.processingExpenses + b.otherExpenses), tone: 'blue' }, { label: 'Total Expenses', value: inr(s.expenses), tone: 'orange' }, { label: 'Cost per KG', value: inr(s.costPerKg), tone: 'orange' }]} />
    </Modal>
  );
}

export function Batches() {
  const db = useDB();
  const [form, setForm] = useState<Batch | null | undefined>(undefined);
  const [view, setView] = useState<Batch | null>(null);
  const [range, setRange] = useState({ from: '', to: '' });
  const [prod, setProd] = useState('');
  useOpenNew(() => setForm(null));
  const rows = db.batches.filter((b) => inRange(b.date, range) && (!prod || b.rawProductId === prod)).sort((a, b) => b.date.localeCompare(a.date));
  const st = rows.map((b) => batchStats(db, b));
  const cols: Column<Batch>[] = [
    { header: 'Batch No.', text: (b) => b.no, render: (b) => <b>{b.no}</b> }, { header: 'Date', text: (b) => b.date, render: (b) => fmtDate(b.date) },
    { header: 'Raw Material', text: (b) => nm(db.products, b.rawProductId) }, { header: 'Dept / Division', text: (b) => `${nm(db.departments, b.departmentId)} / ${nm(db.divisions, b.divisionId)}` },
    { header: 'Input', align: 'right', text: (b) => b.inputKg, render: (b) => `${nf(b.inputKg, 3)} KG` },
    { header: 'Output', align: 'right', text: (b) => batchStats(db, b).totalOutput, render: (b) => `${nf(batchStats(db, b).totalOutput, 3)} KG` },
    { header: 'Good Yield', align: 'right', text: (b) => batchStats(db, b).goodYield, render: (b) => pct(batchStats(db, b).goodYield) },
    { header: 'Cost / KG', align: 'right', text: (b) => batchStats(db, b).costPerKg, render: (b) => inr(batchStats(db, b).costPerKg) },
    { header: 'Status', text: (b) => b.status, render: (b) => <Badge>{b.status}</Badge> },
    { header: '', noExport: true, noSort: true, render: (b) => <RowActions onView={() => setView(b)} onEdit={() => setForm(b)} onDelete={() => confirmDelete(b.no, () => deleteBatch(b.id), 'Raw material will be returned to stock and finished products removed.')} /> },
  ];
  return (
    <>
      <PageHeader title="Processing Batches" subtitle="Record each processing run: input onions, output products, expenses. Stock updates automatically." actions={<button className="btn btn-primary" onClick={() => setForm(null)}><Icon name="plus" size={16} />New Batch</button>} />
      <SummaryRow items={[{ label: 'Batches', value: rows.length }, { label: 'Total Input', value: `${nf(rows.reduce((s, b) => s + b.inputKg, 0), 0)} KG` }, { label: 'Total Output', value: `${nf(st.reduce((s, x) => s + x.totalOutput, 0), 0)} KG`, tone: 'blue' }, { label: 'Total Expenses', value: inr(st.reduce((s, x) => s + x.expenses, 0), 0), tone: 'orange' }]} />
      <DataTable rows={rows} columns={cols} exportName="Processing Batches" title="Processing Batches" onRowClick={setView}
        filters={<><DateRange value={range} onChange={setRange} /><FilterSelect label="Raw Material" value={prod} onChange={setProd} options={db.products.filter((p) => db.categories.find((c) => c.id === p.categoryId)?.kind === 'raw').map((p) => ({ value: p.id, label: p.name }))} /></>}
        emptyTitle="No processing batches yet" emptyText="Create a batch to record raw onions used and the products produced." emptyAction={<button className="btn btn-primary" onClick={() => setForm(null)}>New Batch</button>} />
      {form !== undefined && <BatchForm record={form || undefined} onClose={() => setForm(undefined)} />}
      {view && <BatchDetail b={view} onClose={() => setView(null)} />}
    </>
  );
}

export function ProductionReports() {
  const db = useDB();
  const [range, setRange] = useState({ from: '', to: '' });
  const [prod, setProd] = useState('');
  const batches = db.batches.filter((b) => b.status === 'Completed' && inRange(b.date, range) && (!prod || b.outputs.some((o) => o.productId === prod)));
  const input = batches.reduce((s, b) => s + b.inputKg, 0);
  const byProduct = useMemo(() => {
    const m = new Map<string, { id: string; name: string; qty: number; batches: number }>();
    batches.forEach((b) => b.outputs.forEach((o) => { const x = m.get(o.productId) || { id: o.productId, name: nm(db.products, o.productId), qty: 0, batches: 0 }; x.qty += o.qtyKg; x.batches++; m.set(o.productId, x); }));
    return [...m.values()].sort((a, b) => b.qty - a.qty);
  }, [batches, db.products]);
  const totalOut = byProduct.reduce((s, x) => s + x.qty, 0);
  const cols: Column<(typeof byProduct)[number]>[] = [
    { header: 'Product', text: (x) => x.name }, { header: 'Batches', align: 'right', text: (x) => x.batches },
    { header: 'Total Produced', align: 'right', text: (x) => round3(x.qty), render: (x) => `${nf(x.qty, 3)} KG` },
    { header: 'Overall Yield % (of input)', align: 'right', text: (x) => yieldPct(x.qty, input), render: (x) => pct(yieldPct(x.qty, input)) },
  ];
  const yRows = batches.map((b) => { const s = batchStats(db, b); return [b.no, fmtDate(b.date), nm(db.products, b.rawProductId), round3(b.inputKg), ...byProduct.map((p) => yieldPct(b.outputs.filter((o) => o.productId === p.id).reduce((a, o) => a + o.qtyKg, 0), b.inputKg)), s.difference, s.costPerKg] as (string | number)[]; });
  const yCols = [{ header: 'Batch' }, { header: 'Date' }, { header: 'Raw Material' }, { header: 'Input KG', num: true }, ...byProduct.map((p) => ({ header: `${p.name} %`, num: true })), { header: 'Difference KG', num: true }, { header: 'Cost / KG', num: true }];
  return (
    <>
      <PageHeader title="Production Reports" subtitle="Product-wise production and yield from completed batches." actions={<>
        <button className="btn btn-ghost" onClick={() => exportExcel('Production-Yield', 'Production Yield Report', yCols, yRows)}><Icon name="download" size={16} />Excel</button>
        <button className="btn btn-ghost" onClick={() => printHtml(reportHtml('Production Yield Report', `${batches.length} batches`, yCols, yRows))}><Icon name="print" size={16} />PDF</button></>} />
      <div className="filters"><DateRange value={range} onChange={setRange} /><FilterSelect label="Product" value={prod} onChange={setProd} options={db.products.map((p) => ({ value: p.id, label: p.name }))} /></div>
      <SummaryRow items={[{ label: 'Completed Batches', value: batches.length }, { label: 'Total Input', value: `${nf(input, 0)} KG` }, { label: 'Total Output', value: `${nf(totalOut, 0)} KG`, tone: 'blue' }, { label: 'Overall Recovery', value: pct(yieldPct(totalOut, input)), tone: 'orange' }]} />
      <Card title="Product-wise Production Summary" pad={false}>
        <DataTable rows={byProduct} columns={cols} search={false} emptyTitle="No production data" emptyText="Completed processing batches will appear here." />
      </Card>
      <Card title="Batch-wise Yield %" pad={false}>
        {batches.length === 0 ? <div className="empty"><p>No completed batches in this period.</p></div> : (
          <div className="table-wrap"><table className="table"><thead><tr>{yCols.map((c, i) => <th key={i} className={c.num ? 't-right' : ''}>{c.header}</th>)}</tr></thead>
            <tbody>{yRows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={yCols[j].num ? 't-right' : ''}>{typeof v === 'number' ? nf(v, 2) : v}</td>)}</tr>)}</tbody></table></div>)}
      </Card>
    </>
  );
}
export { round2 };
