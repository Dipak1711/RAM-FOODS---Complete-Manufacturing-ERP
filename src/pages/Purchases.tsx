import { useMemo, useState } from 'react';
import { useDB, useSettings, peekNumber, fail } from '../core/store';
import { DataTable, Column } from '../components/DataTable';
import { Badge, Field, FileInput, FormGrid, Input, MasterSelect, Modal, NumInput, PageHeader, ReadOnly, RowActions, Section, Select, Toggle, SummaryRow, confirmDelete } from '../components/ui';
import { FormModal } from '../components/FormModal';
import { DateRange, FilterSelect, inRange } from '../components/Filters';
import { DocViewer } from '../components/DocViewer';
import { Icon } from '../components/Icon';
import { brokerageAmount, purchaseTotals, statusOf, toKg } from '../core/calc';
import { deletePurchase, savePurchase } from '../core/services';
import { buildLedger, LedgerDoc } from '../core/ledger';
import { fmtDate, inr, nf, num, round2, todayStr } from '../core/format';
import { nm } from '../core/lookup';
import { purchaseInvoiceHtml, paymentDocHtml, chequeHtml } from '../core/docs';
import { exportExcel, printHtml, reportHtml } from '../core/export';
import { PaymentForm } from './Accounts';
import { PaymentDetails } from '../components/PaymentDetails';
import { payChannel } from '../core/paymode';
import { useOpenNew } from '../components/Layout';
import type { CommissionType, Purchase } from '../core/types';

