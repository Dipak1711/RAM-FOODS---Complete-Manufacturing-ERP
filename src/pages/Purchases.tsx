import { useMemo, useState } from 'react';
import { useDB, peekNumber } from '../core/store';
import { DataTable, Column } from '../components/DataTable';
import { Badge, Field, FileInput, FormGrid, Input, MasterSelect, Modal, NumInput, PageHeader, ReadOnly, RowActions, Section, Select, SummaryRow, confirmDelete } from '../components/ui';
import { FormModal } from '../components/FormModal';
import { DateRange, FilterSelect, inRange } from '../components/Filters';
import { DocViewer } from '../components/DocViewer';
import { Icon } from '../components/Icon';
import { brokerageAmount, purchaseTotals, statusOf, toKg } from '../core/calc';
import { deletePurchase, savePurchase } from '../core/services';
import { buildLedger, LedgerDoc } from '../core/ledger';
import { fmtDate, inr, nf, num, todayStr } from '../core/format';
import { nm } from '../core/lookup';
import { purchaseInvoiceHtml, paymentDocHtml } from '../core/docs';
import { PaymentForm } from './Accounts';
import { useOpenNew } from '../components/Layout';
import type { CommissionType, Purchase } from '../core/types';

export function PurchaseForm({ kind, record, onClose, preset }: { kind: 'own' | 'outside'; record?: Purchase; onClose: () => void; preset?: Partial<{ brokerId: string; brokerOrderId: string; productId: string; qty: number; rate: number }> }) {
  const db = useDB();
  const unitKg = (id: string) => db.units.find((u) => u.id === id)?.toKg || 1;
  const prodCat = (pid?: string) => db.products.find((p) => p.id === pid)?.categoryId || '';
  const kgUnit = db.units.find((u) => u.toKg === 1)?.id || db.units[0]?.id || '';
  const [f, setF] = useState(() => ({
    date: record?.date || todayStr(), supplierId: record?.supplierId || '', billNo: record?.billNo || '',
    categoryId: prodCat(record?.productId || preset?.productId) || db.categories.find((c) => c.kind === 'raw')?.id || '',
    productId: record?.productId || preset?.productId || '', qty: (record?.qty ?? preset?.qty ?? '') as string | number, unitId: record?.unitId || kgUnit,
    rate: (record?.rate ?? preset?.rate ?? '') as string | number, godownId: record?.godownId || db.godowns[0]?.id || '',
    transport: (record?.transport ?? '') as string | number, otherExpenses: (record?.otherExpenses ?? '') as string | number,
    brokerId: record?.brokerId || preset?.brokerId || '', brokerOrderId: record?.brokerOrderId || preset?.brokerOrderId || '',
    brokerageType: (record?.brokerageType || db.brokers.find((b) => b.id === (record?.brokerId || preset?.brokerId))?.commissionType || 'percent') as CommissionType,
    brokerageRate: (record?.brokerageRate ?? db.brokers.find((b) => b.id === preset?.brokerId)?.commissionRate ?? '') as string | number,
    paidNow: (record?.paidNow ?? '') as string | number, paymentModeId: record?.paymentModeId || db.paymentModes[0]?.id || '',
    remarks: record?.remarks || '', attachment: record?.attachment,
  }));
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const qtyKg = toKg(num(f.qty), unitKg(f.unitId));
  const outside = kind === 'outside';
  const bAmt = outside && f.brokerId ? brokerageAmount(f.brokerageType, num(f.brokerageRate), qtyKg, qtyKg * num(f.rate)) : 0;
  const t = purchaseTotals({ qtyKg, rate: num(f.rate), transport: num(f.transport), otherExpenses: num(f.otherExpenses), brokerageAmount: bAmt });
  const others = record ? db.payments.filter((p) => p.refType === 'purchase' && p.refId === record.id && p.autoRef !== `purchase-init:${record.id}`).reduce((s, p) => s + p.amount, 0) : 0;
  const status = statusOf(t.total, num(f.paidNow) + others);
  const orders = db.brokerOrders.filter((o) => o.brokerId === f.brokerId && (o.status !== 'Cancelled' || o.id === f.brokerOrderId));
  const pickBroker = (id: string) => { const b = db.brokers.find((x) => x.id === id); setF((p) => ({ ...p, brokerId: id, brokerOrderId: '', brokerageType: b?.commissionType || p.brokerageType, brokerageRate: b ? b.commissionRate : p.brokerageRate })); };
  const pickOrder = (id: string) => { const o = db.brokerOrders.find((x) => x.id === id); setF((p) => ({ ...p, brokerOrderId: id, productId: o && !p.productId ? o.productId : p.productId, categoryId: o && !p.productId ? prodCat(o.productId) : p.categoryId, qty: o && p.qty === '' ? o.qtyKg : p.qty, rate: o && p.rate === '' ? o.expectedRate : p.rate })); };
  return (
    <FormModal title={`${record ? 'Edit' : 'New'} ${outside ? 'Outside Purchase (Through Broker)' : 'Onion Purchase'}`} size="xl" onClose={onClose}
      onSubmit={() => { savePurchase({ id: record?.id, kind, date: f.date, supplierId: f.supplierId, productId: f.productId, qty: num(f.qty), unitId: f.unitId, rate: num(f.rate), transport: num(f.transport), otherExpenses: num(f.otherExpenses), godownId: f.godownId, billNo: f.billNo, brokerId: f.brokerId, brokerOrderId: f.brokerOrderId, brokerageType: f.brokerageType, brokerageRate: num(f.brokerageRate), paidNow: num(f.paidNow), paymentModeId: f.paymentModeId, remarks: f.remarks, attachment: f.attachment }); return 'Purchase saved and stock updated.'; }}>
      <Section title="Basic details">
        <FormGrid cols={4}>
          <Field label="Purchase No."><ReadOnly>{record?.no || peekNumber('purchase')}</ReadOnly></Field>
          <Field label="Purchase Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
          <Field label="Supplier" required span={2}><MasterSelect master="suppliers" value={f.supplierId} onChange={set('supplierId')} /></Field>
        </FormGrid>
      </Section>
      <Section title="Material & rate">
        <FormGrid cols={4}>
          <Field label="Product Category"><MasterSelect master="categories" value={f.categoryId} onChange={(v) => setF((p) => ({ ...p, categoryId: v, productId: '' }))} /></Field>
          <Field label="Onion Type / Product" required><MasterSelect master="products" value={f.productId} onChange={set('productId')} filter={(p) => !f.categoryId || p.categoryId === f.categoryId} defaults={{ categoryId: f.categoryId }} /></Field>
          <Field label="Quantity" required><NumInput value={f.qty} onChange={set('qty')} /></Field>
          <Field label="Unit"><MasterSelect master="units" value={f.unitId} onChange={set('unitId')} /></Field>
          <Field label="Rate per KG (₹)" required><NumInput value={f.rate} onChange={set('rate')} /></Field>
          <Field label="Receive Stock In (Godown)" required span={2}><MasterSelect master="godowns" value={f.godownId} onChange={set('godownId')} /></Field>
          <Field label="Supplier Bill No."><Input value={f.billNo} onChange={set('billNo')} placeholder="Optional" /></Field>
        </FormGrid>
        {qtyKg > 0 && <p className="hint">Total weight: <b>{nf(qtyKg, 3)} KG</b></p>}
      </Section>
      {outside && (
        <Section title="Broker & commission">
          <FormGrid cols={4}>
            <Field label="Broker" span={2}><MasterSelect master="brokers" value={f.brokerId} onChange={pickBroker} /></Field>
            <Field label="Broker Requirement (optional)" span={2}><Select value={f.brokerOrderId} onChange={pickOrder} disabled={!f.brokerId} options={orders.map((o) => ({ value: o.id, label: `${o.no} · ${nm(db.products, o.productId)} · ${nf(o.qtyKg)} KG` }))} placeholder={f.brokerId ? 'Link to a requirement' : 'Select a broker first'} /></Field>
            <Field label="Brokerage Type"><Select value={f.brokerageType} onChange={(v) => set('brokerageType')(v as CommissionType)} options={[{ value: 'percent', label: 'Percentage (%)' }, { value: 'perKg', label: 'Per KG (₹)' }, { value: 'fixed', label: 'Fixed (₹)' }]} placeholder="Select" disabled={!f.brokerId} /></Field>
            <Field label={f.brokerageType === 'percent' ? 'Brokerage Rate (%)' : f.brokerageType === 'perKg' ? 'Brokerage (₹ per KG)' : 'Brokerage Amount (₹)'}><NumInput value={f.brokerageRate} onChange={set('brokerageRate')} disabled={!f.brokerId} /></Field>
            <Field label="Brokerage Amount"><ReadOnly>{inr(bAmt)}</ReadOnly></Field>
          </FormGrid>
        </Section>
      )}
      <Section title="Charges & total">
        <FormGrid cols={4}>
          <Field label="Basic Amount"><ReadOnly>{inr(t.basic)}</ReadOnly></Field>
          <Field label="Transport Charges (₹)"><NumInput value={f.transport} onChange={set('transport')} /></Field>
          <Field label="Other Expenses (₹)"><NumInput value={f.otherExpenses} onChange={set('otherExpenses')} /></Field>
          <Field label={outside ? 'Amount Payable to Supplier' : 'Total Amount'}><ReadOnly strong>{inr(t.total)}</ReadOnly></Field>
          {outside && <Field label="Final Purchase Cost (incl. brokerage)" span={2}><ReadOnly strong>{inr(t.finalCost)}</ReadOnly></Field>}
        </FormGrid>
      </Section>
      <Section title="Payment">
        <FormGrid cols={4}>
          <Field label="Paid Now (₹)" hint="Leave empty if not paid yet"><NumInput value={f.paidNow} onChange={set('paidNow')} /></Field>
          <Field label="Payment Mode"><MasterSelect master="paymentModes" value={f.paymentModeId} onChange={set('paymentModeId')} /></Field>
          <Field label="Payment Status"><ReadOnly><Badge>{status}</Badge></ReadOnly></Field>
          <Field label="Balance"><ReadOnly>{inr(Math.max(0, t.total - num(f.paidNow) - others))}</ReadOnly></Field>
          <Field label="Remarks" span={3}><Input value={f.remarks} onChange={set('remarks')} /></Field>
          <Field label="Bill Attachment"><FileInput value={f.attachment} onChange={set('attachment')} /></Field>
        </FormGrid>
      </Section>
    </FormModal>
  );
}

