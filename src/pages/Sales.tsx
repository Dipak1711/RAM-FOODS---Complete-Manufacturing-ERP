import { useMemo, useState } from 'react';
import { useDB, peekNumber, useSettings } from '../core/store';
import { DataTable, Column } from '../components/DataTable';
import { Badge, Card, Field, FormGrid, Input, MasterSelect, Modal, NumInput, PageHeader, ReadOnly, RowActions, Section, Select, SummaryRow, Tabs, Textarea, confirmDelete } from '../components/ui';
import { FormModal } from '../components/FormModal';
import { DateRange, FilterSelect, inRange } from '../components/Filters';
import { LineEditor, LineState, linesFrom, newLine } from '../components/LineEditor';
import { DocViewer } from '../components/DocViewer';
import { PaymentForm } from './Accounts';
import { Icon } from '../components/Icon';
import { invoiceTotals, toKg } from '../core/calc';
import { deleteInvoice, deleteSalesOrder, deleteSalesReturn, saveInvoice, saveSalesOrder, saveSalesReturn } from '../core/services';
import { buildLedger } from '../core/ledger';
import { fmtDate, inr, nf, num, round3, todayStr } from '../core/format';
import { nm } from '../core/lookup';
import { salesInvoiceHtml } from '../core/docs';
import { useOpenNew } from '../components/Layout';
import type { SalesInvoice, SalesOrder, SalesReturn, TaxMode } from '../core/types';

function InvoiceForm({ record, fromOrder, onClose }: { record?: SalesInvoice; fromOrder?: SalesOrder; onClose: () => void }) {
  const db = useDB(); const st = useSettings();
  const kgUnit = db.units.find((u) => u.toKg === 1)?.id || '';
  const [f, setF] = useState({
    date: record?.date || todayStr(), customerId: record?.customerId || fromOrder?.customerId || '', dueDate: record?.dueDate || '', vehicleNo: record?.vehicleNo || '',
    discount: (record?.discount ?? '') as string | number, taxMode: (record?.taxMode || (st.gst.enabled ? st.gst.defaultMode : 'none')) as TaxMode, taxRate: (record?.taxRate ?? st.gst.defaultRate) as string | number,
    transport: (record?.transport ?? '') as string | number, paidNow: (record?.paidNow ?? '') as string | number, paymentModeId: record?.paymentModeId || db.paymentModes[0]?.id || '', remarks: record?.remarks || '',
  });
  const [lines, setLines] = useState<LineState[]>(() => record ? linesFrom(record.lines, kgUnit) : fromOrder ? linesFrom(fromOrder.lines, kgUnit) : [newLine(kgUnit, db.godowns.find((g) => /finish/i.test(g.name))?.id || db.godowns[0]?.id || '')]);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const kg = (l: LineState) => toKg(num(l.qty), db.units.find((u) => u.id === l.unitId)?.toKg || 1);
  const t = invoiceTotals(lines.map((l) => ({ qtyKg: kg(l), rate: num(l.rate) })), num(f.discount), f.taxMode, num(f.taxRate), num(f.transport));
  const others = record ? db.payments.filter((p) => p.refType === 'sale' && p.refId === record.id && p.autoRef !== `sale-init:${record.id}`).reduce((s, p) => s + p.amount, 0) : 0;
  return (
    <FormModal title={record ? `Edit Invoice ${record.no}` : 'New Sales Invoice'} size="xl" onClose={onClose}
      onSubmit={() => { saveInvoice({ id: record?.id, date: f.date, customerId: f.customerId, orderId: record?.orderId || fromOrder?.id, lines: lines.map((l) => ({ id: l.id, productId: l.productId, godownId: l.godownId, qty: num(l.qty), unitId: l.unitId, rate: num(l.rate) })), discount: num(f.discount), taxMode: f.taxMode, taxRate: num(f.taxRate), transport: num(f.transport), paidNow: num(f.paidNow), paymentModeId: f.paymentModeId, dueDate: f.dueDate, vehicleNo: f.vehicleNo, remarks: f.remarks }); return 'Invoice saved and stock reduced.'; }}>
      <Section title="Customer">
        <FormGrid cols={4}>
          <Field label="Invoice No."><ReadOnly>{record?.no || peekNumber('invoice')}</ReadOnly></Field>
          <Field label="Invoice Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
          <Field label="Customer" required span={2}><MasterSelect master="customers" value={f.customerId} onChange={set('customerId')} /></Field>
          <Field label="Due Date"><Input type="date" value={f.dueDate} onChange={set('dueDate')} /></Field>
          <Field label="Vehicle No."><Input value={f.vehicleNo} onChange={(v) => set('vehicleNo')(v.toUpperCase())} /></Field>
        </FormGrid>
      </Section>
      <Section title="Products"><LineEditor lines={lines} onChange={setLines} excludeRef={record ? { refType: 'sale', refId: record.id } : undefined} /></Section>
      <Section title="Charges & payment">
        <FormGrid cols={4}>
          <Field label="Subtotal"><ReadOnly>{inr(t.subtotal)}</ReadOnly></Field>
          <Field label="Discount (₹)"><NumInput value={f.discount} onChange={set('discount')} /></Field>
          <Field label="Tax Type"><Select value={f.taxMode} onChange={set('taxMode')} placeholder="Select" options={[{ value: 'none', label: 'No tax' }, { value: 'gst', label: 'GST (CGST + SGST)' }, { value: 'igst', label: 'IGST' }]} /></Field>
          <Field label="Tax Rate (%)"><NumInput value={f.taxRate} onChange={set('taxRate')} disabled={f.taxMode === 'none'} /></Field>
          <Field label="Tax Amount"><ReadOnly>{inr(t.taxAmount)}</ReadOnly></Field>
          <Field label="Transport Charges (₹)"><NumInput value={f.transport} onChange={set('transport')} /></Field>
          <Field label="Total Amount" span={2}><ReadOnly strong>{inr(t.total)}</ReadOnly></Field>
          <Field label="Received Now (₹)" hint="Leave empty if unpaid"><NumInput value={f.paidNow} onChange={set('paidNow')} /></Field>
          <Field label="Payment Mode"><MasterSelect master="paymentModes" value={f.paymentModeId} onChange={set('paymentModeId')} /></Field>
          <Field label="Balance"><ReadOnly>{inr(Math.max(0, t.total - num(f.paidNow) - others))}</ReadOnly></Field>
          <Field label="Remarks"><Input value={f.remarks} onChange={set('remarks')} /></Field>
        </FormGrid>
      </Section>
    </FormModal>
  );
}