export function PurchaseForm({ kind, record, onClose, preset }: { kind: 'own' | 'outside'; record?: Purchase; onClose: () => void; preset?: Partial<{ brokerId: string; productId: string; qty: number; rate: number }> }) {
  const db = useDB();
  const settings = useSettings();
  const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const bagDefault = (pid?: string) => db.products.find((p) => p.id === pid)?.defaultBagWeightKg || settings.bag.defaultWeightKg || '';
  const unitKg = (id: string) => db.units.find((u) => u.id === id)?.toKg || 1;
  const prodCat = (pid?: string) => db.products.find((p) => p.id === pid)?.categoryId || '';
  const kgUnit = db.units.find((u) => u.toKg === 1)?.id || db.units[0]?.id || '';
  const [f, setF] = useState(() => ({
    date: record?.date || todayStr(), supplierId: record?.supplierId || '', billNo: record?.billNo || '',
    categoryId: prodCat(record?.productId || preset?.productId) || (kind === 'outside' ? '' : db.categories.find((c) => c.kind === 'raw')?.id) || '',
    productId: record?.productId || preset?.productId || '', qty: (record?.qty ?? preset?.qty ?? '') as string | number, unitId: record?.unitId || kgUnit,
    rate: (record ? Math.round(record.rate * (db.units.find((u) => u.id === record.unitId)?.toKg || 1) * 10000) / 10000 : preset?.rate ?? '') as string | number, godownId: record?.godownId || db.godowns[0]?.id || '',
    transport: (record?.transport ?? '') as string | number, otherExpenses: (record?.otherExpenses ?? '') as string | number,
    labour: (record?.labour ?? '') as string | number, commissionPct: (record?.commissionPct ?? '') as string | number,
    bags: (record?.bags ?? '') as string | number, bagWeight: (record?.bagWeightKg ?? bagDefault(record?.productId || preset?.productId)) as string | number,
    dueDate: record ? record.dueDate || '' : addDays(todayStr(), 7),
    brokerId: record?.brokerId || preset?.brokerId || '',
    brokerageType: (record?.brokerageType || db.brokers.find((b) => b.id === (record?.brokerId || preset?.brokerId))?.commissionType || 'percent') as CommissionType,
    brokerageRate: (record?.brokerageRate ?? db.brokers.find((b) => b.id === preset?.brokerId)?.commissionRate ?? '') as string | number,
    paidNow: (record?.paidNow ?? '') as string | number, paymentModeId: record?.paymentModeId || db.paymentModes[0]?.id || '', paymentRef: record?.paymentRef || '', chequeDate: record?.chequeDate || '',
    remarks: record?.remarks || '', attachment: record?.attachment,
  }));
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const qtyKg = toKg(num(f.qty), unitKg(f.unitId));
  const outside = kind === 'outside';
  const [viaBroker, setViaBroker] = useState(!!(record?.brokerId || preset?.brokerId));
  const toggleBroker = (on: boolean) => { setViaBroker(on); if (!on) setF((p) => ({ ...p, brokerId: '', brokerageRate: '' })); };
  const kgOnly = (q: number, u: string) => toKg(q, unitKg(u));
  // Bags x Bag weight = Total weight. Editing the total back-calculates the bag weight so the fields never fight.
  const onBags = (v: string | number) => setF((p) => ({ ...p, bags: v, ...(num(v) > 0 && num(p.bagWeight) > 0 ? { qty: round2(num(v) * num(p.bagWeight)), unitId: kgUnit } : {}) }));
  const onBagWeight = (v: string | number) => setF((p) => ({ ...p, bagWeight: v, ...(num(p.bags) > 0 && num(v) > 0 ? { qty: round2(num(p.bags) * num(v)), unitId: kgUnit } : {}) }));
  const onQty = (v: string | number) => setF((p) => ({ ...p, qty: v, ...(num(p.bags) > 0 && num(v) > 0 ? { bagWeight: round2(kgOnly(num(v), p.unitId) / num(p.bags)) } : {}) }));
  const onProduct = (id: string) => setF((p) => ({ ...p, productId: id, bagWeight: record ? p.bagWeight : bagDefault(id), ...(num(p.bags) > 0 && !record && bagDefault(id) ? { qty: round2(num(p.bags) * num(bagDefault(id))), unitId: kgUnit } : {}) }));
  const onDate = (v: string) => setF((p) => ({ ...p, date: v, dueDate: !p.dueDate || p.dueDate === addDays(p.date, 7) ? addDays(v, 7) : p.dueDate }));
  const unit = db.units.find((u) => u.id === f.unitId);
  const rateKg = num(f.rate) / (unit?.toKg || 1); // stored per KG; the user types the rate for the unit chosen
  const bAmt = outside && f.brokerId ? brokerageAmount(f.brokerageType, num(f.brokerageRate), qtyKg, qtyKg * rateKg) : 0;
  const t = purchaseTotals({ qtyKg, rate: rateKg, transport: num(f.transport), otherExpenses: num(f.otherExpenses), labour: num(f.labour), commissionPct: num(f.commissionPct), brokerageAmount: bAmt });
  const others = record ? db.payments.filter((p) => p.refType === 'purchase' && p.refId === record.id && p.autoRef !== `purchase-init:${record.id}`).reduce((s, p) => s + p.amount, 0) : 0;
  const status = statusOf(t.total, num(f.paidNow) + others);
  const pickBroker = (id: string) => { const b = db.brokers.find((x) => x.id === id); setF((p) => ({ ...p, brokerId: id, brokerageType: b?.commissionType || p.brokerageType, brokerageRate: b ? b.commissionRate : p.brokerageRate })); };
  return (
    <FormModal title={`${record ? 'Edit' : 'New'} ${outside ? 'Finished Goods Purchase' : 'Onion Purchase'}`} size="xl" onClose={onClose}
      onSubmit={() => { if (outside && viaBroker && !f.brokerId) fail('Please select the broker, or switch off "Purchased through a broker".'); savePurchase({ id: record?.id, kind, date: f.date, supplierId: f.supplierId, productId: f.productId, qty: num(f.qty), unitId: f.unitId, rate: rateKg, transport: num(f.transport), otherExpenses: num(f.otherExpenses), labour: num(f.labour), commissionPct: num(f.commissionPct), bags: num(f.bags), bagWeightKg: num(f.bagWeight), dueDate: f.dueDate, godownId: f.godownId, billNo: f.billNo, brokerId: f.brokerId, brokerageType: f.brokerageType, brokerageRate: num(f.brokerageRate), paidNow: num(f.paidNow), paymentModeId: f.paymentModeId, paymentRef: f.paymentRef, chequeDate: f.chequeDate, remarks: f.remarks, attachment: f.attachment }); return 'Purchase saved and stock updated.'; }}>
      <Section title="Basic details">
        <FormGrid cols={4}>
          <Field label="Purchase No."><ReadOnly>{record?.no || peekNumber(outside ? 'fgPurchase' : 'onionPurchase')}</ReadOnly></Field>
          <Field label="Purchase Date" required><Input type="date" value={f.date} onChange={onDate} /></Field>
          <Field label="Supplier" required span={2}><MasterSelect master="suppliers" value={f.supplierId} onChange={set('supplierId')} /></Field>
        </FormGrid>
      </Section>
      <Section title="Material & rate">
        <FormGrid cols={4}>
          <Field label="Product Category"><MasterSelect master="categories" value={f.categoryId} onChange={(v) => setF((p) => ({ ...p, categoryId: v, productId: '' }))} /></Field>
          <Field label="Onion Type / Product" required><MasterSelect master="products" value={f.productId} onChange={onProduct} filter={(p) => !f.categoryId || p.categoryId === f.categoryId} defaults={{ categoryId: f.categoryId }} /></Field>
          <Field label="Bags" hint="Number of bags"><NumInput value={f.bags} onChange={onBags} /></Field>
          <Field label="Bag Weight (KG)" hint="From Settings. Editable for this entry"><NumInput value={f.bagWeight} onChange={onBagWeight} /></Field>
          <Field label="Quantity (Total Weight)" required><NumInput value={f.qty} onChange={onQty} /></Field>
          <Field label="Unit"><MasterSelect master="units" value={f.unitId} onChange={set('unitId')} /></Field>
          <Field label={`Rate per ${unit?.name || 'Unit'} (₹)`} required hint={unit && unit.toKg !== 1 && num(f.rate) > 0 ? `= ${inr(rateKg)} per KG` : undefined}><NumInput value={f.rate} onChange={set('rate')} /></Field>
          <Field label="Receive Stock In (Godown)" required span={2}><MasterSelect master="godowns" value={f.godownId} onChange={set('godownId')} /></Field>
          <Field label="Supplier Bill No. (optional)"><Input value={f.billNo} onChange={set('billNo')} placeholder="Leave blank if not available" /></Field>
          <Field label="Payment Due Date" hint="Default: 7 days after purchase"><Input type="date" value={f.dueDate} onChange={set('dueDate')} /></Field>
        </FormGrid>
        {qtyKg > 0 && <p className="hint">Total weight: <b>{nf(qtyKg, 3)} KG</b></p>}
      </Section>
      {outside && (
        <Section title="Broker & commission">
          <Toggle checked={viaBroker} onChange={toggleBroker} label={viaBroker ? 'Purchased through a broker' : 'Without broker (direct purchase)'} hint={viaBroker ? 'Select the broker below. Brokerage is added to the final cost.' : 'No brokerage is charged and no broker ledger entry is made.'} />
          {viaBroker && (
            <FormGrid cols={4}>
              <Field label="Broker" span={4}><MasterSelect master="brokers" value={f.brokerId} onChange={pickBroker} /></Field>
              <Field label="Brokerage Type"><Select value={f.brokerageType} onChange={(v) => set('brokerageType')(v as CommissionType)} options={[{ value: 'percent', label: 'Percentage (%)' }, { value: 'perKg', label: 'Per KG (₹)' }, { value: 'fixed', label: 'Fixed (₹)' }]} placeholder="Select" disabled={!f.brokerId} /></Field>
              <Field label={f.brokerageType === 'percent' ? 'Brokerage Rate (%)' : f.brokerageType === 'perKg' ? 'Brokerage (₹ per KG)' : 'Brokerage Amount (₹)'}><NumInput value={f.brokerageRate} onChange={set('brokerageRate')} disabled={!f.brokerId} /></Field>
              <Field label="Brokerage Amount"><ReadOnly>{inr(bAmt)}</ReadOnly></Field>
            </FormGrid>
          )}
        </Section>
      )}
      <Section title="Charges & total">
        <FormGrid cols={4}>
          <Field label="Basic Amount"><ReadOnly>{inr(t.basic)}</ReadOnly></Field>
          <Field label="Labour Charges (₹)" hint="Labour expense"><NumInput value={f.labour} onChange={set('labour')} /></Field>
          <Field label="Commission & Cess Fee (%)" hint="Decimals allowed, e.g. 2.5"><NumInput value={f.commissionPct} onChange={set('commissionPct')} /></Field>
          <Field label="Commission & Cess Fee (₹)"><ReadOnly>{inr(t.commission)}</ReadOnly></Field>
          {outside && <Field label="Other Expenses (₹)"><NumInput value={f.otherExpenses} onChange={set('otherExpenses')} /></Field>}
          <Field label="Transportation Charges (₹)"><NumInput value={f.transport} onChange={set('transport')} /></Field>
          <Field label={outside ? 'Amount Payable to Supplier' : 'Total Amount'}><ReadOnly strong>{inr(t.total)}</ReadOnly></Field>
          {outside && <Field label="Final Purchase Cost (incl. brokerage)" span={2}><ReadOnly strong>{inr(t.finalCost)}</ReadOnly></Field>}
        </FormGrid>
      </Section>
      <Section title="Payment">
        <FormGrid cols={4}>
          <Field label="Paid Now (₹)" hint="Leave empty if not paid yet"><NumInput value={f.paidNow} onChange={set('paidNow')} /></Field>
          <Field label="Payment Mode"><MasterSelect master="paymentModes" value={f.paymentModeId} onChange={(v) => setF((x) => ({ ...x, paymentModeId: v, paymentRef: '', chequeDate: payChannel(db.paymentModes, v) === 'cheque' ? x.dueDate || x.date : '' }))} /></Field>
          <PaymentDetails modeId={f.paymentModeId} reference={f.paymentRef} onReference={set('paymentRef')} chequeDate={f.chequeDate} onChequeDate={set('chequeDate')} required={num(f.paidNow) > 0} />
          <Field label="Payment Status"><ReadOnly><Badge>{status}</Badge></ReadOnly></Field>
          <Field label="Balance"><ReadOnly>{inr(Math.max(0, t.total - num(f.paidNow) - others))}</ReadOnly></Field>
          <Field label={payChannel(db.paymentModes, f.paymentModeId) === 'cash' ? 'Remarks / Cash note' : 'Remarks'} span={2}><Input value={f.remarks} onChange={set('remarks')} /></Field>
          <Field label="Bill Attachment"><FileInput value={f.attachment} onChange={set('attachment')} /></Field>
        </FormGrid>
      </Section>
    </FormModal>
  );
}

