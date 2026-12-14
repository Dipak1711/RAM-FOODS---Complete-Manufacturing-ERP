import { useMemo, useState } from 'react';
import { useDB, peekNumber } from '../core/store';
import { DataTable, Column } from '../components/DataTable';
import { Badge, Card, Field, FormGrid, Input, MasterSelect, NumInput, PageHeader, ReadOnly, RowActions, Select, SummaryRow, Textarea, confirmDelete } from '../components/ui';
import { FormModal } from '../components/FormModal';
import { DateRange, FilterSelect, inRange } from '../components/Filters';
import { MasterManager } from './MasterManager';
import { PurchaseForm } from './Purchases';
import { PaymentForm } from './Accounts';
import { DocViewer } from '../components/DocViewer';
import { buildLedger } from '../core/ledger';
import { deleteBrokerOrder, saveBrokerOrder } from '../core/services';
import { fmtDate, inr, nf, num, todayStr } from '../core/format';
import { nm } from '../core/lookup';
import { paymentDocHtml } from '../core/docs';
import { useOpenNew } from '../components/Layout';
import { Icon } from '../components/Icon';
import type { BrokerOrder, BrokerOrderStatus, Payment } from '../core/types';

export function BrokerList() {
  const db = useDB();
  const ledger = useMemo(() => buildLedger(db).filter((d) => d.refType === 'brokerage'), [db]);
  return (
    <>
      <PageHeader title="Brokers" subtitle="Brokers who arrange outside purchases for you, and their commission terms." />
      <MasterManager master="brokers" extraColumns={[
        { header: 'Purchases', align: 'right', text: (b: any) => db.purchases.filter((p) => p.brokerId === b.id).length },
        { header: 'Pending Commission', align: 'right', text: (b: any) => ledger.filter((d) => d.partyId === b.id).reduce((s, d) => s + d.outstanding, 0), render: (b: any) => inr(ledger.filter((d) => d.partyId === b.id).reduce((s, d) => s + Math.max(0, d.outstanding), 0)) },
      ]} />
    </>
  );
}

function OrderForm({ record, onClose }: { record?: BrokerOrder; onClose: () => void }) {
  const db = useDB();
  const [f, setF] = useState({ date: record?.date || todayStr(), brokerId: record?.brokerId || '', productId: record?.productId || db.products.find((p) => /red/i.test(p.name))?.id || '', qty: (record?.qtyKg ?? '') as string | number, expectedRate: (record?.expectedRate ?? '') as string | number, deliveryDate: record?.deliveryDate || '', status: (record?.status || 'Open') as BrokerOrderStatus, remarks: record?.remarks || '' });
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  return (
    <FormModal title={record ? `Edit Requirement ${record.no}` : 'New Broker Requirement'} size="md" onClose={onClose}
      onSubmit={() => { saveBrokerOrder({ id: record?.id, date: f.date, brokerId: f.brokerId, productId: f.productId, qtyKg: num(f.qty), expectedRate: num(f.expectedRate), deliveryDate: f.deliveryDate, status: f.status, remarks: f.remarks }); return 'Requirement saved.'; }}>
      <FormGrid cols={2}>
        <Field label="Order No."><ReadOnly>{record?.no || peekNumber('brokerOrder')}</ReadOnly></Field>
        <Field label="Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
        <Field label="Broker" required><MasterSelect master="brokers" value={f.brokerId} onChange={set('brokerId')} /></Field>
        <Field label="Required Product" required><MasterSelect master="products" value={f.productId} onChange={set('productId')} defaults={{ categoryId: db.categories.find((c) => c.kind === 'raw')?.id }} /></Field>
        <Field label="Required Quantity (KG)" required><NumInput value={f.qty} onChange={set('qty')} /></Field>
        <Field label="Expected Rate (₹ / KG)"><NumInput value={f.expectedRate} onChange={set('expectedRate')} /></Field>
        <Field label="Delivery Date"><Input type="date" value={f.deliveryDate} onChange={set('deliveryDate')} /></Field>
        <Field label="Status"><Select value={f.status} onChange={set('status')} placeholder="Select" options={(['Open', 'In Progress', 'Fulfilled', 'Cancelled'] as const).map((s) => ({ value: s, label: s }))} /></Field>
        <Field label="Remarks" span={2}><Textarea value={f.remarks} onChange={set('remarks')} /></Field>
      </FormGrid>
      <p className="hint">Status changes automatically as you record purchases against this requirement.</p>
    </FormModal>
  );
}

