import { useMemo, useState } from 'react';
import { useDB, peekNumber } from '../core/store';
import { DataTable, Column } from '../components/DataTable';
import { Badge, Field, FormGrid, Input, MasterSelect, Modal, NumInput, PageHeader, ReadOnly, RowActions, Section, SummaryRow, Textarea, confirmDelete, toast, toastError } from '../components/ui';
import { FormModal } from '../components/FormModal';
import { DateRange, FilterSelect, inRange } from '../components/Filters';
import { DocViewer } from '../components/DocViewer';
import { PaymentForm } from './Accounts';
import { Icon } from '../components/Icon';
import { addJWCompleted, addJWDelivery, deleteJWDelivery, deleteJWGiven, deleteJWGivenReceipt, deleteJWReceived, saveJWGiven, saveJWGivenReceipt, saveJWReceived } from '../core/services';
import { buildLedger, jwGivenStatus, jwGivenTotals, jwReceivedStatus, jwReceivedTotals } from '../core/ledger';
import { availableStock } from '../core/inventory';
import { fmtDate, inr, nf, num, todayStr } from '../core/format';
import { nm } from '../core/lookup';
import { jobWorkInvoiceHtml } from '../core/docs';
import { useOpenNew } from '../components/Layout';
import type { JobWorkGiven, JobWorkReceived } from '../core/types';

const kgUnitId = (db: ReturnType<typeof useDB>) => db.units.find((u) => u.toKg === 1)?.id || '';

function GivenForm({ record, onClose }: { record?: JobWorkGiven; onClose: () => void }) {
  const db = useDB();
  const [f, setF] = useState({ date: record?.date || todayStr(), companyId: record?.companyId || '', description: record?.description || '', materialIssued: record?.materialIssued || '', productId: record?.productId || '', godownId: record?.godownId || db.godowns[0]?.id || '', sentQty: (record?.sentKg ?? '') as string | number, expectedReturnDate: record?.expectedReturnDate || '', rate: (record?.rate ?? '') as string | number, remarks: record?.remarks || '' });
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const avail = f.productId && f.godownId ? availableStock(db, f.productId, f.godownId, record ? { refType: 'jobGiven', refId: record.id } : undefined) : null;
  return (
    <FormModal title={record ? `Edit Job Work ${record.no}` : 'New Job Work Given'} size="lg" onClose={onClose}
      onSubmit={() => { saveJWGiven({ id: record?.id, date: f.date, companyId: f.companyId, description: f.description, materialIssued: f.materialIssued, productId: f.productId, godownId: f.godownId, sentQty: num(f.sentQty), unitId: kgUnitId(db), expectedReturnDate: f.expectedReturnDate, rate: num(f.rate), remarks: f.remarks }); return 'Job work saved. Material issued from stock.'; }}>
      <Section title="Work details">
        <FormGrid cols={3}>
          <Field label="Job Work No."><ReadOnly>{record?.no || peekNumber('jobGiven')}</ReadOnly></Field>
          <Field label="Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
          <Field label="Company Name" required><MasterSelect master="jobWorkCompanies" value={f.companyId} onChange={set('companyId')} /></Field>
          <Field label="Work Description" required span={2}><Input value={f.description} onChange={set('description')} placeholder="e.g. Dehydration of onion flakes" /></Field>
          <Field label="Expected Return Date"><Input type="date" value={f.expectedReturnDate} onChange={set('expectedReturnDate')} /></Field>
        </FormGrid>
      </Section>
      <Section title="Material issued">
        <FormGrid cols={3}>
          <Field label="Product" required><MasterSelect master="products" value={f.productId} onChange={set('productId')} defaults={{ categoryId: db.categories[0]?.id }} /></Field>
          <Field label="Sending Godown" required><MasterSelect master="godowns" value={f.godownId} onChange={set('godownId')} /></Field>
          <Field label="Quantity Sent (KG)" required hint={avail !== null ? `In stock: ${nf(avail, 3)} KG` : undefined}><NumInput value={f.sentQty} onChange={set('sentQty')} /></Field>
          <Field label="Material Issued (notes)" span={2}><Input value={f.materialIssued} onChange={set('materialIssued')} placeholder="Bags, packing, other material given" /></Field>
          <Field label="Job Charge Rate (₹ / KG)"><NumInput value={f.rate} onChange={set('rate')} /></Field>
          <Field label="Expected Total Charges"><ReadOnly strong>{inr(num(f.sentQty) * num(f.rate))}</ReadOnly></Field>
          <Field label="Remarks" span={2}><Textarea value={f.remarks} onChange={set('remarks')} /></Field>
        </FormGrid>
      </Section>
    </FormModal>
  );
}