function PurchaseView({ p, onClose, onPrint, onCheque, onPay }: { p: Purchase; onClose: () => void; onPrint: () => void; onCheque: () => void; onPay: (k: string) => void }) {
  const db = useDB();
  const d = buildLedger(db).find((x) => x.refType === 'purchase' && x.refId === p.id)!;
  const pays = db.payments.filter((x) => x.refType === 'purchase' && x.refId === p.id);
  const hist = db.purchases.filter((x) => x.supplierId === p.supplierId);
  const uk = db.units.find((u) => u.id === p.unitId)?.toKg || 1, un = nm(db.units, p.unitId) || 'KG';
  const [pdoc, setPdoc] = useState<typeof pays[number] | null>(null);
  return (
    <Modal title={`Purchase ${p.no}`} size="lg" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Close</button>{d.outstanding > 0.005 && <button className="btn btn-orange" onClick={() => onPay(d.key)}>Make Payment</button>}<button className="btn btn-outline" onClick={onCheque}><Icon name="print" size={16} />Print Cheque</button><button className="btn btn-primary" onClick={onPrint}><Icon name="print" size={16} />Print Invoice</button></>}>
      <div className="detail-grid">
        <div><span>Date</span><b>{fmtDate(p.date)}</b></div><div><span>Supplier</span><b>{nm(db.suppliers, p.supplierId)}</b></div><div><span>Type</span><b>{p.kind === 'outside' ? 'Finished goods purchase' : 'Own purchase'}</b></div>
        <div><span>Product</span><b>{nm(db.products, p.productId)}</b></div><div><span>Quantity</span><b>{nf(p.qtyKg, 3)} KG</b></div><div><span>Rate</span><b>{inr(p.rate * uk)} / {un}</b></div>
        <div><span>Received in</span><b>{nm(db.godowns, p.godownId)}</b></div><div><span>Supplier Bill No.</span><b>{p.billNo || '—'}</b></div><div><span>Status</span><Badge>{d.status}</Badge></div>
        <div><span>Basic Amount</span><b>{inr(p.basicAmount)}</b></div><div><span>Payment Due Date</span><b>{p.dueDate ? fmtDate(p.dueDate) : '—'}</b></div>
        {p.bags ? <div><span>Bags</span><b>{nf(p.bags, 0)} × {nf(p.bagWeightKg || 0, 2)} KG</b></div> : <div />}
        <div><span>Labour</span><b>{inr(p.labour || 0)}</b></div><div><span>Commission & Cess Fee{p.commissionPct ? ` (${p.commissionPct}%)` : ''}</span><b>{inr(p.commissionAmount || 0)}</b></div><div><span>Transportation{p.otherExpenses ? ' + Other' : ''}</span><b>{inr(p.transport + p.otherExpenses)}</b></div>
        {p.brokerId ? <div><span>Broker / Brokerage</span><b>{nm(db.brokers, p.brokerId)} · {inr(p.brokerageAmount)}</b></div> : <div />}
      </div>
      <SummaryRow items={[{ label: 'Total Payable', value: inr(p.total) }, { label: 'Paid', value: inr(d.paid), tone: 'blue' }, { label: 'Balance', value: inr(Math.max(0, d.outstanding)), tone: 'orange' }, ...(p.brokerId ? [{ label: 'Final Cost (incl. brokerage)', value: inr(p.finalCost), tone: '' }] : [])]} />
      {p.remarks && <p className="muted">Remarks: {p.remarks}</p>}
      {p.attachment && <p><Icon name="file" size={15} /> <a href={p.attachment.dataUrl} download={p.attachment.name}>{p.attachment.name}</a></p>}
      <h4 style={{ margin: '14px 0 6px' }}>Payment history</h4>
      {pays.length ? <table className="table"><thead><tr><th>No.</th><th>Date</th><th>Mode</th><th className="t-right">Amount</th><th /></tr></thead><tbody>{pays.map((x) => <tr key={x.id}><td>{x.no}</td><td>{fmtDate(x.date)}</td><td>{nm(db.paymentModes, x.modeId)}{x.reference ? ` · ${x.reference}` : ''}</td><td className="t-right">{inr(x.amount)}</td><td><button className="icon-btn" onClick={() => setPdoc(x)}><Icon name="print" size={15} /></button></td></tr>)}</tbody></table> : <p className="muted">No payments yet.</p>}
      <p className="hint" style={{ marginTop: 12 }}>{nm(db.suppliers, p.supplierId)} has {hist.length} purchase(s) with you, totalling {inr(hist.reduce((s, x) => s + x.total, 0))}.</p>
      {pdoc && <DocViewer title="Payment Voucher" html={paymentDocHtml(db, pdoc)} onClose={() => setPdoc(null)} />}
    </Modal>
  );
}

