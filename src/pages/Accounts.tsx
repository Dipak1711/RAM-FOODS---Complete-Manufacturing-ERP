import { useMemo, useState } from 'react';
import { useDB } from '../core/store';
import { buildLedger, LedgerDoc, refLabels } from '../core/ledger';
import { inr, fmtDate, todayStr, num, round2 } from '../core/format';
import { nm } from '../core/lookup';
import { DataTable, Column } from '../components/DataTable';
import { Badge, Card, Field, FormGrid, Input, MasterSelect, NumInput, PageHeader, RowActions, Select, Stat, SummaryRow, Tabs, Textarea, confirmDelete } from '../components/ui';
import { FormModal } from '../components/FormModal';
import { DateRange, FilterSelect, inRange } from '../components/Filters';
import { DocViewer } from '../components/DocViewer';
import { paymentDocHtml } from '../core/docs';
import { deleteExpense, deletePayment, savePayment, saveExpense } from '../core/services';
import { useOpenNew } from '../components/Layout';
import { Icon } from '../components/Icon';
import type { Expense, Payment } from '../core/types';
import { get, peekNumber } from '../core/store';

export function PaymentForm({ presetKey, direction, record, onClose }: { presetKey?: string; direction?: 'receipt' | 'payment'; record?: Payment; onClose: () => void }) {
  const db = useDB();
  const ledger = useMemo(() => buildLedger(db), [db]);
  const preset = presetKey ? ledger.find((d) => d.key === presetKey) : record ? ledger.find((d) => d.refType === record.refType && d.refId === record.refId) : undefined;
  const [dir, setDir] = useState<'receipt' | 'payment'>(record?.direction || (preset ? (preset.direction === 'receivable' ? 'receipt' : 'payment') : direction || 'receipt'));
  const [party, setParty] = useState(preset?.partyId || '');
  const [docKey, setDocKey] = useState(preset?.key || '');
  const [amount, setAmount] = useState<string | number>(record ? record.amount : preset ? Math.max(0, preset.outstanding) : '');
  const [date, setDate] = useState(record?.date || todayStr());
  const [modeId, setModeId] = useState(record?.modeId || db.paymentModes[0]?.id || '');
  const [reference, setReference] = useState(record?.reference || '');
  const [remarks, setRemarks] = useState(record?.remarks || '');
  const want = dir === 'receipt' ? 'receivable' : 'payable';
  const docs = ledger.filter((d) => d.direction === want && (d.outstanding > 0.005 || d.key === docKey));
  const parties = [...new Map(docs.map((d) => [d.partyId, d.partyName])).entries()];
  const partyDocs = docs.filter((d) => d.partyId === party);
  const sel = ledger.find((d) => d.key === docKey);
  const lock = !!record || !!presetKey;
  const pickDoc = (k: string) => { setDocKey(k); const d = ledger.find((x) => x.key === k); if (d && !record) setAmount(Math.max(0, d.outstanding)); };
  return (
    <FormModal title={record ? 'Edit Payment' : dir === 'receipt' ? 'Receive Payment' : 'Make Payment'} size="md" onClose={onClose}
      onSubmit={() => { const d = ledger.find((x) => x.key === docKey); savePayment({ id: record?.id, date, refType: d?.refType as any, refId: d?.refId as any, amount: num(amount), modeId, reference, remarks }); return 'Payment saved.'; }}>
      <p className="info-box" style={{ marginTop: 0 }}>Payment No: <b>{record?.no || peekNumber(dir)}</b> (automatic)</p>
      <FormGrid cols={2}>
        <Field label="Payment Type" required><Select value={dir} disabled={lock} onChange={(v) => { setDir(v as any); setParty(''); setDocKey(''); }} options={[{ value: 'receipt', label: 'Receive money (from customer / client)' }, { value: 'payment', label: 'Pay money (to supplier / broker / company)' }]} placeholder="Select" /></Field>
        <Field label={dir === 'receipt' ? 'Customer / Client' : 'Pay To'} required><Select value={party} disabled={lock} onChange={(v) => { setParty(v); setDocKey(''); setAmount(''); }} options={parties.map(([v, label]) => ({ value: v, label }))} placeholder={parties.length ? 'Select party' : 'No pending bills'} /></Field>
        <Field label="Against Bill / Invoice" required span={2}><Select value={docKey} disabled={lock} onChange={pickDoc} options={partyDocs.map((d) => ({ value: d.key, label: `${d.label} ${d.no} · ${fmtDate(d.date)} · Balance ${inr(d.outstanding)}` }))} placeholder="Select bill" /></Field>
      </FormGrid>
      {sel && <SummaryRow items={[{ label: 'Bill Total', value: inr(sel.total) }, { label: 'Already Paid', value: inr(sel.paid - (record?.amount || 0)), tone: 'blue' }, { label: 'Balance', value: inr(sel.outstanding + (record?.amount || 0)), tone: 'orange' }]} />}
      <FormGrid cols={3}>
        <Field label="Amount (₹)" required hint={sel ? 'Enter a smaller amount for part payment' : undefined}><NumInput value={amount} onChange={setAmount} /></Field>
        <Field label="Date" required><Input type="date" value={date} onChange={setDate} /></Field>
        <Field label="Payment Mode" required><MasterSelect master="paymentModes" value={modeId} onChange={setModeId} /></Field>
        <Field label="Cheque / Reference No."><Input value={reference} onChange={setReference} placeholder="Optional" /></Field>
        <Field label="Remarks" span={2}><Textarea value={remarks} onChange={setRemarks} /></Field>
      </FormGrid>
    </FormModal>
  );
}

