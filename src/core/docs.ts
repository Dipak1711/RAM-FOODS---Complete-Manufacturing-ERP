import type { DB, Payment, SalesInvoice, Purchase, JobWorkReceived } from './types';
import { companyHeader, esc, wrapDoc } from './export';
import { amountInWords } from './calc';
import { fmtDate, inr, nf } from './format';
import { nm } from './lookup';
import { getSettings } from './store';
import { buildLedger, jwReceivedTotals, refLabels } from './ledger';

const foot = () => { const s = getSettings(); return `<div class="foot">${esc(s.invoice.terms)}<br>${esc(s.invoice.footer)}</div>`; };
const party = (title: string, name: string, p?: { address?: string; mobile?: string; gstin?: string; city?: string }) =>
  `<div class="box"><div class="muted">${title}</div><h3>${esc(name)}</h3>${p ? `<div>${esc([p.address, p.city].filter(Boolean).join(', '))}</div>${p.mobile ? `<div>Mobile: ${esc(p.mobile)}</div>` : ''}${p.gstin ? `<div>GSTIN: ${esc(p.gstin)}</div>` : ''}` : ''}</div>`;
const kv = (k: string, v: string, cls = '') => `<div class="kv ${cls}"><span>${k}</span><b>${v}</b></div>`;

export function purchaseInvoiceHtml(db: DB, p: Purchase) {
  const sup = db.suppliers.find((s) => s.id === p.supplierId);
  const paid = buildLedger(db).find((d) => d.refType === 'purchase' && d.refId === p.id)?.paid || 0;
  const body = `${companyHeader('PURCHASE INVOICE', `<div class="right">No: <b>${esc(p.no)}</b><br>Date: ${fmtDate(p.date)}${p.billNo ? `<br>Supplier Bill No: ${esc(p.billNo)}` : ''}</div>`)}
  <div class="grid2">${party('Purchased From', sup?.name || '—', sup)}<div class="box"><div class="muted">Received At</div><h3>${esc(nm(db.godowns, p.godownId))}</h3>${p.kind === 'outside' && p.brokerId ? `<div>Through broker: ${esc(nm(db.brokers, p.brokerId))}</div>` : ''}</div></div>
  <table><thead><tr><th>#</th><th>Description</th><th class="num">Quantity</th><th class="num">Rate / KG</th><th class="num">Amount</th></tr></thead>
  <tbody><tr><td>1</td><td>${esc(nm(db.products, p.productId))}</td><td class="num">${nf(p.qtyKg, 3)} KG</td><td class="num">${inr(p.rate)}</td><td class="num">${inr(p.basicAmount)}</td></tr></tbody></table>
  <div class="totals">${kv('Basic Amount', inr(p.basicAmount))}${p.transport ? kv('Transport Charges', inr(p.transport)) : ''}${p.otherExpenses ? kv('Other Expenses', inr(p.otherExpenses)) : ''}
  ${kv('Total Payable to Supplier', inr(p.total), 'grand')}${kv('Paid', inr(paid))}${kv('Balance Due', inr(Math.max(0, p.total - paid)))}</div>
  <div class="words">Amount in words: ${amountInWords(p.total)}</div>${p.remarks ? `<p class="muted">Remarks: ${esc(p.remarks)}</p>` : ''}
  <div class="sign"><div>Supplier Signature</div><div>For ${esc(getSettings().company.name)}</div></div>${foot()}`;
  return wrapDoc(`Purchase Invoice ${p.no}`, body);
}