function OrderForm({ record, onClose }: { record?: SalesOrder; onClose: () => void }) {
  const db = useDB();
  const kgUnit = db.units.find((u) => u.toKg === 1)?.id || '';
  const [f, setF] = useState({ date: record?.date || todayStr(), customerId: record?.customerId || '', expectedDate: record?.expectedDate || '', status: (record?.status || 'Open') as SalesOrder['status'], remarks: record?.remarks || '' });
  const [lines, setLines] = useState<LineState[]>(() => record ? linesFrom(record.lines, kgUnit) : [newLine(kgUnit, db.godowns[0]?.id || '')]);
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  const total = lines.reduce((s, l) => s + toKg(num(l.qty), db.units.find((u) => u.id === l.unitId)?.toKg || 1) * num(l.rate), 0);
  return (
    <FormModal title={record ? `Edit Order ${record.no}` : 'New Sales Order'} size="xl" onClose={onClose}
      onSubmit={() => { saveSalesOrder({ id: record?.id, date: f.date, customerId: f.customerId, expectedDate: f.expectedDate, status: f.status, remarks: f.remarks, lines: lines.map((l) => ({ id: l.id, productId: l.productId, godownId: l.godownId, qty: num(l.qty), unitId: l.unitId, rate: num(l.rate) })) }); return 'Sales order saved. Stock is reserved for open orders.'; }}>
      <FormGrid cols={4}>
        <Field label="Order No."><ReadOnly>{record?.no || peekNumber('salesOrder')}</ReadOnly></Field>
        <Field label="Order Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
        <Field label="Customer" required span={2}><MasterSelect master="customers" value={f.customerId} onChange={set('customerId')} /></Field>
        <Field label="Expected Delivery"><Input type="date" value={f.expectedDate} onChange={set('expectedDate')} /></Field>
        <Field label="Status"><Select value={f.status} onChange={set('status')} placeholder="Select" options={[{ value: 'Open', label: 'Open' }, { value: 'Invoiced', label: 'Invoiced' }, { value: 'Cancelled', label: 'Cancelled' }]} /></Field>
        <Field label="Remarks" span={2}><Input value={f.remarks} onChange={set('remarks')} /></Field>
      </FormGrid>
      <div style={{ height: 14 }} />
      <LineEditor lines={lines} onChange={setLines} checkStock={false} />
      <p style={{ textAlign: 'right' }}>Order value: <b>{inr(total)}</b></p>
    </FormModal>
  );
}