export function BrokerOrders() {
  const db = useDB();
  const [form, setForm] = useState<BrokerOrder | null | undefined>(undefined);
  const [buy, setBuy] = useState<BrokerOrder | null>(null);
  const [range, setRange] = useState({ from: '', to: '' }); const [broker, setBroker] = useState('');
  useOpenNew(() => setForm(null));
  const got = (o: BrokerOrder) => db.purchases.filter((p) => p.brokerOrderId === o.id).reduce((s, p) => s + p.qtyKg, 0);
  const rows = db.brokerOrders.filter((o) => inRange(o.date, range) && (!broker || o.brokerId === broker)).sort((a, b) => b.date.localeCompare(a.date));
  const cols: Column<BrokerOrder>[] = [
    { header: 'Order No.', text: (o) => o.no, render: (o) => <b>{o.no}</b> }, { header: 'Date', text: (o) => o.date, render: (o) => fmtDate(o.date) }, { header: 'Broker', text: (o) => nm(db.brokers, o.brokerId) },
    { header: 'Product', text: (o) => nm(db.products, o.productId) }, { header: 'Required', align: 'right', text: (o) => o.qtyKg, render: (o) => `${nf(o.qtyKg, 0)} KG` },
    { header: 'Received', align: 'right', text: (o) => got(o), render: (o) => `${nf(got(o), 0)} KG` }, { header: 'Exp. Rate', align: 'right', text: (o) => o.expectedRate, render: (o) => inr(o.expectedRate) },
    { header: 'Delivery', text: (o) => o.deliveryDate || '', render: (o) => fmtDate(o.deliveryDate) }, { header: 'Status', text: (o) => o.status, render: (o) => <Badge>{o.status}</Badge> },
    { header: '', noExport: true, noSort: true, render: (o) => <RowActions extra={o.status !== 'Cancelled' && o.status !== 'Fulfilled' ? <button className="btn btn-outline btn-sm" onClick={(e) => { e.stopPropagation(); setBuy(o); }}>Record Purchase</button> : null} onEdit={() => setForm(o)} onDelete={() => confirmDelete(o.no, () => deleteBrokerOrder(o.id))} /> },
  ];
  return (
    <>
      <PageHeader title="Broker Orders" subtitle="Products you need from outside. The broker arranges the supplier." actions={<button className="btn btn-primary" onClick={() => setForm(null)}><Icon name="plus" size={16} />New Requirement</button>} />
      <DataTable rows={rows} columns={cols} exportName="Broker Orders" title="Broker Orders" onRowClick={setForm}
        filters={<><DateRange value={range} onChange={setRange} /><FilterSelect label="Broker" value={broker} onChange={setBroker} options={db.brokers.map((b) => ({ value: b.id, label: b.name }))} /></>}
        emptyTitle="No broker requirements yet" emptyText="Create a requirement when you need Red Onion or other products from outside." emptyAction={<button className="btn btn-primary" onClick={() => setForm(null)}>New Requirement</button>} />
      {form !== undefined && <OrderForm record={form || undefined} onClose={() => setForm(undefined)} />}
      {buy && <PurchaseForm kind="outside" preset={{ brokerId: buy.brokerId, brokerOrderId: buy.id, productId: buy.productId, qty: Math.max(0, buy.qtyKg - got(buy)), rate: buy.expectedRate }} onClose={() => setBuy(null)} />}
    </>
  );
}

