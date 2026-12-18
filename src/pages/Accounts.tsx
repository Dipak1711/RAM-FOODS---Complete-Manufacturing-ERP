import { useMemo, useState } from 'react';
import { PaymentDetails } from '../components/PaymentDetails';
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
  const [chequeDate, setChequeDate] = useState(record?.chequeDate || '');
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
      onSubmit={() => { const d = ledger.find((x) => x.key === docKey); savePayment({ id: record?.id, date, refType: d?.refType as any, refId: d?.refId as any, amount: num(amount), modeId, reference, chequeDate, remarks }); return 'Payment saved.'; }}>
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
        <Field label="Payment Mode" required><MasterSelect master="paymentModes" value={modeId} onChange={(v) => { setModeId(v); setReference(''); setChequeDate(''); }} /></Field>
        <PaymentDetails modeId={modeId} reference={reference} onReference={setReference} chequeDate={chequeDate} onChequeDate={setChequeDate} required />
        <Field label="Remarks" span={2}><Textarea value={remarks} onChange={setRemarks} /></Field>
      </FormGrid>
    </FormModal>
  );
}