export function SalesOrders() {
  const db = useDB();
  const [form, setForm] = useState<SalesOrder | null | undefined>(undefined);
  const [inv, setInv] = useState<SalesOrder | null>(null);
  const rows = [...db.salesOrders].sort((a, b) => b.date.localeCompare(a.date));
  const val = (o: SalesOrder) => o.lines.reduce((s, l) => s + l.amount, 0);
  const cols: Column<SalesOrder>[] = [
    { header: 'Order No.', text: (o) => o.no, render: (o) => <b>{o.no}</b> }, { header: 'Date', text: (o) => o.date, render: (o) => fmtDate(o.date) }, { header: 'Customer', text: (o) => nm(db.customers, o.customerId) },
    { header: 'Products', text: (o) => o.lines.map((l) => nm(db.products, l.productId)).join(', ') }, { header: 'Quantity', align: 'right', text: (o) => o.lines.reduce((s, l) => s + l.qtyKg, 0), render: (o) => `${nf(o.lines.reduce((s, l) => s + l.qtyKg, 0), 0)} KG` },
    { header: 'Value', align: 'right', text: val, render: (o) => inr(val(o)) }, { header: 'Delivery', text: (o) => o.expectedDate || '', render: (o) => fmtDate(o.expectedDate) }, { header: 'Status', text: (o) => o.status, render: (o) => <Badge>{o.status}</Badge> },
    { header: '', noExport: true, noSort: true, render: (o) => <RowActions extra={o.status === 'Open' ? <button className="btn btn-outline btn-sm" onClick={(e) => { e.stopPropagation(); setInv(o); }}>Create Invoice</button> : null} onEdit={() => setForm(o)} onDelete={() => confirmDelete(o.no, () => deleteSalesOrder(o.id))} /> },
  ];
  useOpenNew(() => setForm(null));
  return (
    <>
      <PageHeader title="Sales Orders" subtitle="Customer orders. Stock is reserved until you create the invoice." actions={<button className="btn btn-primary" onClick={() => setForm(null)}><Icon name="plus" size={16} />New Sales Order</button>} />
      <DataTable rows={rows} columns={cols} exportName="Sales Orders" title="Sales Orders" onRowClick={setForm} emptyTitle="No sales orders yet" emptyText="Record customer orders to reserve stock before invoicing." emptyAction={<button className="btn btn-primary" onClick={() => setForm(null)}>New Sales Order</button>} />
      {form !== undefined && <OrderForm record={form || undefined} onClose={() => setForm(undefined)} />}
      {inv && <InvoiceForm fromOrder={inv} onClose={() => setInv(null)} />}
    </>
  );
}