export function BrokerageLedger() {
  const db = useDB();
  const [broker, setBroker] = useState('');
  const [pay, setPay] = useState<string | null>(null);
  const [doc, setDoc] = useState<Payment | null>(null);
  const ledger = useMemo(() => buildLedger(db).filter((d) => d.refType === 'brokerage'), [db]);
  const summary = db.brokers.map((b) => {
    const mine = ledger.filter((d) => d.partyId === b.id);
    const purchases = db.purchases.filter((p) => p.brokerId === b.id);
    return { id: b.id, name: b.name, purchases: purchases.length, qty: purchases.reduce((s, p) => s + p.qtyKg, 0), value: purchases.reduce((s, p) => s + p.basicAmount, 0), earned: mine.reduce((s, d) => s + d.total, 0), paid: mine.reduce((s, d) => s + d.paid, 0), pending: mine.reduce((s, d) => s + Math.max(0, d.outstanding), 0) };
  }).filter((s) => s.purchases || s.earned);
  const tot = (k: 'earned' | 'paid' | 'pending') => summary.reduce((s, x) => s + x[k], 0);
  // detailed ledger for selected broker
  type Line = { id: string; date: string; no: string; desc: string; debit: number; credit: number; pay?: Payment; balance: number; docKey?: string; pending?: number };
  const lines: Line[] = useMemo(() => {
    if (!broker) return [];
    const raw: Omit<Line, 'balance'>[] = [];
    db.brokerage.filter((b) => b.brokerId === broker).forEach((b) => { const p = db.purchases.find((x) => x.id === b.purchaseId); const d = ledger.find((x) => x.refId === b.id); raw.push({ id: b.id, date: b.date, no: b.no, desc: `Brokerage on ${p?.no || ''} · ${nf(b.qtyKg, 0)} KG @ ${b.type === 'percent' ? b.rate + '%' : b.type === 'perKg' ? '₹' + b.rate + '/KG' : 'fixed'}`, credit: b.amount, debit: 0, docKey: d?.key, pending: d?.outstanding }); });
    db.payments.filter((p) => p.refType === 'brokerage' && p.partyId === broker).forEach((p) => raw.push({ id: p.id, date: p.date, no: p.no, desc: `Commission paid (${nm(db.paymentModes, p.modeId)})`, credit: 0, debit: p.amount, pay: p }));
    raw.sort((a, b) => a.date.localeCompare(b.date) || (b.credit ? 1 : -1));
    let bal = 0; return raw.map((r) => ({ ...r, balance: (bal += r.credit - r.debit) }));
  }, [db, broker, ledger]);
  const cols: Column<(typeof summary)[number]>[] = [
    { header: 'Broker', text: (s) => s.name, render: (s) => <b>{s.name}</b> }, { header: 'Purchases', align: 'right', text: (s) => s.purchases }, { header: 'Quantity', align: 'right', text: (s) => s.qty, render: (s) => `${nf(s.qty, 0)} KG` },
    { header: 'Purchase Value', align: 'right', text: (s) => s.value, render: (s) => inr(s.value) }, { header: 'Commission Earned', align: 'right', text: (s) => s.earned, render: (s) => inr(s.earned) },
    { header: 'Commission Paid', align: 'right', text: (s) => s.paid, render: (s) => inr(s.paid) }, { header: 'Pending', align: 'right', text: (s) => s.pending, render: (s) => <b className={s.pending > 0 ? 'neg' : ''}>{inr(s.pending)}</b> },
    { header: '', noExport: true, noSort: true, render: (s) => <button className="btn btn-ghost btn-sm" onClick={() => setBroker(s.id)}>Ledger</button> },
  ];
  const lcols: Column<Line>[] = [
    { header: 'Date', text: (l) => l.date, render: (l) => fmtDate(l.date) }, { header: 'No.', text: (l) => l.no }, { header: 'Details', text: (l) => l.desc },
    { header: 'Commission (Cr)', align: 'right', text: (l) => l.credit, render: (l) => (l.credit ? inr(l.credit) : '') }, { header: 'Paid (Dr)', align: 'right', text: (l) => l.debit, render: (l) => (l.debit ? inr(l.debit) : '') },
    { header: 'Balance Due', align: 'right', text: (l) => l.balance, render: (l) => <b>{inr(l.balance)}</b> },
    { header: '', noExport: true, noSort: true, render: (l) => l.pay ? <RowActions onPrint={() => setDoc(l.pay!)} /> : (l.pending || 0) > 0.005 ? <button className="btn btn-primary btn-sm" onClick={() => setPay(l.docKey!)}>Pay</button> : null },
  ];
  return (
    <>
      <PageHeader title="Brokerage Ledger" subtitle="Commission earned by brokers, paid and pending." />
      <SummaryRow items={[{ label: 'Commission Earned', value: inr(tot('earned'), 0) }, { label: 'Commission Paid', value: inr(tot('paid'), 0), tone: 'blue' }, { label: 'Pending Commission', value: inr(tot('pending'), 0), tone: 'orange' }]} />
      <div className="filters"><FilterSelect label="Broker ledger" value={broker} onChange={setBroker} options={db.brokers.map((b) => ({ value: b.id, label: b.name }))} /></div>
      {broker ? (
        <Card title={`Ledger – ${nm(db.brokers, broker)}`} pad={false}><DataTable rows={lines} columns={lcols} search={false} exportName={`Broker Ledger ${nm(db.brokers, broker)}`} title={`Broker Ledger – ${nm(db.brokers, broker)}`} emptyTitle="No entries for this broker" /></Card>
      ) : <DataTable rows={summary} columns={cols} exportName="Broker Commission" title="Broker Commission Report" emptyTitle="No brokerage yet" emptyText="Brokerage is recorded automatically when you save an outside purchase with a broker." />}
      {pay && <PaymentForm presetKey={pay} onClose={() => setPay(null)} />}
      {doc && <DocViewer title="Brokerage Voucher" html={paymentDocHtml(db, doc)} onClose={() => setDoc(null)} />}
    </>
  );
}