function ChequePrint({ p, onClose }: { p: Purchase; onClose: () => void }) {
  const db = useDB();
  const bal = Math.max(0, buildLedger(db).find((d) => d.refType === 'purchase' && d.refId === p.id)?.outstanding ?? p.total);
  const [amt, setAmt] = useState<string | number>(bal || p.total);
  const paidByCheque = payChannel(db.paymentModes, p.paymentModeId) === 'cheque';
  const [no, setNo] = useState(paidByCheque ? p.paymentRef || '' : '');
  const [go, setGo] = useState(false);
  if (go) return <DocViewer title={`Cheque ${p.no}`} html={chequeHtml(db, p, { amount: num(amt), chequeNo: no.trim() || undefined })} onClose={onClose} />;
  return (
    <Modal title={`Print Cheque · ${p.no}`} size="sm" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={num(amt) <= 0} onClick={() => setGo(true)}><Icon name="print" size={16} />Preview & Print</button></>}>
      <FormGrid cols={2}>
        <Field label="Pay To"><ReadOnly>{nm(db.suppliers, p.supplierId)}</ReadOnly></Field>
        <Field label="Cheque Date (Due Date)"><ReadOnly>{fmtDate(p.dueDate || p.date)}</ReadOnly></Field>
        <Field label="Amount (₹)" hint="Defaults to the balance due"><NumInput value={amt} onChange={setAmt} /></Field>
        <Field label="Cheque No. (optional)"><Input value={no} onChange={setNo} /></Field>
      </FormGrid>
    </Modal>
  );
}