export function SalesInvoices() {
  const db = useDB();
  const [form, setForm] = useState<SalesInvoice | null | undefined>(undefined);
  const [view, setView] = useState<SalesInvoice | null>(null);
  const [print, setPrint] = useState<SalesInvoice | null>(null);
  const [pay, setPay] = useState<string | null>(null);
  const [tab, setTab] = useState('invoices');
  const [range, setRange] = useState({ from: '', to: '' }); const [cust, setCust] = useState(''); const [prod, setProd] = useState(''); const [stt, setStt] = useState('');
  useOpenNew(() => setForm(null));
  const ledger = useMemo(() => new Map(buildLedger(db).filter((d) => d.refType === 'sale').map((d) => [d.refId, d])), [db]);
  const rows = db.salesInvoices.filter((s) => inRange(s.date, range) && (!cust || s.customerId === cust) && (!prod || s.lines.some((l) => l.productId === prod)) && (!stt || ledger.get(s.id)?.status === stt)).sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
  const L = (s: SalesInvoice) => ledger.get(s.id);
  const cols: Column<SalesInvoice>[] = [
    { header: 'Invoice No.', text: (s) => s.no, render: (s) => <b>{s.no}</b> }, { header: 'Date', text: (s) => s.date, render: (s) => fmtDate(s.date) }, { header: 'Customer', text: (s) => nm(db.customers, s.customerId) },
    { header: 'Items', text: (s) => s.lines.map((l) => nm(db.products, l.productId)).join(', ') }, { header: 'Quantity', align: 'right', text: (s) => s.lines.reduce((a, l) => a + l.qtyKg, 0), render: (s) => `${nf(s.lines.reduce((a, l) => a + l.qtyKg, 0), 0)} KG` },
    { header: 'Total', align: 'right', text: (s) => s.total, render: (s) => <b>{inr(s.total)}</b> }, { header: 'Received', align: 'right', text: (s) => L(s)?.paid || 0, render: (s) => inr(L(s)?.paid || 0) },
    { header: 'Balance', align: 'right', text: (s) => L(s)?.outstanding || 0, render: (s) => <span className={(L(s)?.outstanding || 0) > 0.005 ? 'neg' : ''}>{inr(Math.max(0, L(s)?.outstanding || 0))}</span> },
    { header: 'Status', text: (s) => L(s)?.status || '', render: (s) => <Badge>{L(s)?.status || 'Unpaid'}</Badge> },
    { header: '', noExport: true, noSort: true, render: (s) => <RowActions onView={() => setView(s)} onPrint={() => setPrint(s)} onEdit={() => setForm(s)} onDelete={() => confirmDelete(s.no, () => deleteInvoice(s.id), 'Stock will be added back.')} /> },
  ];
  const byCustomer = useMemo(() => { const m = new Map<string, { id: string; name: string; invoices: number; qty: number; value: number; due: number }>(); rows.forEach((s) => { const x = m.get(s.customerId) || { id: s.customerId, name: nm(db.customers, s.customerId), invoices: 0, qty: 0, value: 0, due: 0 }; x.invoices++; x.qty += s.lines.reduce((a, l) => a + l.qtyKg, 0); x.value += s.total; x.due += Math.max(0, L(s)?.outstanding || 0); m.set(s.customerId, x); }); return [...m.values()].sort((a, b) => b.value - a.value); }, [rows, db]);
  const byProduct = useMemo(() => { const m = new Map<string, { id: string; name: string; qty: number; value: number }>(); rows.forEach((s) => s.lines.forEach((l) => { const x = m.get(l.productId) || { id: l.productId, name: nm(db.products, l.productId), qty: 0, value: 0 }; x.qty += l.qtyKg; x.value += l.amount; m.set(l.productId, x); })); return [...m.values()].sort((a, b) => b.value - a.value); }, [rows, db]);
  const tot = rows.reduce((s, x) => s + x.total, 0), due = rows.reduce((s, x) => s + Math.max(0, L(x)?.outstanding || 0), 0);
  const v = view ? db.salesInvoices.find((x) => x.id === view.id) || view : null;
  const vd = v ? L(v) : undefined;
  return (
    <>
      <PageHeader title="Sales Invoices" subtitle="Create invoices. Stock is reduced automatically and receivables are updated." actions={<button className="btn btn-primary" onClick={() => setForm(null)}><Icon name="plus" size={16} />New Invoice</button>} />
      <SummaryRow items={[{ label: 'Invoices', value: rows.length }, { label: 'Sales Value', value: inr(tot, 0) }, { label: 'Balance to Receive', value: inr(due, 0), tone: 'orange' }]} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'invoices', label: 'Invoices' }, { id: 'customer', label: 'Customer-wise Sales' }, { id: 'product', label: 'Product-wise Sales' }]} />
      <div className="filters"><DateRange value={range} onChange={setRange} /><FilterSelect label="Customer" value={cust} onChange={setCust} options={db.customers.map((c) => ({ value: c.id, label: c.name }))} /><FilterSelect label="Product" value={prod} onChange={setProd} options={db.products.map((p) => ({ value: p.id, label: p.name }))} />{tab === 'invoices' && <FilterSelect label="Status" value={stt} onChange={setStt} options={['Unpaid', 'Partial', 'Paid'].map((x) => ({ value: x, label: x }))} />}</div>
      {tab === 'invoices' && <DataTable rows={rows} columns={cols} exportName="Sales Invoices" title="Sales Report" onRowClick={setView} emptyTitle="No invoices yet" emptyText="Create your first sales invoice. Stock will be deducted from the godown you choose." emptyAction={<button className="btn btn-primary" onClick={() => setForm(null)}>New Invoice</button>} />}
      {tab === 'customer' && <DataTable rows={byCustomer} exportName="Customer-wise Sales" title="Customer-wise Sales" columns={[{ header: 'Customer', text: (x) => x.name, render: (x) => <b>{x.name}</b> }, { header: 'Invoices', align: 'right', text: (x) => x.invoices }, { header: 'Quantity', align: 'right', text: (x) => x.qty, render: (x) => `${nf(x.qty, 0)} KG` }, { header: 'Sales Value', align: 'right', text: (x) => x.value, render: (x) => inr(x.value) }, { header: 'Outstanding', align: 'right', text: (x) => x.due, render: (x) => <span className={x.due > 0 ? 'neg' : ''}>{inr(x.due)}</span> }]} />}
      {tab === 'product' && <DataTable rows={byProduct} exportName="Product-wise Sales" title="Product-wise Sales" columns={[{ header: 'Product', text: (x) => x.name, render: (x) => <b>{x.name}</b> }, { header: 'Quantity Sold', align: 'right', text: (x) => x.qty, render: (x) => `${nf(x.qty, 0)} KG` }, { header: 'Sales Value', align: 'right', text: (x) => x.value, render: (x) => inr(x.value) }, { header: 'Avg Rate / KG', align: 'right', text: (x) => (x.qty ? x.value / x.qty : 0), render: (x) => inr(x.qty ? x.value / x.qty : 0) }]} />}
      {form !== undefined && <InvoiceForm record={form || undefined} onClose={() => setForm(undefined)} />}
      {v && vd && (
        <Modal title={`Invoice ${v.no}`} size="lg" onClose={() => setView(null)} footer={<><button className="btn btn-ghost" onClick={() => setView(null)}>Close</button>{vd.outstanding > 0.005 && <button className="btn btn-orange" onClick={() => setPay(vd.key)}>Receive Payment</button>}<button className="btn btn-primary" onClick={() => setPrint(v)}><Icon name="print" size={16} />Print / PDF</button></>}>
          <div className="detail-grid"><div><span>Customer</span><b>{nm(db.customers, v.customerId)}</b></div><div><span>Date</span><b>{fmtDate(v.date)}</b></div><div><span>Status</span><Badge>{vd.status}</Badge></div></div>
          <table className="table"><thead><tr><th>Product</th><th>Godown</th><th className="t-right">Qty</th><th className="t-right">Rate</th><th className="t-right">Amount</th></tr></thead><tbody>{v.lines.map((l) => <tr key={l.id}><td>{nm(db.products, l.productId)}</td><td>{nm(db.godowns, l.godownId)}</td><td className="t-right">{nf(l.qtyKg, 3)} KG</td><td className="t-right">{inr(l.rate)}</td><td className="t-right">{inr(l.amount)}</td></tr>)}</tbody></table>
          <div style={{ height: 12 }} />
          <SummaryRow items={[{ label: 'Subtotal', value: inr(v.subtotal) }, { label: 'Discount', value: inr(v.discount) }, { label: 'Tax', value: inr(v.taxAmount) }, { label: 'Total', value: inr(v.total) }, { label: 'Received', value: inr(vd.paid), tone: 'blue' }, { label: 'Balance', value: inr(Math.max(0, vd.outstanding)), tone: 'orange' }]} />
        </Modal>
      )}
      {print && <DocViewer title={`Invoice ${print.no}`} html={salesInvoiceHtml(db, print)} onClose={() => setPrint(null)} />}
      {pay && <PaymentForm presetKey={pay} onClose={() => setPay(null)} />}
    </>
  );
}