function ReceiptForm({ job, onClose }: { job: JobWorkGiven; onClose: () => void }) {
  const db = useDB(); const t = jwGivenTotals(job);
  const [f, setF] = useState({ date: todayStr(), productId: job.productId, godownId: job.godownId, qty: '' as string | number, rejected: '' as string | number, remarks: '' });
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  return (
    <FormModal title={`Receive Material – ${job.no}`} size="md" onClose={onClose} onSubmit={() => { saveJWGivenReceipt(job.id, { date: f.date, productId: f.productId, godownId: f.godownId, qty: num(f.qty), rejected: num(f.rejected), unitId: kgUnitId(db), remarks: f.remarks }); return 'Material received and stock updated.'; }}>
      <p className="info-box" style={{ marginTop: 0 }}>Pending with {nm(db.jobWorkCompanies, job.companyId)}: <b>{nf(t.pending, 3)} KG</b></p>
      <FormGrid cols={2}>
        <Field label="Received Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
        <Field label="Product Received" required hint="Can be a different product than sent"><MasterSelect master="products" value={f.productId} onChange={set('productId')} defaults={{ categoryId: db.categories[0]?.id }} /></Field>
        <Field label="Quantity Received (KG)"><NumInput value={f.qty} onChange={set('qty')} /></Field>
        <Field label="Rejection / Wastage (KG)"><NumInput value={f.rejected} onChange={set('rejected')} /></Field>
        <Field label="Receive Into Godown" required><MasterSelect master="godowns" value={f.godownId} onChange={set('godownId')} /></Field>
        <Field label="Remarks"><Input value={f.remarks} onChange={set('remarks')} /></Field>
      </FormGrid>
    </FormModal>
  );
}