function PurchaseView({ p, onClose, onPrint, onPay }: { p: Purchase; onClose: () => void; onPrint: () => void; onPay: (k: string) => void }) {
  const db = useDB();
  const d = buildLedger(db).find((x) => x.refType === 'purchase' && x.refId === p.id)!;
  const pays = db.payments.filter((x) => x.refType === 'purchase' && x.refId === p.id);
  const yard = db.yardEntries.filter((y) => y.purchaseId === p.id);
  const hist = db.purchases.filter((x) => x.supplierId === p.supplierId);
  const [pdoc, setPdoc] = useState<typeof pays[number] | null>(null);
  return (
    <Modal title={`Purchase ${p.no}`} size="lg" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Close</button>{d.outstanding > 0.005 && <button className="btn btn-orange" onClick={() => onPay(d.key)}>Make Payment</button>}<button className="btn btn-primary" onClick={onPrint}><Icon name="print" size={16} />Print Invoice</button></>}>
      <div className="detail-grid">
        <div><span>Date</span><b>{fmtDate(p.date)}</b></div><div><span>Supplier</span><b>{nm(db.suppliers, p.supplierId)}</b></div><div><span>Type</span><b>{p.kind === 'outside' ? 'Outside (through broker)' : 'Own purchase'}</b></div>
        <div><span>Product</span><b>{nm(db.products, p.productId)}</b></div><div><span>Quantity</span><b>{nf(p.qtyKg, 3)} KG</b></div><div><span>Rate</span><b>{inr(p.rate)} / KG</b></div>
        <div><span>Received in</span><b>{nm(db.godowns, p.godownId)}</b></div><div><span>Supplier Bill No.</span><b>{p.billNo || '—'}</b></div><div><span>Status</span><Badge>{d.status}</Badge></div>
        <div><span>Basic Amount</span><b>{inr(p.basicAmount)}</b></div><div><span>Transport + Other</span><b>{inr(p.transport + p.otherExpenses)}</b></div>
        {p.brokerId ? <div><span>Broker / Brokerage</span><b>{nm(db.brokers, p.brokerId)} · {inr(p.brokerageAmount)}</b></div> : <div />}
      </div>
      <SummaryRow items={[{ label: 'Total Payable', value: inr(p.total) }, { label: 'Paid', value: inr(d.paid), tone: 'blue' }, { label: 'Balance', value: inr(Math.max(0, d.outstanding)), tone: 'orange' }, ...(p.brokerId ? [{ label: 'Final Cost (incl. brokerage)', value: inr(p.finalCost), tone: '' }] : [])]} />
      {p.remarks && <p className="muted">Remarks: {p.remarks}</p>}
      {p.attachment && <p><Icon name="file" size={15} /> <a href={p.attachment.dataUrl} download={p.attachment.name}>{p.attachment.name}</a></p>}
      <h4 style={{ margin: '14px 0 6px' }}>Payment history</h4>
      {pays.length ? <table className="table"><thead><tr><th>No.</th><th>Date</th><th>Mode</th><th className="t-right">Amount</th><th /></tr></thead><tbody>{pays.map((x) => <tr key={x.id}><td>{x.no}</td><td>{fmtDate(x.date)}</td><td>{nm(db.paymentModes, x.modeId)}{x.reference ? ` · ${x.reference}` : ''}</td><td className="t-right">{inr(x.amount)}</td><td><button className="icon-btn" onClick={() => setPdoc(x)}><Icon name="print" size={15} /></button></td></tr>)}</tbody></table> : <p className="muted">No payments yet.</p>}
      {yard.length > 0 && <><h4 style={{ margin: '14px 0 6px' }}>Marketing yard</h4>{yard.map((y) => <div key={y.id} className="mini-row"><span>{y.no} · {fmtDate(y.date)} · {y.yardName}</span><b>Sent {nf(y.qtySentKg)} KG{y.qtyReceivedKg !== undefined ? ` · Received ${nf(y.qtyReceivedKg)} KG` : ' · In transit'}</b></div>)}</>}
      <p className="hint" style={{ marginTop: 12 }}>{nm(db.suppliers, p.supplierId)} has {hist.length} purchase(s) with you, totalling {inr(hist.reduce((s, x) => s + x.total, 0))}.</p>
      {pdoc && <DocViewer title="Payment Voucher" html={paymentDocHtml(db, pdoc)} onClose={() => setPdoc(null)} />}
    </Modal>
  );
}

