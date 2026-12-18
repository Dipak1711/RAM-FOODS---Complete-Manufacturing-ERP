import { useMemo, useState } from 'react';
import { useDB, useSettings, peekNumber } from '../core/store';
import { useDraft } from '../core/draft';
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
  const settings = useSettings();
  const kgUnit = db.units.find((u) => u.toKg === 1)?.id || '';
  const bagDefault = (pid?: string) => db.products.find((p) => p.id === pid)?.defaultBagWeightKg || settings.bag.defaultWeightKg || '';
  // a new batch is kept as a draft, so nothing typed is lost if the browser tab is reloaded or switched
  const draftKey = record ? null : 'batch-new';
  const [f, setF, clearF] = useDraft(draftKey, () => ({
    date: record?.date || todayStr(), rawProductId: record?.rawProductId || '',
    bags: (record?.bags ?? '') as string | number, bagWeight: (record?.bagWeightKg ?? bagDefault(record?.rawProductId)) as string | number, inputQty: (record?.inputKg ?? '') as string | number,
    departmentId: record?.departmentId || '', divisionId: record?.divisionId || '', location: record?.location || '', responsible: record?.responsible || '',
    godownId: record?.godownId || db.godowns[0]?.id || '', outputGodownId: record?.outputGodownId || db.godowns.find((g) => /finish/i.test(g.name))?.id || db.godowns[0]?.id || '',
    labour: (record?.labour ?? '') as string | number, fuelCost: (record?.fuelCost ?? '') as string | number, electricityCost: (record?.electricityCost ?? '') as string | number,
    maintenanceCost: (record?.maintenanceCost ?? '') as string | number, otherExpenses: (record?.otherExpenses ?? '') as string | number,
    status: (record?.status || 'Completed') as Batch['status'], remarks: record?.remarks || '',
  }));
  const [outs, setOuts, clearO] = useDraft<{ id: string; productId: string; qty: string | number }[]>(draftKey && 'batch-new-outs', () => record?.outputs.length ? record.outputs.map((o) => ({ id: o.id, productId: o.productId, qty: o.qtyKg })) : [{ id: uid(), productId: '', qty: '' }]);
  const close = () => { clearF(); clearO(); onClose(); };
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const inputKg = round3(num(f.inputQty));
  const waste = wasteProductIds(db);
  const rate = rawRate(f.rawProductId, record?.purchaseId);
  const s = batchSummary({ inputKg, outputs: outs.map((o) => ({ id: o.id, productId: o.productId, qtyKg: num(o.qty) })), labour: num(f.labour), processingExpenses: record?.processingExpenses || 0, otherExpenses: num(f.otherExpenses), fuelCost: num(f.fuelCost), electricityCost: num(f.electricityCost), maintenanceCost: num(f.maintenanceCost) }, waste, rate);
  const avail = f.rawProductId && f.godownId ? availableStock(db, f.rawProductId, f.godownId, record ? { refType: 'batch', refId: record.id } : undefined) : null;
  const over = avail !== null && inputKg > avail + 0.0005;
  const bw = num(f.bagWeight);
  const rawProducts = db.products.filter((p) => db.categories.find((c) => c.id === p.categoryId)?.kind === 'raw');
  const outProducts = db.products.filter((p) => db.categories.find((c) => c.id === p.categoryId)?.kind !== 'raw');
  const rawCat = db.categories.find((c) => c.kind === 'raw')?.id;
  const setOut = (id: string, patch: Partial<(typeof outs)[number]>) => setOuts((o) => o.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  // Bags x Bag weight = Input KG. Editing the KG back-calculates the bag weight so the fields never fight.
  const onBags = (v: string | number) => setF((p) => ({ ...p, bags: v, ...(num(v) > 0 && num(p.bagWeight) > 0 ? { inputQty: round2(num(v) * num(p.bagWeight)) } : {}) }));
  const onBagWeight = (v: string | number) => setF((p) => ({ ...p, bagWeight: v, ...(num(p.bags) > 0 && num(v) > 0 ? { inputQty: round2(num(p.bags) * num(v)) } : {}) }));
  const onQty = (v: string | number) => setF((p) => ({ ...p, inputQty: v, ...(num(p.bags) > 0 && num(v) > 0 ? { bagWeight: round2(num(v) / num(p.bags)) } : {}) }));
  const onRaw = (id: string) => setF((p) => {
    const w = record ? p.bagWeight : bagDefault(id);
    // take stock from the godown that holds the most of this raw material
    const best = db.godowns.map((g) => ({ id: g.id, q: availableStock(db, id, g.id) })).sort((x, y) => y.q - x.q)[0];
    return { ...p, rawProductId: id, bagWeight: w, godownId: !record && best && best.q > 0 ? best.id : p.godownId, ...(num(p.bags) > 0 && num(w) > 0 ? { inputQty: round2(num(p.bags) * num(w)) } : {}) };
  });
  return (
    <FormModal title={record ? `Edit Batch ${record.no}` : 'New Processing Batch'} size="xl" onClose={close}
      onSubmit={() => { saveBatch({ id: record?.id, date: f.date, purchaseId: record?.purchaseId, rawProductId: f.rawProductId, inputQty: inputKg, unitId: kgUnit, bags: num(f.bags), bagWeightKg: bw, departmentId: f.departmentId, divisionId: f.divisionId, location: f.location, responsible: f.responsible, godownId: f.godownId, outputGodownId: f.outputGodownId, labour: num(f.labour), fuelCost: num(f.fuelCost), electricityCost: num(f.electricityCost), maintenanceCost: num(f.maintenanceCost), otherExpenses: num(f.otherExpenses), outputs: outs.map((o) => ({ id: o.id, productId: o.productId, qtyKg: num(o.qty) })), status: f.status, remarks: f.remarks }); return 'Batch saved and stock updated.'; }}>
      <Section title="Input material (raw onion)">
        <FormGrid cols={4}>
          <Field label="Batch No."><ReadOnly>{record?.no || peekNumber('batch')}</ReadOnly></Field>
          <Field label="Processing Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
          <Field label="Raw Material" required span={2}><MasterSelect master="products" value={f.rawProductId} onChange={onRaw} filter={(p) => rawProducts.some((r) => r.id === p.id)} defaults={{ categoryId: rawCat }} /></Field>
          <Field label="Take Raw Material From Godown" required span={2}><MasterSelect master="godowns" value={f.godownId} onChange={set('godownId')} /></Field>
          <Field label="Number of Bags" hint="Bags taken from stock"><NumInput value={f.bags} onChange={onBags} /></Field>
          <Field label="Bag Weight (KG)" hint="From Settings. Editable for this batch"><NumInput value={f.bagWeight} onChange={onBagWeight} /></Field>
          <Field label="Input Quantity (KG)" required hint="Bags × Bag Weight. You can also type the total weight"><NumInput value={f.inputQty} onChange={onQty} /></Field>
        </FormGrid>
        {avail !== null && <p className={over ? 'form-error' : 'hint'}>{over ? <><Icon name="alert" size={16} /> Not enough stock. Available: {nf(avail, 3)} KG{bw > 0 ? ` (about ${nf(Math.floor(avail / bw), 0)} bags)` : ''}, needed: {nf(inputKg, 3)} KG.</> : <>Available in this godown: <b>{nf(avail, 3)} KG</b>{bw > 0 ? <> (about <b>{nf(Math.floor(avail / bw), 0)}</b> bags of {nf(bw, 2)} KG)</> : null}</>}</p>}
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
          <table><thead><tr><th style={{ width: '38%' }}>Output Product</th><th>Quantity (KG)</th><th>Yield % (of raw input)</th><th /></tr></thead>
            <tbody>{outs.map((o) => (
              <tr key={o.id}>
                <td><MasterSelect master="products" value={o.productId} onChange={(v) => setOut(o.id, { productId: v })} filter={(p) => outProducts.some((x) => x.id === p.id)} placeholder="Select product" defaults={{ categoryId: db.categories.find((c) => c.kind === 'main')?.id }} /></td>
                <td><NumInput value={o.qty} onChange={(v) => setOut(o.id, { qty: v })} /></td>
                <td style={{ paddingTop: 14 }}><b>{pct(yieldPct(num(o.qty), inputKg))}</b> {waste.has(o.productId) && <Badge tone="gray">Waste</Badge>}</td>
                <td><button className="icon-btn danger" disabled={outs.length === 1} onClick={() => setOuts((x) => x.filter((r) => r.id !== o.id))} title="Remove row"><Icon name="trash" size={16} /></button></td>
              </tr>))}
            </tbody></table>
          <div className="foot"><button className="btn btn-outline btn-sm" onClick={() => setOuts((x) => [...x, { id: uid(), productId: '', qty: '' }])}><Icon name="plus" size={15} />Add Output Row</button>
            <span>Total output: <b>{nf(s.totalOutput, 3)} KG</b> from {nf(inputKg, 3)} KG raw input · Recovery: <b>{pct(s.recovery)}</b></span></div>
        </div>
        <p className="hint">Output is always less than the raw weight because of moisture loss, so the yield % is what matters.</p>
        <FormGrid cols={4}>
          <Field label="Store Finished Products In Godown" required span={2}><MasterSelect master="godowns" value={f.outputGodownId} onChange={set('outputGodownId')} /></Field>
          <Field label="Batch Status"><Select value={f.status} onChange={(v) => set('status')(v as Batch['status'])} options={[{ value: 'Completed', label: 'Completed – add output to stock' }, { value: 'In Process', label: 'In Process – only deduct raw material' }]} placeholder="Select" /></Field>
        </FormGrid>
      </Section>
      <Section title="Expenses & result">
        <FormGrid cols={4}>
          <Field label="Labour Charge (₹)"><NumInput value={f.labour} onChange={set('labour')} /></Field>
          <Field label="Fuel Cost (₹)"><NumInput value={f.fuelCost} onChange={set('fuelCost')} /></Field>
          <Field label="Electricity Cost (₹)"><NumInput value={f.electricityCost} onChange={set('electricityCost')} /></Field>
          <Field label="Maintenance Cost (₹)"><NumInput value={f.maintenanceCost} onChange={set('maintenanceCost')} /></Field>
          <Field label="Other Expense (₹)"><NumInput value={f.otherExpenses} onChange={set('otherExpenses')} /></Field>
          {!!record?.processingExpenses && <Field label="Processing Expenses (earlier entry)"><ReadOnly>{inr(record.processingExpenses)}</ReadOnly></Field>}
          <Field label="Total Production Expenses"><ReadOnly strong>{inr(s.expenses)}</ReadOnly></Field>
          <Field label="Raw Material Cost" hint={`Avg purchase rate ${inr(rate)} / KG`}><ReadOnly>{inr(s.rawCost)}</ReadOnly></Field>
          <Field label="Cost per KG (finished)"><ReadOnly strong>{inr(s.costPerKg)}</ReadOnly></Field>
          <Field label="Good Output Yield"><ReadOnly strong>{pct(s.goodYield)}</ReadOnly></Field>
          <Field label="Total Input"><ReadOnly>{nf(inputKg, 3)} KG{num(f.bags) > 0 ? ` · ${nf(num(f.bags), 0)} bags` : ''}</ReadOnly></Field>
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
        <div><span>Raw material from</span><b>{nm(db.godowns, b.godownId)}</b></div><div><span>Finished stock in</span><b>{nm(db.godowns, b.outputGodownId)}</b></div><div><span>Bags × Bag weight</span><b>{b.bags ? `${nf(b.bags, 0)} × ${nf(b.bagWeightKg || 0, 2)} KG` : '—'}</b></div>
      </div>
      <div className="yield-bar">{b.outputs.map((o, i) => <div key={o.id} style={{ width: `${yieldPct(o.qtyKg, b.inputKg)}%`, background: PALETTE[i % PALETTE.length] }} title={nm(db.products, o.productId)}>{yieldPct(o.qtyKg, b.inputKg) > 6 ? pct(yieldPct(o.qtyKg, b.inputKg)) : ''}</div>)}</div>
      <table className="table"><thead><tr><th>Output Product</th><th className="t-right">Quantity</th><th className="t-right">Yield %</th></tr></thead>
        <tbody>{b.outputs.map((o) => <tr key={o.id}><td>{nm(db.products, o.productId)}</td><td className="t-right">{nf(o.qtyKg, 3)} KG</td><td className="t-right">{pct(yieldPct(o.qtyKg, b.inputKg))}</td></tr>)}</tbody>
        <tfoot><tr><td>Total Output</td><td className="t-right">{nf(s.totalOutput, 3)} KG</td><td className="t-right">{pct(yieldPct(s.totalOutput, b.inputKg))}</td></tr><tr><td>Moisture / process loss (not an error)</td><td className="t-right">{nf(s.difference, 3)} KG</td><td className="t-right">{pct(yieldPct(s.difference, b.inputKg))}</td></tr></tfoot></table>
      <div style={{ height: 14 }} />
      <SummaryRow items={[{ label: 'Input', value: `${nf(b.inputKg, 3)} KG${b.bags ? ` · ${nf(b.bags, 0)} bags` : ''}` }, { label: 'Recovery', value: pct(s.recovery), tone: 'blue' }, { label: 'Labour', value: inr(b.labour), tone: 'blue' }, { label: 'Fuel / Electricity / Maint.', value: inr((b.fuelCost || 0) + (b.electricityCost || 0) + (b.maintenanceCost || 0)), tone: 'blue' }, { label: 'Other', value: inr(b.processingExpenses + b.otherExpenses), tone: 'blue' }, { label: 'Total Expenses', value: inr(s.expenses), tone: 'orange' }, { label: 'Cost per KG', value: inr(s.costPerKg), tone: 'orange' }]} />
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
  const waste = wasteProductIds(db);
  const batches = db.batches.filter((b) => b.status === 'Completed' && inRange(b.date, range) && (!prod || b.outputs.some((o) => o.productId === prod)));
  const input = batches.reduce((s, b) => s + b.inputKg, 0);
  type Row = { id: string; name: string; qty: number; batches: number; cost: number; isWaste: boolean; saleKg: number; saleAmt: number };
  const byProduct = useMemo(() => {
    const m = new Map<string, Row>();
    batches.forEach((b) => {
      const st = batchStats(db, b);
      b.outputs.forEach((o) => {
        const x = m.get(o.productId) || { id: o.productId, name: nm(db.products, o.productId), qty: 0, batches: 0, cost: 0, isWaste: waste.has(o.productId), saleKg: 0, saleAmt: 0 };
        x.qty += o.qtyKg; x.batches++; if (!x.isWaste) x.cost += st.costPerKg * o.qtyKg; // batch cost shared over good output by weight
        m.set(o.productId, x);
      });
    });
    db.salesInvoices.filter((i) => inRange(i.date, range)).forEach((i) => i.lines.forEach((l) => { const x = m.get(l.productId); if (x) { x.saleKg += l.qtyKg; x.saleAmt += l.amount; } }));
    return [...m.values()].sort((a, b) => Number(a.isWaste) - Number(b.isWaste) || b.qty - a.qty);
  }, [batches, db, range]);
  const totalOut = byProduct.reduce((s, x) => s + x.qty, 0);
  const costKg = (x: Row) => (x.isWaste || x.qty <= 0 ? 0 : round2(x.cost / x.qty));
  const saleKg = (x: Row) => (x.saleKg > 0 ? round2(x.saleAmt / x.saleKg) : 0);
  const cols: Column<Row>[] = [
    { header: 'Output Product', text: (x) => x.name, render: (x) => <>{x.name} {x.isWaste && <Badge tone="gray">Waste</Badge>}</> },
    { header: 'Batches', align: 'right', text: (x) => x.batches },
    { header: 'Produced', align: 'right', text: (x) => round3(x.qty), render: (x) => `${nf(x.qty, 3)} KG` },
    { header: 'Yield % (of raw input)', align: 'right', text: (x) => yieldPct(x.qty, input), render: (x) => <b>{pct(yieldPct(x.qty, input))}</b> },
    { header: 'Share of Output %', align: 'right', text: (x) => yieldPct(x.qty, totalOut), render: (x) => pct(yieldPct(x.qty, totalOut)) },
    { header: 'Cost / KG', align: 'right', text: (x) => costKg(x), render: (x) => (x.isWaste ? '—' : inr(costKg(x))) },
    { header: 'Avg Sale Rate / KG', align: 'right', text: (x) => saleKg(x), render: (x) => (saleKg(x) ? inr(saleKg(x)) : '—') },
    { header: 'Margin / KG', align: 'right', text: (x) => (saleKg(x) && !x.isWaste ? round2(saleKg(x) - costKg(x)) : 0), render: (x) => (saleKg(x) && !x.isWaste ? <span className={saleKg(x) - costKg(x) < 0 ? 'neg' : ''}>{inr(saleKg(x) - costKg(x))}</span> : '—') },
  ];
  // batch-wise: quantity and % for every output product
  const yRows = batches.map((b) => { const s = batchStats(db, b); return [b.no, fmtDate(b.date), nm(db.products, b.rawProductId), round3(b.inputKg), ...byProduct.flatMap((p) => { const q = b.outputs.filter((o) => o.productId === p.id).reduce((a, o) => a + o.qtyKg, 0); return [round3(q), yieldPct(q, b.inputKg)]; }), s.recovery, s.difference, s.costPerKg] as (string | number)[]; });
  const yCols = [{ header: 'Batch' }, { header: 'Date' }, { header: 'Raw Material' }, { header: 'Input KG', num: true }, ...byProduct.flatMap((p) => [{ header: `${p.name} KG`, num: true }, { header: `${p.name} %`, num: true }]), { header: 'Total Recovery %', num: true }, { header: 'Process Loss KG', num: true }, { header: 'Cost / KG', num: true }];
  const pRows = byProduct.map((x) => [x.name, x.batches, round3(x.qty), yieldPct(x.qty, input), yieldPct(x.qty, totalOut), x.isWaste ? 0 : costKg(x), saleKg(x), x.isWaste || !saleKg(x) ? 0 : round2(saleKg(x) - costKg(x))] as (string | number)[]);
  const pCols = [{ header: 'Output Product' }, { header: 'Batches', num: true }, { header: 'Produced KG', num: true }, { header: 'Yield % (of raw input)', num: true }, { header: 'Share of Output %', num: true }, { header: 'Cost / KG', num: true }, { header: 'Avg Sale Rate / KG', num: true }, { header: 'Margin / KG', num: true }];
  return (
    <>
      <PageHeader title="Production Reports" subtitle="Output-wise quantity, yield % and cost from completed batches, so each grade can be compared with its selling price." actions={<>
        <button className="btn btn-ghost" onClick={() => exportExcel('Production-Output-Yield', 'Production Output & Yield Report', pCols, pRows)}><Icon name="download" size={16} />Excel</button>
        <button className="btn btn-ghost" onClick={() => printHtml(reportHtml('Production Output & Yield Report', `${batches.length} batches`, pCols, pRows))}><Icon name="print" size={16} />PDF</button></>} />
      <div className="filters"><DateRange value={range} onChange={setRange} /><FilterSelect label="Product" value={prod} onChange={setProd} options={db.products.map((p) => ({ value: p.id, label: p.name }))} /></div>
      <SummaryRow items={[{ label: 'Completed Batches', value: batches.length }, { label: 'Raw Input', value: `${nf(input, 0)} KG` }, { label: 'Total Output', value: `${nf(totalOut, 0)} KG`, tone: 'blue' }, { label: 'Overall Recovery', value: pct(yieldPct(totalOut, input)), tone: 'orange' }]} />
      <Card title="Output-wise Production, Yield % and Cost" pad={false}>
        <DataTable rows={byProduct} columns={cols} search={false} emptyTitle="No production data" emptyText="Completed processing batches will appear here." />
        <p className="hint" style={{ margin: '8px 14px 12px' }}>Yield % is each product's weight against the raw onion put in. Cost / KG shares each batch's raw material and expenses across its good (non-waste) output by weight. Avg Sale Rate comes from sales invoices in the same period.</p>
      </Card>
      <Card title="Batch-wise Output and Yield %" actions={<><button className="btn btn-ghost btn-sm" onClick={() => exportExcel('Production-Batch-Yield', 'Batch-wise Yield Report', yCols, yRows)}><Icon name="download" size={15} />Excel</button><button className="btn btn-ghost btn-sm" onClick={() => printHtml(reportHtml('Batch-wise Yield Report', `${batches.length} batches`, yCols, yRows))}><Icon name="print" size={15} />PDF</button></>} pad={false}>
        {batches.length === 0 ? <div className="empty"><p>No completed batches in this period.</p></div> : (
          <div className="table-wrap"><table className="table"><thead><tr>{yCols.map((c, i) => <th key={i} className={c.num ? 't-right' : ''}>{c.header}</th>)}</tr></thead>
            <tbody>{yRows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={yCols[j].num ? 't-right' : ''}>{typeof v === 'number' ? nf(v, 2) : v}</td>)}</tr>)}</tbody></table></div>)}
      </Card>
    </>
  );
}
export { round2 };