export function JobWorkGivenPage() {
  const db = useDB();
  const [form, setForm] = useState<JobWorkGiven | null | undefined>(undefined);
  const [view, setView] = useState<string | null>(null);
  const [recv, setRecv] = useState<JobWorkGiven | null>(null);
  const [pay, setPay] = useState<string | null>(null);
  const [range, setRange] = useState({ from: '', to: '' }); const [co, setCo] = useState(''); const [stt, setStt] = useState('');
  useOpenNew(() => setForm(null));
  const ledger = useMemo(() => new Map(buildLedger(db).filter((d) => d.refType === 'jobGiven').map((d) => [d.refId, d])), [db]);
  const rows = db.jobWorkGiven.filter((j) => inRange(j.date, range) && (!co || j.companyId === co) && (!stt || jwGivenStatus(j) === stt)).sort((a, b) => b.date.localeCompare(a.date));
  const pendingKg = rows.reduce((s, j) => s + Math.max(0, jwGivenTotals(j).pending), 0);
  const cols: Column<JobWorkGiven>[] = [
    { header: 'Job No.', text: (j) => j.no, render: (j) => <b>{j.no}</b> }, { header: 'Date', text: (j) => j.date, render: (j) => fmtDate(j.date) }, { header: 'Company', text: (j) => nm(db.jobWorkCompanies, j.companyId) },
    { header: 'Work', text: (j) => j.description, render: (j) => <>{j.description}<span className="cell-sub">{nm(db.products, j.productId)}</span></> },
    { header: 'Sent', align: 'right', text: (j) => j.sentKg, render: (j) => `${nf(j.sentKg, 2)} KG` }, { header: 'Received', align: 'right', text: (j) => jwGivenTotals(j).received, render: (j) => `${nf(jwGivenTotals(j).received, 2)} KG` },
    { header: 'Rejected', align: 'right', text: (j) => jwGivenTotals(j).rejected, render: (j) => nf(jwGivenTotals(j).rejected, 2) },
    { header: 'Pending', align: 'right', text: (j) => jwGivenTotals(j).pending, render: (j) => <b className={jwGivenTotals(j).pending > 0.0005 ? 'neg' : ''}>{nf(jwGivenTotals(j).pending, 2)} KG</b> },
    { header: 'Charges', align: 'right', text: (j) => jwGivenTotals(j).charges, render: (j) => inr(jwGivenTotals(j).charges) },
    { header: 'Status', text: jwGivenStatus, render: (j) => <Badge>{jwGivenStatus(j)}</Badge> },
    { header: '', noExport: true, noSort: true, render: (j) => <RowActions onView={() => setView(j.id)} onEdit={() => setForm(j)} onDelete={() => confirmDelete(j.no, () => deleteJWGiven(j.id), 'Stock movements will be reversed.')} /> },
  ];
  const v = view ? db.jobWorkGiven.find((x) => x.id === view) : undefined;
  const vd = v ? ledger.get(v.id) : undefined;
  return (
    <>
      <PageHeader title="Job Work Given" subtitle="Material you send to other companies for processing. Track what is pending outside." actions={<button className="btn btn-primary" onClick={() => setForm(null)}><Icon name="plus" size={16} />New Job Work</button>} />
      <SummaryRow items={[{ label: 'Job Works', value: rows.length }, { label: 'Pending Outside', value: `${nf(pendingKg, 2)} KG`, tone: 'orange' }, { label: 'Total Charges', value: inr(rows.reduce((s, j) => s + jwGivenTotals(j).charges, 0), 0) }, { label: 'Charges Payable', value: inr(rows.reduce((s, j) => s + Math.max(0, ledger.get(j.id)?.outstanding || 0), 0), 0), tone: 'red' }]} />
      <DataTable rows={rows} columns={cols} exportName="Job Work Given" title="Job Work Given" onRowClick={(j) => setView(j.id)}
        filters={<><DateRange value={range} onChange={setRange} /><FilterSelect label="Company" value={co} onChange={setCo} options={db.jobWorkCompanies.map((c) => ({ value: c.id, label: c.name }))} /><FilterSelect label="Status" value={stt} onChange={setStt} options={['Sent', 'In Progress', 'Completed'].map((s) => ({ value: s, label: s }))} /></>}
        emptyTitle="No job work given yet" emptyText="Record material sent to an outside company for processing." emptyAction={<button className="btn btn-primary" onClick={() => setForm(null)}>New Job Work</button>} />
      {form !== undefined && <GivenForm record={form || undefined} onClose={() => setForm(undefined)} />}
      {v && (
        <Modal title={`Job Work ${v.no}`} size="lg" onClose={() => setView(null)} footer={<><button className="btn btn-ghost" onClick={() => setView(null)}>Close</button>{vd && vd.outstanding > 0.005 && <button className="btn btn-orange" onClick={() => setPay(vd.key)}>Pay Charges</button>}{jwGivenTotals(v).pending > 0.0005 && <button className="btn btn-primary" onClick={() => setRecv(v)}>Receive Material</button>}</>}>
          <div className="detail-grid"><div><span>Company</span><b>{nm(db.jobWorkCompanies, v.companyId)}</b></div><div><span>Date</span><b>{fmtDate(v.date)}</b></div><div><span>Status</span><Badge>{jwGivenStatus(v)}</Badge></div>
            <div><span>Work</span><b>{v.description}</b></div><div><span>Sent from</span><b>{nm(db.godowns, v.godownId)}</b></div><div><span>Expected return</span><b>{fmtDate(v.expectedReturnDate)}</b></div>
            <div><span>Product sent</span><b>{nm(db.products, v.productId)} · {nf(v.sentKg, 3)} KG</b></div><div><span>Material issued</span><b>{v.materialIssued || '—'}</b></div><div><span>Rate</span><b>{inr(v.rate)} / KG</b></div></div>
          <SummaryRow items={[{ label: 'Received', value: `${nf(jwGivenTotals(v).received, 3)} KG` }, { label: 'Rejected', value: `${nf(jwGivenTotals(v).rejected, 3)} KG`, tone: 'red' }, { label: 'Pending', value: `${nf(jwGivenTotals(v).pending, 3)} KG`, tone: 'orange' }, { label: 'Charges', value: inr(jwGivenTotals(v).charges), tone: 'blue' }, { label: 'Paid', value: inr(vd?.paid || 0) }]} />
          <h4 style={{ margin: '4px 0 6px' }}>Material received back</h4>
          {v.receipts.length ? <table className="table"><thead><tr><th>Date</th><th>Product</th><th>Godown</th><th className="t-right">Received</th><th className="t-right">Rejected</th><th /></tr></thead><tbody>{v.receipts.map((r) => <tr key={r.id}><td>{fmtDate(r.date)}</td><td>{nm(db.products, r.productId)}</td><td>{nm(db.godowns, r.godownId)}</td><td className="t-right">{nf(r.qtyKg, 3)} KG</td><td className="t-right">{nf(r.rejectedKg, 3)} KG</td><td><RowActions onDelete={() => confirmDelete('this receipt', () => deleteJWGivenReceipt(v.id, r.id))} /></td></tr>)}</tbody></table> : <p className="muted">Nothing received yet.</p>}
        </Modal>
      )}
      {recv && <ReceiptForm job={recv} onClose={() => setRecv(null)} />}
      {pay && <PaymentForm presetKey={pay} onClose={() => setPay(null)} />}
    </>
  );
}