export default function Purchases({ mode }: { mode: 'own' | 'outside' | 'all' }) {
  const db = useDB();
  const [form, setForm] = useState<{ kind: 'own' | 'outside'; rec?: Purchase } | null>(null);
  const [view, setView] = useState<Purchase | null>(null);
  const [print, setPrint] = useState<Purchase | null>(null);
  const [pay, setPay] = useState<string | null>(null);
  const [range, setRange] = useState({ from: '', to: '' });
  const [sup, setSup] = useState(''); const [st, setSt] = useState('');
  useOpenNew(() => setForm({ kind: mode === 'outside' ? 'outside' : 'own' }));
  const ledger = useMemo(() => new Map(buildLedger(db).filter((d) => d.refType === 'purchase').map((d) => [d.refId, d])), [db]);
  const rows = db.purchases.filter((p) => (mode === 'all' || p.kind === mode) && inRange(p.date, range) && (!sup || p.supplierId === sup) && (!st || ledger.get(p.id)?.status === st)).sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
  const L = (p: Purchase): LedgerDoc => ledger.get(p.id)!;
  const totQty = rows.reduce((s, p) => s + p.qtyKg, 0), totAmt = rows.reduce((s, p) => s + p.total, 0), due = rows.reduce((s, p) => s + Math.max(0, L(p)?.outstanding || 0), 0);
  const cols: Column<Purchase>[] = [
    { header: 'Purchase No.', text: (p) => p.no, render: (p) => <><b>{p.no}</b>{mode === 'all' && <span className="cell-sub">{p.kind === 'outside' ? 'Outside' : 'Own'}</span>}</> },
    { header: 'Date', text: (p) => p.date, render: (p) => fmtDate(p.date) },
    { header: 'Supplier', text: (p) => nm(db.suppliers, p.supplierId), render: (p) => <>{nm(db.suppliers, p.supplierId)}{p.brokerId && <span className="cell-sub">via {nm(db.brokers, p.brokerId)}</span>}</> },
    { header: 'Product', text: (p) => nm(db.products, p.productId) },
    { header: 'Quantity', align: 'right', text: (p) => p.qtyKg, render: (p) => `${nf(p.qtyKg, 3)} KG` },
    { header: 'Rate', align: 'right', text: (p) => p.rate, render: (p) => inr(p.rate) },
    { header: 'Total', align: 'right', text: (p) => p.total, render: (p) => <b>{inr(p.total)}</b> },
    { header: 'Paid', align: 'right', text: (p) => L(p)?.paid || 0, render: (p) => inr(L(p)?.paid || 0) },
    { header: 'Balance', align: 'right', text: (p) => L(p)?.outstanding || 0, render: (p) => <span className={(L(p)?.outstanding || 0) > 0.005 ? 'neg' : ''}>{inr(Math.max(0, L(p)?.outstanding || 0))}</span> },
    { header: 'Status', text: (p) => L(p)?.status || '', render: (p) => <Badge>{L(p)?.status || 'Unpaid'}</Badge> },
    { header: '', noExport: true, noSort: true, render: (p) => <RowActions onView={() => setView(p)} onPrint={() => setPrint(p)} onEdit={() => setForm({ kind: p.kind, rec: p })} onDelete={() => confirmDelete(p.no, () => deletePurchase(p.id), 'The stock added by this purchase will be removed.')} /> },
  ];
  const title = mode === 'own' ? 'Onion Purchase' : mode === 'outside' ? 'Outside Purchase' : 'Purchase Invoices';
  return (
    <>
      <PageHeader title={title} subtitle={mode === 'outside' ? 'Onions or other products bought from outside suppliers, usually through a broker.' : mode === 'all' ? 'All purchase bills. Open or print any invoice.' : 'Onions bought for processing. Stock is added to your godown automatically.'}
        actions={<>
          {mode !== 'outside' && <button className="btn btn-primary" onClick={() => setForm({ kind: 'own' })}><Icon name="plus" size={16} />New Purchase</button>}
          {mode !== 'own' && <button className={`btn ${mode === 'outside' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setForm({ kind: 'outside' })}><Icon name="plus" size={16} />New Outside Purchase</button>}
        </>} />
      <SummaryRow items={[{ label: 'Purchases', value: rows.length }, { label: 'Total Quantity', value: `${nf(totQty, 0)} KG`, tone: 'blue' }, { label: 'Total Amount', value: inr(totAmt, 0) }, { label: 'Balance Due', value: inr(due, 0), tone: 'orange' }]} />
      <DataTable rows={rows} columns={cols} exportName={title} title={title} onRowClick={setView}
        filters={<><DateRange value={range} onChange={setRange} /><FilterSelect label="Supplier" value={sup} onChange={setSup} options={db.suppliers.map((s) => ({ value: s.id, label: s.name }))} /><FilterSelect label="Status" value={st} onChange={setSt} options={['Unpaid', 'Partial', 'Paid'].map((v) => ({ value: v, label: v }))} /></>}
        emptyTitle="No purchases yet" emptyText="Record your first purchase. Stock will be added to the godown you choose."
        emptyAction={<button className="btn btn-primary" onClick={() => setForm({ kind: mode === 'outside' ? 'outside' : 'own' })}><Icon name="plus" size={16} />New Purchase</button>} />
      {form && <PurchaseForm kind={form.kind} record={form.rec} onClose={() => setForm(null)} />}
      {view && <PurchaseView p={db.purchases.find((x) => x.id === view.id) || view} onClose={() => setView(null)} onPrint={() => setPrint(view)} onPay={(k) => setPay(k)} />}
      {print && <DocViewer title={`Purchase Invoice ${print.no}`} html={purchaseInvoiceHtml(db, print)} onClose={() => setPrint(null)} />}
      {pay && <PaymentForm presetKey={pay} onClose={() => setPay(null)} />}
    </>
  );
}
