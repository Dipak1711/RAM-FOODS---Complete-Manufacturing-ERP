import { useMemo, useState } from 'react';
import { useDB, peekNumber, get } from '../core/store';
import { DataTable, Column } from '../components/DataTable';
import { Badge, Field, FormGrid, Input, MasterSelect, NumInput, PageHeader, ReadOnly, RowActions, Section, Select, SummaryRow, Tabs, Textarea, confirmDelete, toastError, toast } from '../components/ui';
import { FormModal } from '../components/FormModal';
import { deleteCheque, deleteYardEntry, saveYardEntry, setChequeStatus } from '../core/services';
import { fmtDate, inr, nf, num, round3, todayStr } from '../core/format';
import { nm } from '../core/lookup';
import { useOpenNew } from '../components/Layout';
import { Icon } from '../components/Icon';
import type { ChequeRecord, ChequeStatus, YardEntry } from '../core/types';

const CHEQUE_STATUSES: ChequeStatus[] = ['Issued', 'Pending', 'Cleared', 'Bounced'];

function YardForm({ record, onClose }: { record?: YardEntry; onClose: () => void }) {
  const db = useDB();
  const chq = record?.chequeId ? get('cheques', record.chequeId) : undefined;
  const kgUnit = db.units.find((u) => u.toKg === 1)?.id || '';
  const [f, setF] = useState({
    date: record?.date || todayStr(), purchaseId: record?.purchaseId || '', qtySent: (record?.qtySentKg ?? '') as string | number, unitId: kgUnit,
    sourceGodownId: record ? record.sourceGodownId : '', vehicleNo: record?.vehicleNo || '', driverName: record?.driverName || '', driverMobile: record?.driverMobile || '',
    yardName: record?.yardName || '', receivingGodownId: record?.receivingGodownId || db.godowns.find((g) => /yard/i.test(g.name))?.id || '',
    chequeNo: chq?.chequeNo || '', chequeDate: chq?.date || '', chequeAmount: (chq?.amount ?? '') as string | number, chequeIssuedTo: chq?.issuedTo || '', chequeStatus: (chq?.status || 'Issued') as ChequeStatus,
    qtyReceived: (record?.qtyReceivedKg ?? '') as string | number, receivedDate: record?.receivedDate || '', remarks: record?.remarks || '',
  });
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const pur = db.purchases.find((p) => p.id === f.purchaseId);
  const sentOther = db.yardEntries.filter((y) => y.purchaseId === f.purchaseId && y.id !== record?.id).reduce((s, y) => s + y.qtySentKg, 0);
  const left = pur ? round3(pur.qtyKg - sentOther) : 0;
  const diff = f.qtyReceived !== '' ? round3(num(f.qtySent) - num(f.qtyReceived)) : null;
  const pickPurchase = (id: string) => {
    const p = db.purchases.find((x) => x.id === id);
    const used = db.yardEntries.filter((y) => y.purchaseId === id && y.id !== record?.id).reduce((s, y) => s + y.qtySentKg, 0);
    setF((x) => ({ ...x, purchaseId: id, sourceGodownId: p?.godownId || x.sourceGodownId, qtySent: p && x.qtySent === '' ? round3(p.qtyKg - used) : x.qtySent, chequeIssuedTo: x.chequeIssuedTo || nm(db.suppliers, p?.supplierId, '') }));
  };
  return (
    <FormModal title={record ? 'Edit Yard Entry' : 'New Marketing Yard Entry'} size="xl" onClose={onClose}
      onSubmit={() => { saveYardEntry({ id: record?.id, date: f.date, purchaseId: f.purchaseId, qtySent: num(f.qtySent), unitId: f.unitId, sourceGodownId: f.sourceGodownId, vehicleNo: f.vehicleNo, driverName: f.driverName, driverMobile: f.driverMobile, yardName: f.yardName, receivingGodownId: f.receivingGodownId, chequeNo: f.chequeNo, chequeDate: f.chequeDate, chequeAmount: num(f.chequeAmount), chequeIssuedTo: f.chequeIssuedTo, chequeStatus: f.chequeStatus, qtyReceived: f.qtyReceived === '' ? '' : num(f.qtyReceived), receivedDate: f.receivedDate, remarks: f.remarks }); return 'Yard entry saved and stock updated.'; }}>
      <Section title="Onion sent to yard">
        <FormGrid cols={4}>
          <Field label="Yard Entry No."><ReadOnly>{record?.no || peekNumber('yard')}</ReadOnly></Field>
          <Field label="Date" required><Input type="date" value={f.date} onChange={set('date')} /></Field>
          <Field label="Purchase Reference" required span={2}><Select value={f.purchaseId} onChange={pickPurchase} options={db.purchases.map((p) => ({ value: p.id, label: `${p.no} · ${nm(db.suppliers, p.supplierId)} · ${nm(db.products, p.productId)} · ${nf(p.qtyKg)} KG` }))} placeholder="Select purchase" /></Field>
          <Field label="Supplier / Party"><ReadOnly>{pur ? nm(db.suppliers, pur.supplierId) : '—'}</ReadOnly></Field>
          <Field label="Onion Type"><ReadOnly>{pur ? nm(db.products, pur.productId) : '—'}</ReadOnly></Field>
          <Field label="Quantity Sent (KG)" required hint={pur ? `${nf(left, 3)} KG of this purchase not yet sent` : undefined}><NumInput value={f.qtySent} onChange={set('qtySent')} /></Field>
          <Field label="Sent From Godown" required><MasterSelect master="godowns" value={f.sourceGodownId} onChange={set('sourceGodownId')} /></Field>
          <Field label="Vehicle Number"><Input value={f.vehicleNo} onChange={(v) => set('vehicleNo')(v.toUpperCase())} placeholder="e.g. MH 12 AB 1234" /></Field>
          <Field label="Driver Name"><Input value={f.driverName} onChange={set('driverName')} /></Field>
          <Field label="Driver Mobile"><Input value={f.driverMobile} onChange={set('driverMobile')} type="tel" /></Field>
          <Field label="Yard Name" required><Input value={f.yardName} onChange={set('yardName')} placeholder="Marketing yard name" /></Field>
        </FormGrid>
      </Section>
      <Section title="Cheque details (if paying by cheque)">
        <FormGrid cols={4}>
          <Field label="Cheque Number"><Input value={f.chequeNo} onChange={set('chequeNo')} /></Field>
          <Field label="Cheque Date"><Input type="date" value={f.chequeDate} onChange={set('chequeDate')} /></Field>
          <Field label="Cheque Amount (₹)"><NumInput value={f.chequeAmount} onChange={set('chequeAmount')} /></Field>
          <Field label="Cheque Status"><Select value={f.chequeStatus} onChange={(v) => set('chequeStatus')(v as ChequeStatus)} options={CHEQUE_STATUSES.map((s) => ({ value: s, label: s }))} placeholder="Select" /></Field>
          <Field label="Cheque Issued To" span={2}><Input value={f.chequeIssuedTo} onChange={set('chequeIssuedTo')} /></Field>
        </FormGrid>
        <p className="hint">When a cheque is marked <b>Cleared</b>, a payment is added automatically against the purchase.</p>
      </Section>
      <Section title="Receiving at yard (fill when onions are received)">
        <FormGrid cols={4}>
          <Field label="Quantity Received (KG)"><NumInput value={f.qtyReceived} onChange={set('qtyReceived')} /></Field>
          <Field label="Receiving Date"><Input type="date" value={f.receivedDate} onChange={set('receivedDate')} /></Field>
          <Field label="Store Received Stock In" required><MasterSelect master="godowns" value={f.receivingGodownId} onChange={set('receivingGodownId')} /></Field>
          <Field label="Quantity Difference"><ReadOnly><span className={diff && diff > 0 ? 'neg' : ''}>{diff === null ? 'Not received yet' : `${nf(diff, 3)} KG short`}</span></ReadOnly></Field>
          <Field label="Remarks" span={4}><Textarea value={f.remarks} onChange={set('remarks')} /></Field>
        </FormGrid>
      </Section>
    </FormModal>
  );
}