export function Outstanding({ direction }: { direction: 'receivable' | 'payable' }) {
  const db = useDB();
  const [pay, setPay] = useState<string | null>(null);
  const [showPaid, setShowPaid] = useState(false);
  const [range, setRange] = useState({ from: '', to: '' });
  const [party, setParty] = useState('');
  const all = useMemo(() => buildLedger(db).filter((d) => d.direction === direction), [db, direction]);
  const rows = all.filter((d) => (showPaid || d.outstanding > 0.005) && inRange(d.date, range) && (!party || d.partyId === party));
  const rec = direction === 'receivable';
  const byParty = useMemo(() => {
    const m = new Map<string, { id: string; name: string; total: number; paid: number; due: number; bills: number }>();
    all.forEach((d) => { const x = m.get(d.partyId) || { id: d.partyId, name: d.partyName, total: 0, paid: 0, due: 0, bills: 0 }; x.total += d.total; x.paid += d.paid; x.due += d.outstanding; x.bills += d.outstanding > 0.005 ? 1 : 0; m.set(d.partyId, x); });
    return [...m.values()].filter((x) => x.due > 0.005).sort((a, b) => b.due - a.due);
  }, [all]);
  const totalDue = all.reduce((s, d) => s + Math.max(0, d.outstanding), 0);
  const cols: Column<LedgerDoc & { id: string }>[] = [
    { header: 'Document', text: (d) => d.no, render: (d) => <><b>{d.no}</b><span className="cell-sub">{d.label}</span></> },
    { header: 'Date', text: (d) => d.date, render: (d) => fmtDate(d.date) },
    { header: rec ? 'Customer / Client' : 'Pay To', text: (d) => d.partyName },
    { header: 'Total', align: 'right', text: (d) => d.total, render: (d) => inr(d.total) },
    { header: rec ? 'Received' : 'Paid', align: 'right', text: (d) => d.paid, render: (d) => inr(d.paid) },
    { header: 'Balance', align: 'right', text: (d) => d.outstanding, render: (d) => <b className={d.outstanding > 0.005 ? 'neg' : ''}>{inr(d.outstanding)}</b> },
    { header: 'Status', text: (d) => d.status, render: (d) => <Badge>{d.status}</Badge> },
    { header: '', noExport: true, noSort: true, render: (d) => d.outstanding > 0.005 ? <button className="btn btn-primary btn-sm" onClick={() => setPay(d.key)}>{rec ? 'Receive' : 'Pay'}</button> : null },
  ];
  return (
    <>
      <PageHeader title={rec ? 'Receivables' : 'Payables'} subtitle={rec ? 'Money customers and clients still have to pay you.' : 'Money you still have to pay to suppliers, brokers and companies.'} />
      <div className="stat-grid">
        <Stat label={rec ? 'Total Receivable' : 'Total Payable'} value={inr(totalDue, 0)} icon="rupee" tone={rec ? 'orange' : 'red'} sub={`${byParty.length} parties · ${all.filter((d) => d.outstanding > 0.005).length} bills pending`} />
        <Stat label={rec ? 'Total Received' : 'Total Paid'} value={inr(all.reduce((s, d) => s + d.paid, 0), 0)} icon="check" />
        <Stat label="Total Billed" value={inr(all.reduce((s, d) => s + d.total, 0), 0)} icon="file" tone="blue" />
      </div>
      {byParty.length > 0 && <Card title={rec ? 'Customer-wise Outstanding' : 'Party-wise Outstanding'} pad={false}>
        <div className="mini-list">{byParty.slice(0, 8).map((p) => <div key={p.id} className="mini-row click" onClick={() => setParty(party === p.id ? '' : p.id)}><div><b>{p.name}</b><div className="sub">{p.bills} pending bill(s)</div></div><b className="neg">{inr(p.due)}</b></div>)}</div></Card>}
      <DataTable rows={rows.map((d) => ({ ...d, id: d.key }))} columns={cols} exportName={rec ? 'Receivables' : 'Payables'} title={rec ? 'Receivables' : 'Payables'}
        filters={<><DateRange value={range} onChange={setRange} /><FilterSelect label="Party" value={party} onChange={setParty} options={[...new Map(all.map((d) => [d.partyId, d.partyName])).entries()].map(([value, label]) => ({ value, label }))} /></>}
        toolbar={<label className="inline-f"><input type="checkbox" checked={showPaid} onChange={(e) => setShowPaid(e.target.checked)} /><label>Show fully paid</label></label>}
        emptyTitle={rec ? 'No pending receivables' : 'No pending payables'} emptyText="Bills will appear here when you create sales, purchases or job work." />
      {pay && <PaymentForm presetKey={pay} onClose={() => setPay(null)} />}
    </>
  );
}