export function salesInvoiceHtml(db: DB, s: SalesInvoice) {
  const c = db.customers.find((x) => x.id === s.customerId);
  const paid = buildLedger(db).find((d) => d.refType === 'sale' && d.refId === s.id)?.paid || 0;
  const rows = s.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(nm(db.products, l.productId))}</td><td class="num">${nf(l.qtyKg, 3)} KG</td><td class="num">${inr(l.rate)}</td><td class="num">${inr(l.amount)}</td></tr>`).join('');
  const taxRows = s.taxMode === 'gst' ? kv(`CGST @ ${s.taxRate / 2}%`, inr(s.taxAmount / 2)) + kv(`SGST @ ${s.taxRate / 2}%`, inr(s.taxAmount / 2)) : s.taxMode === 'igst' ? kv(`IGST @ ${s.taxRate}%`, inr(s.taxAmount)) : '';
  const returned = db.salesReturns.filter((r) => r.invoiceId === s.id).reduce((a, r) => a + r.amount, 0);
  const body = `${companyHeader(s.taxMode === 'none' ? 'SALES INVOICE' : 'TAX INVOICE', `<div class="right">Invoice No: <b>${esc(s.no)}</b><br>Date: ${fmtDate(s.date)}${s.dueDate ? `<br>Due: ${fmtDate(s.dueDate)}` : ''}</div>`)}
  <div class="grid2">${party('Billed To', c?.name || '—', c)}<div class="box"><div class="muted">Dispatch</div>${s.vehicleNo ? `<div>Vehicle: ${esc(s.vehicleNo)}</div>` : '<div>—</div>'}</div></div>
  <table><thead><tr><th>#</th><th>Product</th><th class="num">Quantity</th><th class="num">Rate / KG</th><th class="num">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="totals">${kv('Subtotal', inr(s.subtotal))}${s.discount ? kv('Discount', '- ' + inr(s.discount)) : ''}${taxRows}${s.transport ? kv('Transport Charges', inr(s.transport)) : ''}
  ${kv('Grand Total', inr(s.total), 'grand')}${returned ? kv('Sales Returns', '- ' + inr(returned)) : ''}${kv('Received', inr(paid))}${kv('Balance Due', inr(Math.max(0, s.total - returned - paid)))}</div>
  <div class="words">Amount in words: ${amountInWords(s.total)}</div>
  ${getSettings().company.bankDetails ? `<div class="box" style="margin-top:12px"><b>Bank Details</b><br>${esc(getSettings().company.bankDetails).replace(/\n/g, '<br>')}</div>` : ''}
  <div class="sign"><div>Customer Signature</div><div>For ${esc(getSettings().company.name)}</div></div>${foot()}`;
  return wrapDoc(`Invoice ${s.no}`, body);
}

export function jobWorkInvoiceHtml(db: DB, j: JobWorkReceived) {
  const c = db.jobWorkCompanies.find((x) => x.id === j.clientId);
  const t = jwReceivedTotals(j);
  const paid = buildLedger(db).find((d) => d.refType === 'jobReceived' && d.refId === j.id)?.paid || 0;
  const body = `${companyHeader('JOB WORK INVOICE', `<div class="right">Job Work No: <b>${esc(j.no)}</b><br>Date: ${fmtDate(j.date)}</div>`)}
  <div class="grid2">${party('Billed To', c?.name || '—', c)}<div class="box"><div class="muted">Work Details</div><div>${esc(j.requirements || 'Processing work')}</div></div></div>
  <table><thead><tr><th>#</th><th>Description</th><th class="num">Received</th><th class="num">Completed</th><th class="num">Rate / KG</th><th class="num">Amount</th></tr></thead>
  <tbody><tr><td>1</td><td>Job work processing – ${esc(nm(db.products, j.productId))}</td><td class="num">${nf(j.receivedKg, 3)} KG</td><td class="num">${nf(j.completedKg, 3)} KG</td><td class="num">${inr(j.rate)}</td><td class="num">${inr(t.charges)}</td></tr></tbody></table>
  <div class="totals">${kv('Delivered', nf(t.delivered, 3) + ' KG')}${kv('Total Job Charges', inr(t.charges), 'grand')}${kv('Received', inr(paid))}${kv('Balance Due', inr(Math.max(0, t.charges - paid)))}</div>
  <div class="words">Amount in words: ${amountInWords(t.charges)}</div>
  <div class="sign"><div>Client Signature</div><div>For ${esc(getSettings().company.name)}</div></div>${foot()}`;
  return wrapDoc(`Job Work Invoice ${j.no}`, body);
}

export function paymentDocHtml(db: DB, p: Payment) {
  const isReceipt = p.direction === 'receipt';
  const title = isReceipt ? 'PAYMENT RECEIPT' : p.refType === 'brokerage' ? 'BROKERAGE VOUCHER' : 'PAYMENT VOUCHER';
  const doc = buildLedger(db).find((d) => d.refType === p.refType && d.refId === p.refId);
  const partyName = doc?.partyName || '—';
  const body = `${companyHeader(title, `<div class="right">No: <b>${esc(p.no)}</b><br>Date: ${fmtDate(p.date)}</div>`)}
  <div class="grid2"><div class="box"><div class="muted">${isReceipt ? 'Received From' : 'Paid To'}</div><h3>${esc(partyName)}</h3></div>
  <div class="box"><div class="muted">Against</div><h3>${esc(doc ? `${refLabels[p.refType]} ${doc.no}` : refLabels[p.refType])}</h3>${doc ? `<div>Bill total: ${inr(doc.total)} · Balance: ${inr(Math.max(0, doc.outstanding))}</div>` : ''}</div></div>
  <div class="box" style="font-size:15px">${kv(isReceipt ? 'Amount Received' : 'Amount Paid', inr(p.amount), 'grand')}${kv('Payment Mode', esc(nm(db.paymentModes, p.modeId)))}${p.reference ? kv('Reference / Cheque No.', esc(p.reference)) : ''}</div>
  <div class="words">Amount in words: ${amountInWords(p.amount)}</div>${p.remarks ? `<p class="muted">Remarks: ${esc(p.remarks)}</p>` : ''}
  <div class="sign"><div>${isReceipt ? 'Payer' : 'Receiver'} Signature</div><div>For ${esc(getSettings().company.name)}</div></div>${foot()}`;
  return wrapDoc(`${title} ${p.no}`, body);
}