/** Consolidated cost summary for onion purchases: material, transportation, commission & cess fee, labour. */
function CostingReport({ rows, range, onClose }: { rows: Purchase[]; range: { from: string; to: string }; onClose: () => void }) {
  const db = useDB();
  const data = rows.slice().sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no));
  const exp = (p: Purchase) => round2(p.transport + (p.commissionAmount || 0) + (p.labour || 0) + p.otherExpenses);
  const sum = (f: (p: Purchase) => number) => round2(data.reduce((s, p) => s + f(p), 0));
  const cols = [{ header: 'Date' }, { header: 'Purchase No.' }, { header: 'Supplier' }, { header: 'Material Cost (₹)', num: true }, { header: 'Transportation (₹)', num: true }, { header: 'Commission & Cess Fee (₹)', num: true }, { header: 'Labour (₹)', num: true }, { header: 'Total Expense (₹)', num: true }, { header: 'Total Cost (₹)', num: true }];
  const body = data.map((p) => [fmtDate(p.date), p.no, nm(db.suppliers, p.supplierId), p.basicAmount, p.transport, p.commissionAmount || 0, p.labour || 0, exp(p), p.total] as (string | number)[]);
  const totals: (string | number)[] = ['', '', 'TOTAL', sum((p) => p.basicAmount), sum((p) => p.transport), sum((p) => p.commissionAmount || 0), sum((p) => p.labour || 0), sum(exp), sum((p) => p.total)];
  const period = range.from || range.to ? `${range.from ? fmtDate(range.from) : 'start'} to ${range.to ? fmtDate(range.to) : 'today'}` : 'All dates';
  const kg = sum((p) => p.qtyKg);
  return (
    <Modal title="Onion Purchase · Costing / Expense Summary" size="xl" onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Close</button>
        <button className="btn btn-outline" disabled={!data.length} onClick={() => exportExcel('Onion-Purchase-Costing', 'Onion Purchase Costing Summary', cols, body, totals)}><Icon name="download" size={16} />Excel</button>
        <button className="btn btn-primary" disabled={!data.length} onClick={() => printHtml(reportHtml('Onion Purchase Costing Summary', period, cols, body, totals))}><Icon name="print" size={16} />PDF</button></>}>
      <p className="muted" style={{ marginTop: 0 }}>Period: {period} (follows the date and supplier filters on the page). {data.length} purchase(s) · {nf(kg, 0)} KG.</p>
      <SummaryRow items={[{ label: 'Material Cost', value: inr(totals[3] as number, 0) }, { label: 'Transportation', value: inr(totals[4] as number, 0), tone: 'blue' }, { label: 'Commission & Cess Fee', value: inr(totals[5] as number, 0), tone: 'blue' }, { label: 'Labour', value: inr(totals[6] as number, 0), tone: 'blue' }, { label: 'Total Cost', value: inr(totals[8] as number, 0), tone: 'orange' }, { label: 'Cost per KG', value: kg ? inr((totals[8] as number) / kg) : '—' }]} />
      <div className="table-wrap"><table className="table"><thead><tr>{cols.map((c, i) => <th key={i} className={c.num ? 't-right' : ''}>{c.header}</th>)}</tr></thead>
        <tbody>{body.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={cols[j].num ? 't-right' : ''}>{typeof v === 'number' ? inr(v) : v}</td>)}</tr>)}</tbody>
        <tfoot><tr>{totals.map((v, j) => <td key={j} className={cols[j].num ? 't-right' : ''}><b>{typeof v === 'number' ? inr(v) : v}</b></td>)}</tr></tfoot></table></div>
      {!data.length && <p className="muted">No onion purchases in this period.</p>}
    </Modal>
  );
}