interface Txn { id: string; date: string; no: string; kind: 'Received' | 'Paid' | 'Expense'; party: string; against: string; modeId?: string; amount: number; payment?: Payment; expense?: Expense; group: string }

export function Payments() {
  const db = useDB();
  const [tab, setTab] = useState('all');
  const [form, setForm] = useState<{ rec?: Payment } | null>(null);
  const [doc, setDoc] = useState<Payment | null>(null);
  const [range, setRange] = useState({ from: '', to: '' });
  useOpenNew(() => setForm({}));
  const ledger = useMemo(() => buildLedger(db), [db]);
  const txns: Txn[] = useMemo(() => {
    const out: Txn[] = db.payments.map((p) => {
      const d = ledger.find((x) => x.refType === p.refType && x.refId === p.refId);
      return { id: p.id, date: p.date, no: p.no, kind: p.direction === 'receipt' ? 'Received' : 'Paid', party: d?.partyName || '—', against: `${refLabels[p.refType]} ${d?.no || ''}`, modeId: p.modeId, amount: p.amount, payment: p, group: p.refType === 'sale' || p.refType === 'jobReceived' ? 'receipt' : p.refType === 'purchase' ? 'supplier' : p.refType === 'brokerage' ? 'broker' : 'jobpay' };
    });
    db.expenses.forEach((e) => out.push({ id: e.id, date: e.date, no: e.no, kind: 'Expense', party: e.paidTo || '—', against: nm(db.expenseCategories, e.categoryId), modeId: e.modeId, amount: e.amount, expense: e, group: 'expense' }));
    return out.sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
  }, [db, ledger]);
  const modeKind = (id?: string) => db.paymentModes.find((m) => m.id === id)?.kind;
  const rows = txns.filter((t) => inRange(t.date, range) && (tab === 'all' ? t.group !== 'expense' : tab === 'cash' ? modeKind(t.modeId) === 'Cash' : tab === 'bank' ? modeKind(t.modeId) === 'Bank' : t.group === tab));
  const sum = (k: Txn['kind']) => rows.filter((r) => r.kind === k).reduce((s, r) => s + r.amount, 0);
  const tabs = [{ id: 'all', label: 'All Payments' }, { id: 'receipt', label: 'Customer Receipts' }, { id: 'supplier', label: 'Supplier Payments' }, { id: 'broker', label: 'Broker Payments' }, { id: 'jobpay', label: 'Job Work Payments' }, { id: 'cash', label: 'Cash Book' }, { id: 'bank', label: 'Bank Book' }];
  const cols: Column<Txn>[] = [
    { header: 'No.', text: (t) => t.no, render: (t) => <b>{t.no}</b> }, { header: 'Date', text: (t) => t.date, render: (t) => fmtDate(t.date) },
    { header: 'Type', text: (t) => t.kind, render: (t) => <Badge tone={t.kind === 'Received' ? 'green' : t.kind === 'Paid' ? 'orange' : 'gray'}>{t.kind}</Badge> },
    { header: 'Party', text: (t) => t.party }, { header: 'Against', text: (t) => t.against },
    { header: 'Mode', text: (t) => nm(db.paymentModes, t.modeId) },
    { header: 'Amount', align: 'right', text: (t) => t.amount, render: (t) => <b className={t.kind === 'Received' ? 'pos' : ''}>{inr(t.amount)}</b> },
    { header: '', noExport: true, noSort: true, render: (t) => t.payment ? (
      <RowActions onPrint={() => setDoc(t.payment!)} onEdit={t.payment.autoRef ? undefined : () => setForm({ rec: t.payment })} onDelete={t.payment.autoRef ? undefined : () => confirmDelete(t.no, () => deletePayment(t.id))} />
    ) : null },
  ];
  return (
    <>
      <PageHeader title="Payments" subtitle="All money received and paid. Every payment is linked to its bill." actions={<button className="btn btn-primary" onClick={() => setForm({})}><Icon name="plus" size={16} />Record Payment</button>} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <SummaryRow items={[{ label: 'Total Received', value: inr(sum('Received')), tone: '' }, { label: 'Total Paid', value: inr(sum('Paid')), tone: 'orange' }, ...(tab === 'cash' || tab === 'bank' ? [{ label: 'Expenses', value: inr(sum('Expense')), tone: 'red' }, { label: 'Net Balance', value: inr(sum('Received') - sum('Paid') - sum('Expense')), tone: 'blue' }] : [])]} />
      <DataTable rows={rows} columns={cols} exportName="Payments" title="Payments" filters={<DateRange value={range} onChange={setRange} />} emptyTitle="No payments yet" emptyText="Payments you record against bills and invoices will appear here." />
      {form && <PaymentForm record={form.rec} onClose={() => setForm(null)} />}
      {doc && <DocViewer title={doc.direction === 'receipt' ? 'Payment Receipt' : doc.refType === 'brokerage' ? 'Brokerage Voucher' : 'Payment Voucher'} html={paymentDocHtml(db, doc)} onClose={() => setDoc(null)} />}
    </>
  );
}