function ReceivedForm({ record, onClose }: { record?: JobWorkReceived; onClose: () => void }) {
  const db = useDB();
  const [f, setF] = useState({ date: record?.date || todayStr(), clientId: record?.clientId || '', productId: record?.productId || '', godownId: record?.godownId || db.godowns[0]?.id || '', receivedQty: (record?.receivedKg ?? '') as string | number, requirements: record?.requirements || '', rawMaterial: record?.rawMaterial || '', rate: (record?.rate ?? '') as string | number, expectedDate: record?.expectedDate || '', completedQty: (record?.completedKg ?? '') as string | number, remarks: record?.remarks || '' });
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  return (
    <FormModal title={record ? `Edit Job Work ${record.no}` : 'New Job Work Received'} size="lg" onClose={onClose}
      onSubmit={() => { saveJWReceived({ id: record?.id, date: f.date, clientId: f.clientId, productId: f.productId, godownId: f.godownId, receivedQty: num(f.receivedQty), unitId: kgUnitId(db), requirements: f.requirements, rawMaterial: f.rawMaterial, rate: num(f.rate), expectedDate: f.expectedDate, completedQty: num(f.completedQty), remarks: f.remarks }); return 'Job work saved.'; }}>
      <FormGrid cols={3}>
        <Field label="Job Work No."><ReadOnly>{record?.no || peekNumber('jobReceived')}</ReadOnly></Field>
        <Field label="Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
        <Field label="Client Company" required><MasterSelect master="jobWorkCompanies" value={f.clientId} onChange={set('clientId')} /></Field>
        <Field label="Product" required><MasterSelect master="products" value={f.productId} onChange={set('productId')} defaults={{ categoryId: db.categories[0]?.id }} /></Field>
        <Field label="Quantity Received (KG)" required><NumInput value={f.receivedQty} onChange={set('receivedQty')} /></Field>
        <Field label="Keep Material In Godown" required><MasterSelect master="godowns" value={f.godownId} onChange={set('godownId')} /></Field>
        <Field label="Raw Material Received (notes)" span={2}><Input value={f.rawMaterial} onChange={set('rawMaterial')} placeholder="e.g. 40 bags of dried onion" /></Field>
        <Field label="Expected Delivery Date"><Input type="date" value={f.expectedDate} onChange={set('expectedDate')} /></Field>
        <Field label="Processing Requirements" span={3}><Textarea value={f.requirements} onChange={set('requirements')} placeholder="What work must be done" /></Field>
        <Field label="Processing Charges (₹ / KG)"><NumInput value={f.rate} onChange={set('rate')} /></Field>
        <Field label="Quantity Completed (KG)"><NumInput value={f.completedQty} onChange={set('completedQty')} /></Field>
        <Field label="Total Charges (on completed)"><ReadOnly strong>{inr(num(f.completedQty) * num(f.rate))}</ReadOnly></Field>
        <Field label="Remarks" span={3}><Input value={f.remarks} onChange={set('remarks')} /></Field>
      </FormGrid>
      <p className="hint">The client's material is tracked in stock but is not counted as RAM FOODS' own stock on the dashboard.</p>
    </FormModal>
  );
}