export default function Yard() {
  const db = useDB();
  const [tab, setTab] = useState('entries');
  const [form, setForm] = useState<YardEntry | null | undefined>(undefined);
  useOpenNew(() => setForm(null));
  const entries = [...db.yardEntries].sort((a, b) => b.date.localeCompare(a.date));
  const pending = entries.filter((y) => y.qtyReceivedKg === undefined);
  const cheques = useMemo(() => [...db.cheques].sort((a, b) => b.date.localeCompare(a.date)), [db.cheques]);
  const pendingCheques = cheques.filter((c) => c.status === 'Issued' || c.status === 'Pending');
  const sent = entries.reduce((s, y) => s + y.qtySentKg, 0), recv = entries.reduce((s, y) => s + (y.qtyReceivedKg || 0), 0);
  const shortage = entries.filter((y) => y.qtyReceivedKg !== undefined).reduce((s, y) => s + (y.qtySentKg - (y.qtyReceivedKg || 0)), 0);
  const cols: Column<YardEntry>[] = [
    { header: 'Entry No.', text: (y) => y.no, render: (y) => <b>{y.no}</b> }, { header: 'Date', text: (y) => y.date, render: (y) => fmtDate(y.date) },
    { header: 'Purchase', text: (y) => get('purchases', y.purchaseId)?.no || '—' }, { header: 'Supplier', text: (y) => nm(db.suppliers, y.supplierId) },
    { header: 'Yard', text: (y) => y.yardName, render: (y) => <>{y.yardName}{y.vehicleNo && <span className="cell-sub">{y.vehicleNo}</span>}</> },
    { header: 'Sent', align: 'right', text: (y) => y.qtySentKg, render: (y) => `${nf(y.qtySentKg, 3)} KG` },
    { header: 'Received', align: 'right', text: (y) => y.qtyReceivedKg ?? -1, render: (y) => y.qtyReceivedKg === undefined ? '—' : `${nf(y.qtyReceivedKg, 3)} KG` },
    { header: 'Difference', align: 'right', text: (y) => (y.qtyReceivedKg === undefined ? 0 : y.qtySentKg - y.qtyReceivedKg), render: (y) => y.qtyReceivedKg === undefined ? '—' : <span className={y.qtySentKg - y.qtyReceivedKg > 0.0005 ? 'neg' : ''}>{nf(y.qtySentKg - y.qtyReceivedKg, 3)} KG</span> },
    { header: 'Cheque', text: (y) => get('cheques', y.chequeId)?.chequeNo || '—', render: (y) => { const c = get('cheques', y.chequeId); return c ? <>{c.chequeNo}<span className="cell-sub"><Badge>{c.status}</Badge></span></> : '—'; } },
    { header: 'Status', text: (y) => (y.qtyReceivedKg === undefined ? 'In Transit' : 'Received'), render: (y) => <Badge>{y.qtyReceivedKg === undefined ? 'In Transit' : 'Received'}</Badge> },
    { header: '', noExport: true, noSort: true, render: (y) => <RowActions onEdit={() => setForm(y)} onDelete={() => confirmDelete(y.no, () => deleteYardEntry(y.id), 'Stock movements for this entry will be reversed.')} /> },
  ];
  const chCols: Column<ChequeRecord>[] = [
    { header: 'Cheque No.', text: (c) => c.chequeNo, render: (c) => <b>{c.chequeNo}</b> }, { header: 'Date', text: (c) => c.date, render: (c) => fmtDate(c.date) },
    { header: 'Issued To', text: (c) => c.issuedTo || '—' }, { header: 'Purchase', text: (c) => get('purchases', c.purchaseId)?.no || '—' },
    { header: 'Yard Entry', text: (c) => get('yardEntries', c.yardEntryId)?.no || '—' },
    { header: 'Amount', align: 'right', text: (c) => c.amount, render: (c) => <b>{inr(c.amount)}</b> },
    { header: 'Status', text: (c) => c.status, render: (c) => (
      <select className="input small" value={c.status} onClick={(e) => e.stopPropagation()} onChange={(e) => { try { setChequeStatus(c.id, e.target.value as ChequeStatus); toast(`Cheque marked ${e.target.value}.`); } catch (err) { toastError(err); } }}>
        {CHEQUE_STATUSES.map((s) => <option key={s}>{s}</option>)}
      </select>) },
    { header: '', noExport: true, noSort: true, render: (c) => !c.yardEntryId ? <RowActions onDelete={() => confirmDelete(c.chequeNo, () => deleteCheque(c.id))} /> : null },
  ];
  return (
    <>
      <PageHeader title="Marketing Yard" subtitle="Track onions sent to the yard, cheque payments and the quantity actually received." actions={<button className="btn btn-primary" onClick={() => setForm(null)}><Icon name="plus" size={16} />New Yard Entry</button>} />
      <SummaryRow items={[{ label: 'Total Sent', value: `${nf(sent, 0)} KG` }, { label: 'Total Received', value: `${nf(recv, 0)} KG`, tone: 'blue' }, { label: 'Shortage', value: `${nf(shortage, 2)} KG`, tone: 'red' }, { label: 'In Transit', value: `${pending.length} entries`, tone: 'orange' }, { label: 'Pending Cheques', value: `${pendingCheques.length} · ${inr(pendingCheques.reduce((s, c) => s + c.amount, 0), 0)}`, tone: 'orange' }]} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: 'entries', label: 'All Yard Entries', count: entries.length }, { id: 'pending', label: 'Pending (In Transit)', count: pending.length }, { id: 'cheques', label: 'Cheque History', count: cheques.length }, { id: 'pcheques', label: 'Pending Cheques', count: pendingCheques.length }]} />
      {tab === 'cheques' || tab === 'pcheques'
        ? <DataTable rows={tab === 'cheques' ? cheques : pendingCheques} columns={chCols} exportName="Cheque History" title="Cheque History" emptyTitle="No cheques recorded" emptyText="Add cheque details when creating a yard entry." />
        : <DataTable rows={tab === 'pending' ? pending : entries} columns={cols} exportName="Marketing Yard" title="Marketing Yard Report" onRowClick={setForm} emptyTitle={tab === 'pending' ? 'No pending yard entries' : 'No yard entries yet'} emptyText="Create a yard entry for onions you send to the marketing yard." emptyAction={<button className="btn btn-primary" onClick={() => setForm(null)}>New Yard Entry</button>} />}
      {form !== undefined && <YardForm record={form || undefined} onClose={() => setForm(undefined)} />}
    </>
  );
}