function ExpenseForm({ record, onClose }: { record?: Expense; onClose: () => void }) {
  const db = useDB();
  const [f, setF] = useState({ date: record?.date || todayStr(), categoryId: record?.categoryId || '', amount: record?.amount ?? '' as string | number, modeId: record?.modeId || db.paymentModes[0]?.id || '', paidTo: record?.paidTo || '', remarks: record?.remarks || '' });
  const s = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }));
  return (
    <FormModal title={record ? 'Edit Expense' : 'Add Expense'} size="md" onClose={onClose} onSubmit={() => { saveExpense({ id: record?.id, date: f.date, categoryId: f.categoryId, amount: num(f.amount), modeId: f.modeId, paidTo: f.paidTo, remarks: f.remarks }); return 'Expense saved.'; }}>
      <p className="info-box" style={{ marginTop: 0 }}>Expense No: <b>{record?.no || peekNumber('expense')}</b> (automatic)</p>
      <FormGrid cols={2}>
        <Field label="Date" required><Input type="date" value={f.date} onChange={s('date')} /></Field>
        <Field label="Expense Type" required><MasterSelect master="expenseCategories" value={f.categoryId} onChange={s('categoryId')} /></Field>
        <Field label="Amount (₹)" required><NumInput value={f.amount} onChange={s('amount')} /></Field>
        <Field label="Payment Mode" required><MasterSelect master="paymentModes" value={f.modeId} onChange={s('modeId')} /></Field>
        <Field label="Paid To"><Input value={f.paidTo} onChange={s('paidTo')} placeholder="Person or shop name" /></Field>
        <Field label="Remarks"><Input value={f.remarks} onChange={s('remarks')} /></Field>
      </FormGrid>
    </FormModal>
  );
}