function ReturnForm({ onClose }: { onClose: () => void }) {
  const db = useDB();
  const [f, setF] = useState({ date: todayStr(), invoiceId: '', reason: '', remarks: '' });
  const [qty, setQty] = useState<Record<string, string>>({});
  const inv = db.salesInvoices.find((i) => i.id === f.invoiceId);
  const done = (productId: string) => db.salesReturns.filter((r) => r.invoiceId === f.invoiceId).flatMap((r) => r.lines).filter((l) => l.productId === productId).reduce((s, l) => s + l.qtyKg, 0);
  const factor = inv && inv.subtotal > 0 ? 1 - inv.discount / inv.subtotal : 1;
  const credit = inv ? inv.lines.reduce((s, l) => s + num(qty[l.id]) * l.rate, 0) * factor * (1 + (inv.taxMode === 'none' ? 0 : inv.taxRate) / 100) : 0;
  return (
    <FormModal title="New Sales Return" size="lg" onClose={onClose}
      onSubmit={() => { const kg = db.units.find((u) => u.toKg === 1)?.id || ''; saveSalesReturn({ date: f.date, invoiceId: f.invoiceId, reason: f.reason, remarks: f.remarks, lines: (inv?.lines || []).map((l) => ({ id: undefined, productId: l.productId, godownId: l.godownId, qty: num(qty[l.id]), unitId: kg, rate: l.rate })) }); return 'Sales return saved. Stock added back and amount credited.'; }}>
      <FormGrid cols={3}>
        <Field label="Return No."><ReadOnly>{peekNumber('salesReturn')}</ReadOnly></Field>
        <Field label="Date" required><Input type="date" value={f.date} onChange={(v) => setF({ ...f, date: v })} /></Field>
        <Field label="Sales Invoice" required><Select value={f.invoiceId} onChange={(v) => { setF({ ...f, invoiceId: v }); setQty({}); }} options={db.salesInvoices.map((i) => ({ value: i.id, label: `${i.no} · ${nm(db.customers, i.customerId)} · ${inr(i.total, 0)}` }))} placeholder="Select invoice" /></Field>
        <Field label="Reason" span={3}><Input value={f.reason} onChange={(v) => setF({ ...f, reason: v })} placeholder="e.g. Quality issue, wrong item" /></Field>
      </FormGrid>
      {inv && (
        <div className="lines" style={{ marginTop: 14 }}>
          <table><thead><tr><th>Product</th><th>Godown (returned to)</th><th className="t-right">Sold</th><th className="t-right">Already Returned</th><th style={{ width: 140 }}>Return Qty (KG)</th></tr></thead>
            <tbody>{inv.lines.map((l) => <tr key={l.id}><td>{nm(db.products, l.productId)}</td><td>{nm(db.godowns, l.godownId)}</td><td className="t-right">{nf(l.qtyKg, 3)}</td><td className="t-right">{nf(done(l.productId), 3)}</td><td><NumInput value={qty[l.id] ?? ''} onChange={(v) => setQty({ ...qty, [l.id]: v })} /></td></tr>)}</tbody></table>
          <div className="foot"><span /> <span>Credit to customer: <b>{inr(credit)}</b></span></div>
        </div>
      )}
    </FormModal>
  );
}

