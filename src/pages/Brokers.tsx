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
import { fmtDate, inr, nf, num, todayStr } from '../core/format';
import { nm } from '../core/lookup';
import { brokerStatementHtml, paymentDocHtml } from '../core/docs';
import { useOpenNew } from '../components/Layout';
import { Icon } from '../components/Icon';
import { exportExcel, printHtml } from '../core/export';
import type { BrokerOrder, BrokerOrderStatus, Payment } from '../core/types';

export function BrokerList() {
  const db = useDB();
  const ledger = useMemo(() => buildLedger(db).filter((d) => d.refType === 'brokerage'), [db]);
  return (
    <>
      <PageHeader title="Brokers" subtitle="Brokers who arrange finished goods purchases and sales, and their commission terms. Each broker has an individual ledger under Brokerage Ledger." />
      <MasterManager master="brokers" extraColumns={[
        { header: 'Deals (purchases + sales)', align: 'right', text: (b: any) => db.brokerage.filter((x) => x.brokerId === b.id).length },
        { header: 'Pending Commission', align: 'right', text: (b: any) => ledger.filter((d) => d.partyId === b.id).reduce((s, d) => s + d.outstanding, 0), render: (b: any) => inr(ledger.filter((d) => d.partyId === b.id).reduce((s, d) => s + Math.max(0, d.outstanding), 0)) },
      ]} />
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
    const deals = db.brokerage.filter((x) => x.brokerId === b.id);
    return { id: b.id, name: b.name, terms: b.commissionType === 'percent' ? `${b.commissionRate}%` : b.commissionType === 'perKg' ? `₹${b.commissionRate}/KG` : `₹${b.commissionRate} fixed`, purchases: deals.filter((x) => x.purchaseId).length, sales: deals.filter((x) => x.saleId).length, qty: deals.reduce((s, x) => s + x.qtyKg, 0), value: deals.reduce((s, x) => s + x.basicAmount, 0), earned: mine.reduce((s, d) => s + d.total, 0), paid: mine.reduce((s, d) => s + d.paid, 0), pending: mine.reduce((s, d) => s + Math.max(0, d.outstanding), 0) };
  });
  const tot = (k: 'earned' | 'paid' | 'pending') => summary.reduce((s, x) => s + x[k], 0);
  // one broker's account statement: every commission and payment with a running balance
  type Line = { id: string; date: string; no: string; desc: string; qty: number; value: number; debit: number; credit: number; pay?: Payment; balance: number; docKey?: string; pending?: number };
  const linesFor = (brokerId: string): Line[] => {
    const raw: Omit<Line, 'balance'>[] = [];
    db.brokerage.filter((b) => b.brokerId === brokerId).forEach((b) => { const p = db.purchases.find((x) => x.id === b.purchaseId); const sl = db.salesInvoices.find((x) => x.id === b.saleId); const d = ledger.find((x) => x.refId === b.id); raw.push({ id: b.id, date: b.date, no: b.no, desc: `Brokerage on ${sl ? `sale ${sl.no} (${nm(db.customers, sl.customerId)})` : `purchase ${p?.no || ''} (${nm(db.suppliers, p?.supplierId)})`} · ${nf(b.qtyKg, 0)} KG @ ${b.type === 'percent' ? b.rate + '%' : b.type === 'perKg' ? '₹' + b.rate + '/KG' : 'fixed'}`, qty: b.qtyKg, value: b.basicAmount, credit: b.amount, debit: 0, docKey: d?.key, pending: d?.outstanding }); });
    db.payments.filter((p) => p.refType === 'brokerage' && p.partyId === brokerId).forEach((p) => raw.push({ id: p.id, date: p.date, no: p.no, desc: `Commission paid (${nm(db.paymentModes, p.modeId)})`, qty: 0, value: 0, credit: 0, debit: p.amount, pay: p }));
    raw.sort((a, b) => a.date.localeCompare(b.date) || (b.credit ? 1 : -1));
    let bal = 0; return raw.map((r) => ({ ...r, balance: (bal += r.credit - r.debit) }));
  };
  const lines = useMemo(() => (broker ? linesFor(broker) : []), [db, broker, ledger]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Separate PDF / Excel file for one broker, named after that broker. */
  const statement = (brokerId: string, as: 'pdf' | 'excel') => {
    const x = summary.find((y) => y.id === brokerId)!; const list = linesFor(brokerId);
    if (as === 'pdf') { const b = db.brokers.find((y) => y.id === brokerId)!; printHtml(brokerStatementHtml({ ...x, mobile: b.mobile, address: b.address, lines: list })); return; }
    const title = `Broker Account Statement - ${x.name}`; const money = (v: number) => Math.round(v * 100) / 100;
    const head = ['Date', 'No.', 'Details', 'Qty KG', 'Deal Value', 'Commission', 'Paid', 'Balance Due'].map((header, i) => ({ header, num: i > 2 }));
    exportExcel(title, title, head, list.map((l) => [fmtDate(l.date), l.no, l.desc, l.qty || '', money(l.value), money(l.credit), money(l.debit), money(l.balance)]), ['Total', '', '', x.qty, money(x.value), money(x.earned), money(x.paid), money(x.pending)]);
  };
  const cols: Column<(typeof summary)[number]>[] = [
    { header: 'Broker', text: (s) => s.name, render: (s) => <b>{s.name}</b> }, { header: 'Commission Terms', text: (s) => s.terms }, { header: 'Purchases', align: 'right', text: (s) => s.purchases }, { header: 'Sales', align: 'right', text: (s) => s.sales }, { header: 'Quantity', align: 'right', text: (s) => s.qty, render: (s) => `${nf(s.qty, 0)} KG` },
    { header: 'Deal Value', align: 'right', text: (s) => s.value, render: (s) => inr(s.value) }, { header: 'Commission Earned', align: 'right', text: (s) => s.earned, render: (s) => inr(s.earned) },
    { header: 'Commission Paid', align: 'right', text: (s) => s.paid, render: (s) => inr(s.paid) }, { header: 'Pending', align: 'right', text: (s) => s.pending, render: (s) => <b className={s.pending > 0 ? 'neg' : ''}>{inr(s.pending)}</b> },
    { header: '', noExport: true, noSort: true, render: (s) => <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}><button className="btn btn-ghost btn-sm" onClick={() => setBroker(s.id)}>Ledger</button><button className="btn btn-ghost btn-sm" onClick={() => statement(s.id, 'pdf')}><Icon name="print" size={15} />PDF</button></div> },
  ];
  const lcols: Column<Line>[] = [
    { header: 'Date', text: (l) => l.date, render: (l) => fmtDate(l.date) }, { header: 'No.', text: (l) => l.no }, { header: 'Details', text: (l) => l.desc },
    { header: 'Commission (Cr)', align: 'right', text: (l) => l.credit, render: (l) => (l.credit ? inr(l.credit) : '') }, { header: 'Paid (Dr)', align: 'right', text: (l) => l.debit, render: (l) => (l.debit ? inr(l.debit) : '') },
    { header: 'Balance Due', align: 'right', text: (l) => l.balance, render: (l) => <b>{inr(l.balance)}</b> },
    { header: '', noExport: true, noSort: true, render: (l) => l.pay ? <RowActions onPrint={() => setDoc(l.pay!)} /> : (l.pending || 0) > 0.005 ? <button className="btn btn-primary btn-sm" onClick={() => setPay(l.docKey!)}>Pay</button> : null },
  ];
  return (
    <>
      <PageHeader title="Brokerage Ledger" subtitle="Commission earned by each broker on finished goods purchases and sales, with what is paid and pending. Open a broker to see the individual ledger." />
      <div className="filters"><FilterSelect label="Broker" value={broker} onChange={setBroker} options={db.brokers.map((b) => ({ value: b.id, label: b.name }))} /></div>
      {(() => { const x = summary.find((y) => y.id === broker); return <SummaryRow items={[...(x ? [{ label: 'Commission Terms', value: x.terms }] : []), { label: 'Commission Earned', value: inr(x ? x.earned : tot('earned'), 0) }, { label: 'Commission Paid', value: inr(x ? x.paid : tot('paid'), 0), tone: 'blue' }, { label: 'Pending Commission', value: inr(x ? x.pending : tot('pending'), 0), tone: 'orange' }]} />; })()}
      {broker ? (
        <Card title={`Account Statement – ${nm(db.brokers, broker)}`} actions={lines.length > 0 && <><button className="btn btn-ghost btn-sm" onClick={() => statement(broker, 'excel')}><Icon name="download" size={15} />Excel</button><button className="btn btn-primary btn-sm" onClick={() => statement(broker, 'pdf')}><Icon name="print" size={15} />Download PDF</button></>} pad={false}><DataTable rows={lines} columns={lcols} search={false} emptyTitle="No entries for this broker" /></Card>
      ) : <DataTable rows={summary} columns={cols} exportName="Broker Commission" title="Broker Commission Report" emptyTitle="No brokers yet" emptyText="Add brokers under Brokers. Commission is recorded automatically when a finished goods purchase or a sale is made through a broker." />}
      {pay && <PaymentForm presetKey={pay} onClose={() => setPay(null)} />}
      {doc && <DocViewer title="Brokerage Voucher" html={paymentDocHtml(db, doc)} onClose={() => setDoc(null)} />}
    </>
  );
}