export function Expenses() {
  const db = useDB();
  const [form, setForm] = useState<Expense | null | undefined>(undefined);
  const [range, setRange] = useState({ from: '', to: '' });
  const [cat, setCat] = useState('');
  useOpenNew(() => setForm(null));
  const rows = db.expenses.filter((e) => inRange(e.date, range) && (!cat || e.categoryId === cat)).sort((a, b) => b.date.localeCompare(a.date));
  const total = rows.reduce((s, e) => s + e.amount, 0);
  const byCat = new Map<string, number>(); rows.forEach((e) => byCat.set(e.categoryId || '', (byCat.get(e.categoryId || '') || 0) + e.amount));
  const cols: Column<Expense>[] = [
    { header: 'No.', text: (e) => e.no, render: (e) => <b>{e.no}</b> }, { header: 'Date', text: (e) => e.date, render: (e) => fmtDate(e.date) },
    { header: 'Type', text: (e) => nm(db.expenseCategories, e.categoryId) }, { header: 'Paid To', text: (e) => e.paidTo || '—' },
    { header: 'Mode', text: (e) => nm(db.paymentModes, e.modeId) }, { header: 'Remarks', text: (e) => e.remarks || '—' },
    { header: 'Amount', align: 'right', text: (e) => e.amount, render: (e) => <b>{inr(e.amount)}</b> },
    { header: '', noExport: true, noSort: true, render: (e) => <RowActions onEdit={() => setForm(e)} onDelete={() => confirmDelete(e.no, () => deleteExpense(e.id))} /> },
  ];
  return (
    <>
      <PageHeader title="Expenses" subtitle="Daily business expenses like wages, electricity, fuel and rent." actions={<button className="btn btn-primary" onClick={() => setForm(null)}><Icon name="plus" size={16} />Add Expense</button>} />
      <SummaryRow items={[{ label: 'Total Expenses', value: inr(total), tone: 'red' }, ...[...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => ({ label: nm(db.expenseCategories, k, 'Other'), value: inr(v), tone: 'orange' }))]} />
      <DataTable rows={rows} columns={cols} exportName="Expenses" title="Expense Report" onRowClick={setForm}
        filters={<><DateRange value={range} onChange={setRange} /><FilterSelect label="Type" value={cat} onChange={setCat} options={db.expenseCategories.map((c) => ({ value: c.id, label: c.name }))} /></>}
        emptyTitle="No expenses recorded" emptyText="Add your first expense to start tracking costs." emptyAction={<button className="btn btn-primary" onClick={() => setForm(null)}>Add Expense</button>}
        footer={(r) => <tr><td colSpan={6}>Total</td><td className="t-right">{inr(r.reduce((s, e) => s + e.amount, 0))}</td><td /></tr>} />
      {form !== undefined && <ExpenseForm record={form || undefined} onClose={() => setForm(undefined)} />}
    </>
  );
}
export { get, round2 };