export function JobWorkReceivedPage() {
  const db = useDB();
  const [form, setForm] = useState<JobWorkReceived | null | undefined>(undefined);
  const [view, setView] = useState<string | null>(null);
  const [inv, setInv] = useState<JobWorkReceived | null>(null);
  const [pay, setPay] = useState<string | null>(null);
  const [prog, setProg] = useState(''); const [del, setDel] = useState(''); const [delDate, setDelDate] = useState(todayStr());
  const [range, setRange] = useState({ from: '', to: '' }); const [co, setCo] = useState('');
  useOpenNew(() => setForm(null));
  const ledger = useMemo(() => new Map(buildLedger(db).filter((d) => d.refType === 'jobReceived').map((d) => [d.refId, d])), [db]);
  const rows = db.jobWorkReceived.filter((j) => inRange(j.date, range) && (!co || j.clientId === co)).sort((a, b) => b.date.localeCompare(a.date));
  const cols: Column<JobWorkReceived>[] = [
    { header: 'Job No.', text: (j) => j.no, render: (j) => <b>{j.no}</b> }, { header: 'Date', text: (j) => j.date, render: (j) => fmtDate(j.date) }, { header: 'Client', text: (j) => nm(db.jobWorkCompanies, j.clientId) },
    { header: 'Product', text: (j) => nm(db.products, j.productId) }, { header: 'Received', align: 'right', text: (j) => j.receivedKg, render: (j) => `${nf(j.receivedKg, 2)} KG` },
    { header: 'Completed', align: 'right', text: (j) => j.completedKg, render: (j) => `${nf(j.completedKg, 2)} KG` }, { header: 'Delivered', align: 'right', text: (j) => jwReceivedTotals(j).delivered, render: (j) => `${nf(jwReceivedTotals(j).delivered, 2)} KG` },
    { header: 'Pending', align: 'right', text: (j) => jwReceivedTotals(j).pending, render: (j) => <b className={jwReceivedTotals(j).pending > 0.0005 ? 'neg' : ''}>{nf(jwReceivedTotals(j).pending, 2)} KG</b> },
    { header: 'Charges', align: 'right', text: (j) => jwReceivedTotals(j).charges, render: (j) => inr(jwReceivedTotals(j).charges) },
    { header: 'Status', text: jwReceivedStatus, render: (j) => <Badge>{jwReceivedStatus(j)}</Badge> },
    { header: '', noExport: true, noSort: true, render: (j) => <RowActions onView={() => setView(j.id)} onPrint={jwReceivedTotals(j).charges > 0 ? () => setInv(j) : undefined} onEdit={() => setForm(j)} onDelete={() => confirmDelete(j.no, () => deleteJWReceived(j.id), 'Stock movements will be reversed.')} /> },
  ];
  const v = view ? db.jobWorkReceived.find((x) => x.id === view) : undefined;
  const vt = v ? jwReceivedTotals(v) : null; const vd = v ? ledger.get(v.id) : undefined;
  const run = (fn: () => void, msg: string) => { try { fn(); toast(msg); } catch (e) { toastError(e); } };
  return (
    <>
      <PageHeader title="Job Work Received" subtitle="Processing work you do for other companies. Track completion, delivery and payment." actions={<button className="btn btn-primary" onClick={() => setForm(null)}><Icon name="plus" size={16} />New Job Work</button>} />
      <SummaryRow items={[{ label: 'Jobs', value: rows.length }, { label: 'Pending Delivery', value: `${nf(rows.reduce((s, j) => s + Math.max(0, jwReceivedTotals(j).pending), 0), 2)} KG`, tone: 'orange' }, { label: 'Total Charges', value: inr(rows.reduce((s, j) => s + jwReceivedTotals(j).charges, 0), 0) }, { label: 'To Receive', value: inr(rows.reduce((s, j) => s + Math.max(0, ledger.get(j.id)?.outstanding || 0), 0), 0), tone: 'red' }]} />
      <DataTable rows={rows} columns={cols} exportName="Job Work Received" title="Job Work Received" onRowClick={(j) => setView(j.id)}
        filters={<><DateRange value={range} onChange={setRange} /><FilterSelect label="Client" value={co} onChange={setCo} options={db.jobWorkCompanies.map((c) => ({ value: c.id, label: c.name }))} /></>}
        emptyTitle="No job work received yet" emptyText="Record work other companies give you to process." emptyAction={<button className="btn btn-primary" onClick={() => setForm(null)}>New Job Work</button>} />
      {form !== undefined && <ReceivedForm record={form || undefined} onClose={() => setForm(undefined)} />}
      {v && vt && (
        <Modal title={`Job Work ${v.no}`} size="lg" onClose={() => setView(null)} footer={<><button className="btn btn-ghost" onClick={() => setView(null)}>Close</button>{vd && vd.outstanding > 0.005 && <button className="btn btn-orange" onClick={() => setPay(vd.key)}>Receive Payment</button>}{vt.charges > 0 && <button className="btn btn-primary" onClick={() => setInv(v)}><Icon name="print" size={16} />Invoice</button>}</>}>
          <div className="detail-grid"><div><span>Client</span><b>{nm(db.jobWorkCompanies, v.clientId)}</b></div><div><span>Date</span><b>{fmtDate(v.date)}</b></div><div><span>Status</span><Badge>{jwReceivedStatus(v)}</Badge></div>
            <div><span>Product</span><b>{nm(db.products, v.productId)}</b></div><div><span>Requirements</span><b>{v.requirements || '—'}</b></div><div><span>Expected delivery</span><b>{fmtDate(v.expectedDate)}</b></div></div>
          <SummaryRow items={[{ label: 'Received', value: `${nf(v.receivedKg, 3)} KG` }, { label: 'Completed', value: `${nf(v.completedKg, 3)} KG`, tone: 'blue' }, { label: 'Delivered', value: `${nf(vt.delivered, 3)} KG` }, { label: 'Pending', value: `${nf(vt.pending, 3)} KG`, tone: 'orange' }, { label: 'Charges', value: inr(vt.charges) }, { label: 'Received Payment', value: inr(vd?.paid || 0), tone: 'blue' }]} />
          <FormGrid cols={2}>
            <div className="box-card"><h4>Update progress</h4><div style={{ display: 'flex', gap: 8, marginTop: 8 }}><NumInput value={prog} onChange={setProg} placeholder="Quantity completed now (KG)" /><button className="btn btn-primary" onClick={() => run(() => { addJWCompleted(v.id, num(prog)); setProg(''); }, 'Progress updated.')}>Add</button></div><small className="hint">Remaining to complete: {nf(v.receivedKg - v.completedKg, 3)} KG</small></div>
            <div className="box-card"><h4>Deliver finished work</h4><div style={{ display: 'flex', gap: 8, marginTop: 8 }}><Input type="date" value={delDate} onChange={setDelDate} /><NumInput value={del} onChange={setDel} placeholder="Qty (KG)" /><button className="btn btn-primary" onClick={() => run(() => { addJWDelivery(v.id, { date: delDate, qtyKg: num(del) }); setDel(''); }, 'Delivery recorded.')}>Deliver</button></div><small className="hint">Ready to deliver: {nf(vt.toDeliver, 3)} KG</small></div>
          </FormGrid>
          <h4 style={{ margin: '14px 0 6px' }}>Deliveries</h4>
          {v.deliveries.length ? <table className="table"><thead><tr><th>Date</th><th className="t-right">Quantity</th><th /></tr></thead><tbody>{v.deliveries.map((d) => <tr key={d.id}><td>{fmtDate(d.date)}</td><td className="t-right">{nf(d.qtyKg, 3)} KG</td><td><RowActions onDelete={() => confirmDelete('this delivery', () => deleteJWDelivery(v.id, d.id))} /></td></tr>)}</tbody></table> : <p className="muted">No deliveries yet.</p>}
        </Modal>
      )}
      {inv && <DocViewer title={`Job Work Invoice ${inv.no}`} html={jobWorkInvoiceHtml(db, inv)} onClose={() => setInv(null)} />}
      {pay && <PaymentForm presetKey={pay} onClose={() => setPay(null)} />}
    </>
  );
}