export default function Purchases({ mode }: { mode: 'own' | 'outside' | 'all' }) {
  const db = useDB();
  const [form, setForm] = useState<{ kind: 'own' | 'outside'; rec?: Purchase } | null>(null);
  const [view, setView] = useState<Purchase | null>(null);
  const [print, setPrint] = useState<Purchase | null>(null);
  const [chq, setChq] = useState<Purchase | null>(null);
  const [costing, setCosting] = useState(false);
  const [pay, setPay] = useState<string | null>(null);
  const [range, setRange] = useState({ from: '', to: '' });
  const [tab, setTab] = useState<'own' | 'outside'>('own'); // Purchase Invoices: one tab per bill type
  const [sup, setSup] = useState(''); const [st, setSt] = useState('');
  useOpenNew(() => setForm({ kind: mode === 'own' ? 'own' : 'outside' }));
  const ledger = useMemo(() => new Map(buildLedger(db).filter((d) => d.refType === 'purchase').map((d) => [d.refId, d])), [db]);
  const rows = db.purchases.filter((p) => p.kind === (mode === 'all' ? tab : mode) && inRange(p.date, range) && (!sup || p.supplierId === sup) && (!st || ledger.get(p.id)?.status === st)).sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
  const L = (p: Purchase): LedgerDoc => ledger.get(p.id)!;
  const totQty = rows.reduce((s, p) => s + p.qtyKg, 0), totAmt = rows.reduce((s, p) => s + p.total, 0), due = rows.reduce((s, p) => s + Math.max(0, L(p)?.outstanding || 0), 0);
  const cols: Column<Purchase>[] = [
    { header: 'Purchase No.', text: (p) => p.no, render: (p) => <><b>{p.no}</b></> },
    { header: 'Date', text: (p) => p.date, render: (p) => fmtDate(p.date) },
    { header: 'Supplier', text: (p) => nm(db.suppliers, p.supplierId), render: (p) => <>{nm(db.suppliers, p.supplierId)}{p.brokerId && <span className="cell-sub">via {nm(db.brokers, p.brokerId)}</span>}</> },
    { header: 'Product', text: (p) => nm(db.products, p.productId) },
    { header: 'Bags', align: 'right', text: (p) => p.bags || '', render: (p) => (p.bags ? nf(p.bags, 0) : '—') },
    { header: 'Quantity', align: 'right', text: (p) => p.qtyKg, render: (p) => `${nf(p.qtyKg, 3)} KG` },
    { header: 'Rate', align: 'right', text: (p) => { const u = db.units.find((x) => x.id === p.unitId); return `${inr(p.rate * (u?.toKg || 1))} / ${u?.name || 'KG'}`; }, render: (p) => { const u = db.units.find((x) => x.id === p.unitId); return `${inr(p.rate * (u?.toKg || 1))} / ${u?.name || 'KG'}`; } },
    { header: 'Total', align: 'right', text: (p) => p.total, render: (p) => <b>{inr(p.total)}</b> },
    { header: 'Paid', align: 'right', text: (p) => L(p)?.paid || 0, render: (p) => inr(L(p)?.paid || 0) },
    { header: 'Balance', align: 'right', text: (p) => L(p)?.outstanding || 0, render: (p) => <span className={(L(p)?.outstanding || 0) > 0.005 ? 'neg' : ''}>{inr(Math.max(0, L(p)?.outstanding || 0))}</span> },
    { header: 'Status', text: (p) => L(p)?.status || '', render: (p) => <Badge>{L(p)?.status || 'Unpaid'}</Badge> },
    { header: 'Due Date', text: (p) => (p.dueDate ? fmtDate(p.dueDate) : ''), render: (p) => (p.dueDate ? fmtDate(p.dueDate) : '—') },
    { header: '', noExport: true, noSort: true, render: (p) => <RowActions extra={<button className="icon-btn" title="Print Cheque" onClick={() => setChq(p)}><Icon name="cheque" size={16} /></button>} onView={() => setView(p)} onPrint={() => setPrint(p)} onEdit={() => setForm({ kind: p.kind, rec: p })} onDelete={() => confirmDelete(p.no, () => deletePurchase(p.id), 'The stock added by this purchase will be removed.')} /> },
  ];
  const title = mode === 'own' ? 'Onion Purchase' : mode === 'outside' ? 'Finished Goods Purchase' : 'Purchase Invoices';
  // Purchase Invoices exports a separate report per tab, each with its own heading and totals
  const reportName = mode === 'all' ? `${tab === 'own' ? 'Onion' : 'Finished Goods'} Purchase Invoices` : title;
  const exportTotals = (list: Purchase[]) => {
    const add = (f: (p: Purchase) => number) => Math.round(list.reduce((s, p) => s + f(p), 0) * 1000) / 1000;
    const by: Record<string, number> = { Bags: add((p) => p.bags || 0), Quantity: add((p) => p.qtyKg), Total: add((p) => p.total), Paid: add((p) => L(p)?.paid || 0), Balance: add((p) => Math.max(0, L(p)?.outstanding || 0)) };
    return cols.filter((c) => !c.noExport && c.text).map((c, i) => (i === 0 ? 'Total' : by[c.header] ?? ''));
  };
  return (
    <>
      <PageHeader title={title} subtitle={mode === 'outside' ? 'Ready-made / finished goods bought from outside suppliers, with or without a broker. Raw onion from outside suppliers goes under Onion Purchase.' : mode === 'all' ? 'All purchase bills. Use the tabs to switch between onion and finished goods bills. Open or print any invoice.' : 'Onions bought for processing. Stock is added to your godown automatically.'}
        actions={<>
          {mode !== 'outside' && <button className={`btn ${mode === 'all' ? 'btn-outline' : 'btn-primary'}`} onClick={() => setForm({ kind: 'own' })}><Icon name="plus" size={16} />New Purchase</button>}
          {mode !== 'own' && <button className="btn btn-primary" onClick={() => setForm({ kind: 'outside' })}><Icon name="plus" size={16} />New Finished Goods Purchase</button>}
        </>} />
      {mode === 'all' && <div className="page-tabs" role="tablist">{([['own', 'Onion Purchase'], ['outside', 'Finished Goods Purchase']] as const).map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}<span>{db.purchases.filter((p) => p.kind === k).length}</span></button>)}</div>}
      <SummaryRow items={[{ label: 'Purchases', value: rows.length }, { label: 'Total Quantity', value: `${nf(totQty, 0)} KG`, tone: 'blue' }, { label: 'Total Amount', value: inr(totAmt, 0) }, { label: 'Balance Due', value: inr(due, 0), tone: 'orange' }]} />
      <DataTable key={tab} rows={rows} columns={cols} exportName={reportName} title={reportName} exportTotals={exportTotals} onRowClick={setView}
        toolbar={mode === 'own' ? <button className="btn btn-outline btn-sm" onClick={() => setCosting(true)}><Icon name="file" size={15} />Costing Report</button> : undefined}
        filters={<><DateRange value={range} onChange={setRange} /><FilterSelect label="Supplier" value={sup} onChange={setSup} options={db.suppliers.map((s) => ({ value: s.id, label: s.name }))} /><FilterSelect label="Status" value={st} onChange={setSt} options={['Unpaid', 'Partial', 'Paid'].map((v) => ({ value: v, label: v }))} /></>}
        emptyTitle="No purchases yet" emptyText={mode === 'all' ? 'Purchase bills will appear here once recorded.' : 'Record your first purchase. Stock will be added to the godown you choose.'}
        emptyAction={<button className="btn btn-primary" onClick={() => setForm({ kind: mode === 'all' ? tab : mode })}><Icon name="plus" size={16} />New Purchase</button>} />
      {form && <PurchaseForm kind={form.kind} record={form.rec} onClose={() => setForm(null)} />}
      {view && <PurchaseView p={db.purchases.find((x) => x.id === view.id) || view} onClose={() => setView(null)} onPrint={() => setPrint(view)} onCheque={() => setChq(view)} onPay={(k) => setPay(k)} />}
      {chq && <ChequePrint p={chq} onClose={() => setChq(null)} />}
      {costing && <CostingReport rows={rows.filter((x) => x.kind === 'own')} range={range} onClose={() => setCosting(false)} />}
      {print && <DocViewer title={`Purchase Invoice ${print.no}`} html={purchaseInvoiceHtml(db, print)} onClose={() => setPrint(null)} />}
      {pay && <PaymentForm presetKey={pay} onClose={() => setPay(null)} />}
    </>
  );
}