export function SalesReturns() {
  const db = useDB();
  const [form, setForm] = useState(false);
  const rows = [...db.salesReturns].sort((a, b) => b.date.localeCompare(a.date));
  const cols: Column<SalesReturn>[] = [
    { header: 'Return No.', text: (r) => r.no, render: (r) => <b>{r.no}</b> }, { header: 'Date', text: (r) => r.date, render: (r) => fmtDate(r.date) }, { header: 'Invoice', text: (r) => db.salesInvoices.find((i) => i.id === r.invoiceId)?.no || '—' },
    { header: 'Customer', text: (r) => nm(db.customers, r.customerId) }, { header: 'Items', text: (r) => r.lines.map((l) => `${nm(db.products, l.productId)} ${nf(l.qtyKg, 2)} KG`).join(', ') },
    { header: 'Credit Amount', align: 'right', text: (r) => r.amount, render: (r) => <b>{inr(r.amount)}</b> }, { header: 'Reason', text: (r) => r.reason || '—' },
    { header: '', noExport: true, noSort: true, render: (r) => <RowActions onDelete={() => confirmDelete(r.no, () => deleteSalesReturn(r.id), 'Returned stock will be removed again.')} /> },
  ];
  useOpenNew(() => setForm(true));
  return (
    <>
      <PageHeader title="Sales Returns" subtitle="Goods returned by customers. Stock is added back and the customer's balance is reduced." actions={<button className="btn btn-primary" disabled={!db.salesInvoices.length} onClick={() => setForm(true)}><Icon name="plus" size={16} />New Sales Return</button>} />
      <DataTable rows={rows} columns={cols} exportName="Sales Returns" title="Sales Returns" emptyTitle="No sales returns" emptyText={db.salesInvoices.length ? 'Record a return when a customer sends goods back.' : 'Create a sales invoice first.'} />
      {form && <ReturnForm onClose={() => setForm(false)} />}
    </>
  );
}
export { Card, Textarea, round3 };
