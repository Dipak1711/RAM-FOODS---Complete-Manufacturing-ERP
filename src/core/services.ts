import type {
  Batch, BrokerOrder, ChequeStatus, CollectionName, CommissionType, Expense, JWDelivery, JWReceipt, JobWorkGiven, JobWorkReceived,
  MovementReason, Payment, PayRefType, Purchase, SaleLine, SalesInvoice, SalesOrder, SalesReturn, StockTransfer, TaxMode, Attachment, BatchOutput,
} from './types';
import { AppError, fail, get, getDB, list, nextNumber, remove, removeWhere, save, transaction, isReferenced } from './store';
import { brokerageAmount, invoiceTotals, purchaseTotals, toKg } from './calc';
import { num, round2, round3, uid } from './format';
import { buildLedger, jwGivenTotals, jwReceivedTotals } from './ledger';

// ---------------- helpers ----------------
const isNew = (name: CollectionName, id?: string) => !id || !get(name, id);
interface MoveSpec { productId: string; godownId: string; direction: 'IN' | 'OUT'; qtyKg: number; reason: MovementReason; remarks?: string; external?: boolean; date?: string }

/** Replace ALL stock movements belonging to one document – this is what prevents duplicate/missed stock changes. */
function setMovements(refType: string, refId: string, refNo: string, date: string, items: MoveSpec[]) {
  removeWhere('stockMovements', (m) => m.refType === refType && m.refId === refId);
  for (const it of items) {
    if (num(it.qtyKg) <= 0) continue;
    save('stockMovements', { date: it.date || date, productId: it.productId, godownId: it.godownId, direction: it.direction, qtyKg: round3(it.qtyKg), reason: it.reason, refType, refId, refNo, remarks: it.remarks, external: it.external });
  }
}
const clearMovements = (refType: string, refId: string) => removeWhere('stockMovements', (m) => m.refType === refType && m.refId === refId);

interface PaySpec { date: string; direction: 'receipt' | 'payment'; refType: PayRefType; refId: string; partyId: string; amount: number; modeId?: string; remarks?: string }
function syncPayment(autoRef: string, spec: PaySpec | null) {
  const ex = list('payments').find((p) => p.autoRef === autoRef);
  if (!spec || num(spec.amount) <= 0) { if (ex) remove('payments', ex.id); return; }
  save('payments', { id: ex?.id, no: ex?.no || nextNumber(spec.direction), ...spec, amount: round2(spec.amount), autoRef });
}
function assertNotOverpaid(refType: PayRefType, refId: string) {
  const d = buildLedger(getDB()).find((x) => x.refType === refType && x.refId === refId);
  if (d && d.outstanding < -0.01) fail(`Payments (${d.paid.toLocaleString('en-IN')}) would be more than the amount due (${d.total.toLocaleString('en-IN')}) for ${d.no}.`);
}
const manualPayments = (refType: PayRefType, refId: string) => list('payments').filter((p) => p.refType === refType && p.refId === refId && !p.autoRef?.includes('-init:'));
const mustBeTxt = (v: unknown, msg: string) => { if (!v || !String(v).trim()) fail(msg); };
const unitFactor = (unitId?: string) => get('units', unitId)?.toKg || 1;
const modeIdOf = (name: string) => list('paymentModes').find((m) => m.name.toLowerCase() === name.toLowerCase())?.id;

// ---------------- purchases ----------------
export interface PurchaseInput {
  id?: string; date: string; kind: 'own' | 'outside'; supplierId: string; productId: string; qty: number; unitId: string; rate: number;
  transport: number; otherExpenses: number; godownId: string; billNo?: string; brokerId?: string; brokerOrderId?: string;
  brokerageType?: CommissionType; brokerageRate?: number; paidNow: number; paymentModeId?: string; remarks?: string; attachment?: Attachment;
}
export function savePurchase(i: PurchaseInput): Purchase {
  return transaction(() => {
    mustBeTxt(i.date, 'Please select the purchase date.');
    mustBeTxt(i.supplierId, 'Please select a supplier.');
    mustBeTxt(i.productId, 'Please select the product.');
    mustBeTxt(i.godownId, 'Please select the godown where stock will be received.');
    if (num(i.qty) <= 0) fail('Quantity must be more than zero.');
    if (num(i.rate) < 0) fail('Rate cannot be negative.');
    const qtyKg = toKg(i.qty, unitFactor(i.unitId));
    const brokerId = i.kind === 'outside' ? i.brokerId || undefined : undefined;
    const bAmt = brokerId ? brokerageAmount(i.brokerageType, num(i.brokerageRate), qtyKg, round2(qtyKg * num(i.rate))) : 0;
    const t = purchaseTotals({ qtyKg, rate: i.rate, transport: i.transport, otherExpenses: i.otherExpenses, brokerageAmount: bAmt });
    if (num(i.paidNow) < 0) fail('Amount paid cannot be negative.');
    if (num(i.paidNow) > t.total + 0.01) fail('Amount paid now cannot be more than the supplier amount.');
    const existing = isNew('purchases', i.id) ? undefined : get('purchases', i.id)!;
    const rec = save('purchases', {
      id: i.id, no: existing?.no || nextNumber('purchase'), date: i.date, kind: i.kind, supplierId: i.supplierId, productId: i.productId,
      qty: num(i.qty), unitId: i.unitId, qtyKg, rate: num(i.rate), basicAmount: t.basic, transport: num(i.transport), otherExpenses: num(i.otherExpenses),
      total: t.total, godownId: i.godownId, billNo: i.billNo, brokerId, brokerOrderId: brokerId ? i.brokerOrderId || undefined : undefined,
      brokerageType: brokerId ? i.brokerageType : undefined, brokerageRate: brokerId ? num(i.brokerageRate) : undefined, brokerageAmount: bAmt, finalCost: t.finalCost,
      paidNow: num(i.paidNow), paymentModeId: i.paymentModeId, remarks: i.remarks, attachment: i.attachment,
    });
    setMovements('purchase', rec.id, rec.no, rec.date, [{ productId: rec.productId, godownId: rec.godownId, direction: 'IN', qtyKg, reason: 'purchase' }]);
    syncPayment(`purchase-init:${rec.id}`, { date: rec.date, direction: 'payment', refType: 'purchase', refId: rec.id, partyId: rec.supplierId, amount: num(i.paidNow), modeId: i.paymentModeId, remarks: 'Paid at the time of purchase' });
    // brokerage record
    const bro = list('brokerage').find((b) => b.purchaseId === rec.id);
    if (brokerId && bAmt > 0) {
      save('brokerage', { id: bro?.id, no: bro?.no || nextNumber('brokerage'), date: rec.date, brokerId, purchaseId: rec.id, qtyKg, basicAmount: t.basic, type: i.brokerageType || 'percent', rate: num(i.brokerageRate), amount: bAmt });
      assertNotOverpaid('brokerage', bro?.id || list('brokerage').find((b) => b.purchaseId === rec.id)!.id);
    } else if (bro) {
      if (manualPayments('brokerage', bro.id).length) fail('Brokerage payments exist for this purchase. Delete them first.');
      remove('brokerage', bro.id);
    }
    assertNotOverpaid('purchase', rec.id);
    if (existing?.brokerOrderId && existing.brokerOrderId !== rec.brokerOrderId) refreshBrokerOrder(existing.brokerOrderId);
    if (rec.brokerOrderId) refreshBrokerOrder(rec.brokerOrderId);
    // keep linked yard entries consistent
    return rec;
  });
}
export function deletePurchase(id: string) {
  transaction(() => {
    const p = get('purchases', id); if (!p) return;
    if (list('yardEntries').some((y) => y.purchaseId === id)) fail('This purchase has Marketing Yard entries. Delete those first.');
    if (list('batches').some((b) => b.purchaseId === id)) fail('This purchase is used in a processing batch. Delete that batch first.');
    if (list('cheques').some((c) => c.purchaseId === id)) fail('This purchase has cheque records. Delete those first.');
    if (manualPayments('purchase', id).length) fail('Payments are recorded against this purchase. Delete the payments first.');
    const bro = list('brokerage').find((b) => b.purchaseId === id);
    if (bro) { if (manualPayments('brokerage', bro.id).length) fail('Brokerage payments exist for this purchase. Delete them first.'); remove('brokerage', bro.id); }
    syncPayment(`purchase-init:${id}`, null);
    clearMovements('purchase', id);
    remove('purchases', id);
    if (p.brokerOrderId) refreshBrokerOrder(p.brokerOrderId);
  });
}

// ---------------- broker orders ----------------
export function refreshBrokerOrder(orderId: string) {
  const o = get('brokerOrders', orderId); if (!o || o.status === 'Cancelled') return;
  const got = round3(list('purchases').filter((p) => p.brokerOrderId === orderId).reduce((s, p) => s + p.qtyKg, 0));
  const status = got >= o.qtyKg - 0.0005 && got > 0 ? 'Fulfilled' : got > 0 ? 'In Progress' : 'Open';
  if (status !== o.status) save('brokerOrders', { ...o, status });
}
export function saveBrokerOrder(i: Omit<BrokerOrder, 'no' | 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) {
  return transaction(() => {
    mustBeTxt(i.brokerId, 'Please select a broker.'); mustBeTxt(i.productId, 'Please select the required product.');
    if (num(i.qtyKg) <= 0) fail('Required quantity must be more than zero.');
    const ex = isNew('brokerOrders', i.id) ? undefined : get('brokerOrders', i.id)!;
    const rec = save('brokerOrders', { ...i, no: ex?.no || nextNumber('brokerOrder') });
    refreshBrokerOrder(rec.id);
    return rec;
  });
}
export function deleteBrokerOrder(id: string) {
  transaction(() => {
    if (list('purchases').some((p) => p.brokerOrderId === id)) fail('Purchases are linked to this order. Unlink or delete them first.');
    remove('brokerOrders', id);
  });
}

// ---------------- cheques & marketing yard ----------------
function chequePayment(chequeId: string) {
  const c = get('cheques', chequeId); if (!c) return;
  const pur = get('purchases', c.purchaseId);
  if (c.status === 'Cleared' && pur) {
    syncPayment(`cheque:${c.id}`, { date: c.date, direction: 'payment', refType: 'purchase', refId: pur.id, partyId: pur.supplierId, amount: c.amount, modeId: modeIdOf('Cheque'), remarks: `Cheque ${c.chequeNo} cleared` });
    assertNotOverpaid('purchase', pur.id);
  } else syncPayment(`cheque:${c.id}`, null);
}
export interface ChequeInput { id?: string; chequeNo: string; date: string; amount: number; issuedTo: string; status: ChequeStatus; purchaseId?: string; yardEntryId?: string }
export function saveCheque(i: ChequeInput) {
  return transaction(() => {
    mustBeTxt(i.chequeNo, 'Please enter the cheque number.'); mustBeTxt(i.date, 'Please enter the cheque date.');
    if (num(i.amount) <= 0) fail('Cheque amount must be more than zero.');
    const ex = isNew('cheques', i.id) ? undefined : get('cheques', i.id)!;
    const pur = get('purchases', i.purchaseId);
    const rec = save('cheques', { ...i, amount: num(i.amount), no: ex?.no || nextNumber('cheque'), supplierId: pur?.supplierId });
    chequePayment(rec.id);
    return rec;
  });
}
export function setChequeStatus(id: string, status: ChequeStatus) {
  transaction(() => { const c = get('cheques', id); if (!c) return; save('cheques', { ...c, status }); chequePayment(id); });
}
export function deleteCheque(id: string) {
  transaction(() => {
    const c = get('cheques', id); if (!c) return;
    if (c.yardEntryId && get('yardEntries', c.yardEntryId)) fail('This cheque belongs to a Marketing Yard entry. Edit that entry to remove it.');
    syncPayment(`cheque:${id}`, null); remove('cheques', id);
  });
}

export interface YardInput {
  id?: string; date: string; purchaseId: string; qtySent: number; unitId: string; sourceGodownId: string; vehicleNo?: string; driverName?: string; driverMobile?: string;
  yardName: string; receivingGodownId: string; chequeNo?: string; chequeDate?: string; chequeAmount?: number; chequeIssuedTo?: string; chequeStatus?: ChequeStatus;
  qtyReceived?: number | ''; receivedDate?: string; remarks?: string;
}
export function saveYardEntry(i: YardInput) {
  return transaction(() => {
    const pur = get('purchases', i.purchaseId); if (!pur) return fail('Please select the purchase that was sent to the yard.');
    mustBeTxt(i.date, 'Please select the date.'); mustBeTxt(i.yardName, 'Please enter the yard name.');
    mustBeTxt(i.sourceGodownId, 'Please select the godown the onions are sent from.');
    mustBeTxt(i.receivingGodownId, 'Please select the godown where received onions are stored.');
    const sent = toKg(i.qtySent, unitFactor(i.unitId));
    if (sent <= 0) fail('Quantity sent must be more than zero.');
    const ex = isNew('yardEntries', i.id) ? undefined : get('yardEntries', i.id)!;
    const alreadySent = list('yardEntries').filter((y) => y.purchaseId === pur.id && y.id !== i.id).reduce((s, y) => s + y.qtySentKg, 0);
    if (alreadySent + sent > pur.qtyKg + 0.001) fail(`Only ${round3(pur.qtyKg - alreadySent).toLocaleString('en-IN')} KG of this purchase is left to send.`);
    const hasRecv = i.qtyReceived !== '' && i.qtyReceived !== undefined && num(i.qtyReceived) >= 0 && !!i.receivedDate;
    if ((i.qtyReceived !== '' && i.qtyReceived !== undefined) && !i.receivedDate) fail('Please enter the receiving date.');
    const recv = hasRecv ? toKg(num(i.qtyReceived), unitFactor(i.unitId)) : undefined;
    if (recv !== undefined && recv > sent + 0.001) fail('Quantity received cannot be more than quantity sent.');
    const id = i.id || uid();
    const wantsCheque = !!i.chequeNo?.trim();
    let chequeId = ex?.chequeId;
    if (wantsCheque) {
      const c = saveCheque({ id: chequeId, chequeNo: i.chequeNo!.trim(), date: i.chequeDate || i.date, amount: num(i.chequeAmount), issuedTo: i.chequeIssuedTo || '', status: i.chequeStatus || 'Issued', purchaseId: pur.id, yardEntryId: id });
      chequeId = c.id;
    } else if (chequeId) { syncPayment(`cheque:${chequeId}`, null); remove('cheques', chequeId); chequeId = undefined; }
    const rec = save('yardEntries', {
      id, no: ex?.no || nextNumber('yard'), date: i.date, purchaseId: pur.id, supplierId: pur.supplierId, productId: pur.productId, qtySentKg: sent,
      sourceGodownId: i.sourceGodownId, vehicleNo: i.vehicleNo, driverName: i.driverName, driverMobile: i.driverMobile, yardName: i.yardName.trim(),
      receivingGodownId: i.receivingGodownId, chequeId, qtyReceivedKg: recv, receivedDate: recv !== undefined ? i.receivedDate : undefined, remarks: i.remarks,
    });
    setMovements('yard', rec.id, rec.no, rec.date, [
      { productId: rec.productId, godownId: rec.sourceGodownId, direction: 'OUT', qtyKg: sent, reason: 'yard-out' },
      ...(recv !== undefined ? [{ productId: rec.productId, godownId: rec.receivingGodownId, direction: 'IN' as const, qtyKg: recv, reason: 'yard-in' as MovementReason, date: rec.receivedDate }] : []),
    ]);
    return rec;
  });
}
export function deleteYardEntry(id: string) {
  transaction(() => {
    const y = get('yardEntries', id); if (!y) return;
    if (y.chequeId) { syncPayment(`cheque:${y.chequeId}`, null); remove('cheques', y.chequeId); }
    clearMovements('yard', id); remove('yardEntries', id);
  });
}

// ---------------- production ----------------
export interface BatchInput {
  id?: string; date: string; purchaseId?: string; rawProductId: string; inputQty: number; unitId: string; departmentId?: string; divisionId?: string;
  location?: string; responsible?: string; godownId: string; outputGodownId: string; labour: number; processingExpenses: number; otherExpenses: number;
  outputs: { id?: string; productId: string; qtyKg: number }[]; status: Batch['status']; remarks?: string;
}
export function saveBatch(i: BatchInput) {
  return transaction(() => {
    mustBeTxt(i.date, 'Please select the processing date.'); mustBeTxt(i.rawProductId, 'Please select the raw material.');
    mustBeTxt(i.godownId, 'Please select the godown the raw material is taken from.'); mustBeTxt(i.outputGodownId, 'Please select the godown for finished products.');
    const inputKg = toKg(i.inputQty, unitFactor(i.unitId));
    if (inputKg <= 0) fail('Input quantity must be more than zero.');
    const outputs: BatchOutput[] = i.outputs.filter((o) => o.productId || num(o.qtyKg) > 0).map((o) => ({ id: o.id || uid(), productId: o.productId, qtyKg: round3(num(o.qtyKg)) }));
    if (outputs.some((o) => !o.productId)) fail('Please select a product for every output row.');
    if (outputs.some((o) => o.qtyKg <= 0)) fail('Every output row needs a quantity above zero.');
    const totalOut = outputs.reduce((s, o) => s + o.qtyKg, 0);
    if (totalOut > inputKg + 0.001) fail(`Total output (${round3(totalOut)} KG) cannot be more than input (${inputKg} KG).`);
    if (i.status === 'Completed' && !outputs.length) fail('Add at least one output product to complete the batch.');
    const ex = isNew('batches', i.id) ? undefined : get('batches', i.id)!;
    const rec = save('batches', {
      id: i.id, no: ex?.no || nextNumber('batch'), date: i.date, purchaseId: i.purchaseId || undefined, rawProductId: i.rawProductId, inputKg,
      departmentId: i.departmentId, divisionId: i.divisionId, location: i.location, responsible: i.responsible, godownId: i.godownId, outputGodownId: i.outputGodownId,
      labour: num(i.labour), processingExpenses: num(i.processingExpenses), otherExpenses: num(i.otherExpenses), outputs, status: i.status, remarks: i.remarks,
    });
    setMovements('batch', rec.id, rec.no, rec.date, [
      { productId: rec.rawProductId, godownId: rec.godownId, direction: 'OUT', qtyKg: inputKg, reason: 'production-use' },
      ...(rec.status === 'Completed' ? outputs.map((o) => ({ productId: o.productId, godownId: rec.outputGodownId, direction: 'IN' as const, qtyKg: o.qtyKg, reason: 'production-in' as MovementReason })) : []),
    ]);
    return rec;
  });
}
export function deleteBatch(id: string) { transaction(() => { clearMovements('batch', id); remove('batches', id); }); }

// ---------------- inventory ----------------
export function saveTransfer(i: { id?: string; date: string; productId: string; fromGodownId: string; toGodownId: string; qty: number; unitId: string; remarks?: string }) {
  return transaction(() => {
    mustBeTxt(i.productId, 'Please select the product.'); mustBeTxt(i.fromGodownId, 'Please select the "from" godown.'); mustBeTxt(i.toGodownId, 'Please select the "to" godown.');
    if (i.fromGodownId === i.toGodownId) fail('"From" and "To" godown must be different.');
    const qtyKg = toKg(i.qty, unitFactor(i.unitId));
    if (qtyKg <= 0) fail('Quantity must be more than zero.');
    const ex = isNew('stockTransfers', i.id) ? undefined : get('stockTransfers', i.id)!;
    const rec = save('stockTransfers', { id: i.id, no: ex?.no || nextNumber('transfer'), date: i.date, productId: i.productId, fromGodownId: i.fromGodownId, toGodownId: i.toGodownId, qtyKg, remarks: i.remarks } as Omit<StockTransfer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string });
    setMovements('transfer', rec.id, rec.no, rec.date, [
      { productId: rec.productId, godownId: rec.fromGodownId, direction: 'OUT', qtyKg, reason: 'transfer-out' },
      { productId: rec.productId, godownId: rec.toGodownId, direction: 'IN', qtyKg, reason: 'transfer-in' },
    ]);
    return rec;
  });
}
export function deleteTransfer(id: string) { transaction(() => { clearMovements('transfer', id); remove('stockTransfers', id); }); }

export function saveAdjustment(i: { date: string; productId: string; godownId: string; kind: 'opening' | 'increase' | 'decrease'; qtyKg: number; remarks?: string }) {
  return transaction(() => {
    mustBeTxt(i.productId, 'Please select the product.'); mustBeTxt(i.godownId, 'Please select the godown.');
    if (num(i.qtyKg) <= 0) fail('Quantity must be more than zero.');
    const id = uid();
    save('stockMovements', {
      id, date: i.date, productId: i.productId, godownId: i.godownId, direction: i.kind === 'decrease' ? 'OUT' : 'IN', qtyKg: round3(num(i.qtyKg)),
      reason: i.kind === 'opening' ? 'opening' : i.kind === 'increase' ? 'adjustment-in' : 'adjustment-out', refType: 'adjustment', refId: id, refNo: i.kind === 'opening' ? 'OPENING' : 'ADJUSTMENT', remarks: i.remarks,
    });
  });
}
export function deleteAdjustment(id: string) {
  transaction(() => {
    const m = get('stockMovements', id); if (!m) return;
    if (m.refType !== 'adjustment') fail('Only manual stock adjustments can be deleted here. Edit the original transaction instead.');
    remove('stockMovements', id);
  });
}

// ---------------- sales ----------------
type LineInput = { id?: string; productId: string; godownId: string; qty: number; unitId: string; rate: number };
function buildLines(lines: LineInput[]): SaleLine[] {
  if (!lines.length) fail('Add at least one product.');
  return lines.map((l, n) => {
    if (!l.productId) fail(`Row ${n + 1}: please select a product.`);
    if (!l.godownId) fail(`Row ${n + 1}: please select a godown.`);
    const qtyKg = toKg(l.qty, unitFactor(l.unitId));
    if (qtyKg <= 0) fail(`Row ${n + 1}: quantity must be more than zero.`);
    if (num(l.rate) < 0) fail(`Row ${n + 1}: rate cannot be negative.`);
    return { id: l.id || uid(), productId: l.productId, godownId: l.godownId, qtyKg, rate: num(l.rate), amount: round2(qtyKg * num(l.rate)) };
  });
}
export interface InvoiceInput {
  id?: string; date: string; customerId: string; orderId?: string; lines: LineInput[]; discount: number; taxMode: TaxMode; taxRate: number; transport: number;
  paidNow: number; paymentModeId?: string; dueDate?: string; vehicleNo?: string; remarks?: string;
}
export function saveInvoice(i: InvoiceInput) {
  return transaction(() => {
    mustBeTxt(i.customerId, 'Please select a customer.'); mustBeTxt(i.date, 'Please select the invoice date.');
    const lines = buildLines(i.lines);
    const t = invoiceTotals(lines, num(i.discount), i.taxMode, num(i.taxRate), num(i.transport));
    if (num(i.discount) > t.subtotal) fail('Discount cannot be more than the invoice amount.');
    if (num(i.paidNow) < 0 || num(i.paidNow) > t.total + 0.01) fail('Amount received now cannot be more than the invoice total.');
    const ex = isNew('salesInvoices', i.id) ? undefined : get('salesInvoices', i.id)!;
    const rec = save('salesInvoices', {
      id: i.id, no: ex?.no || nextNumber('invoice'), date: i.date, customerId: i.customerId, orderId: i.orderId || undefined, lines, subtotal: t.subtotal, discount: num(i.discount),
      taxMode: i.taxMode, taxRate: i.taxMode === 'none' ? 0 : num(i.taxRate), taxAmount: t.taxAmount, transport: num(i.transport), total: t.total,
      paidNow: num(i.paidNow), paymentModeId: i.paymentModeId, dueDate: i.dueDate, vehicleNo: i.vehicleNo, remarks: i.remarks,
    } as Omit<SalesInvoice, 'id' | 'createdAt' | 'updatedAt'> & { id?: string });
    setMovements('sale', rec.id, rec.no, rec.date, lines.map((l) => ({ productId: l.productId, godownId: l.godownId, direction: 'OUT' as const, qtyKg: l.qtyKg, reason: 'sale' as MovementReason })));
    syncPayment(`sale-init:${rec.id}`, { date: rec.date, direction: 'receipt', refType: 'sale', refId: rec.id, partyId: rec.customerId, amount: num(i.paidNow), modeId: i.paymentModeId, remarks: 'Received at the time of sale' });
    assertNotOverpaid('sale', rec.id);
    if (rec.orderId) { const o = get('salesOrders', rec.orderId); if (o && o.status === 'Open') save('salesOrders', { ...o, status: 'Invoiced' }); }
    if (ex?.orderId && ex.orderId !== rec.orderId) { const o = get('salesOrders', ex.orderId); if (o && o.status === 'Invoiced') save('salesOrders', { ...o, status: 'Open' }); }
    return rec;
  });
}
export function deleteInvoice(id: string) {
  transaction(() => {
    const s = get('salesInvoices', id); if (!s) return;
    if (list('salesReturns').some((r) => r.invoiceId === id)) fail('Sales returns exist for this invoice. Delete them first.');
    if (manualPayments('sale', id).length) fail('Payments are recorded against this invoice. Delete the payments first.');
    syncPayment(`sale-init:${id}`, null); clearMovements('sale', id); remove('salesInvoices', id);
    if (s.orderId) { const o = get('salesOrders', s.orderId); if (o) save('salesOrders', { ...o, status: 'Open' }); }
  });
}
export function saveSalesOrder(i: { id?: string; date: string; customerId: string; lines: LineInput[]; expectedDate?: string; status: SalesOrder['status']; remarks?: string }) {
  return transaction(() => {
    mustBeTxt(i.customerId, 'Please select a customer.');
    const lines = buildLines(i.lines);
    const ex = isNew('salesOrders', i.id) ? undefined : get('salesOrders', i.id)!;
    return save('salesOrders', { id: i.id, no: ex?.no || nextNumber('salesOrder'), date: i.date, customerId: i.customerId, lines, expectedDate: i.expectedDate, status: i.status, remarks: i.remarks });
  });
}
export function deleteSalesOrder(id: string) {
  transaction(() => { if (list('salesInvoices').some((s) => s.orderId === id)) fail('An invoice was created from this order. Delete the invoice first.'); remove('salesOrders', id); });
}
export function saveSalesReturn(i: { id?: string; date: string; invoiceId: string; lines: LineInput[]; reason?: string; remarks?: string }) {
  return transaction(() => {
    const inv = get('salesInvoices', i.invoiceId); if (!inv) return fail('Please select the sales invoice.');
    const lines = buildLines(i.lines.filter((l) => num(l.qty) > 0));
    const others = list('salesReturns').filter((r) => r.invoiceId === inv.id && r.id !== i.id);
    for (const l of lines) {
      const sold = inv.lines.filter((x) => x.productId === l.productId).reduce((s, x) => s + x.qtyKg, 0);
      const back = others.flatMap((r) => r.lines).filter((x) => x.productId === l.productId).reduce((s, x) => s + x.qtyKg, 0);
      const mine = lines.filter((x) => x.productId === l.productId).reduce((s, x) => s + x.qtyKg, 0);
      if (mine + back > sold + 0.001) fail(`Return quantity is more than what was sold on this invoice (${round3(sold - back)} KG can still be returned).`);
    }
    const factor = inv.subtotal > 0 ? 1 - inv.discount / inv.subtotal : 1;
    const amount = round2(lines.reduce((s, l) => s + l.amount, 0) * factor * (1 + (inv.taxMode === 'none' ? 0 : inv.taxRate) / 100));
    const ex = isNew('salesReturns', i.id) ? undefined : get('salesReturns', i.id)!;
    const rec = save('salesReturns', { id: i.id, no: ex?.no || nextNumber('salesReturn'), date: i.date, invoiceId: inv.id, customerId: inv.customerId, lines, amount, reason: i.reason, remarks: i.remarks } as Omit<SalesReturn, 'id' | 'createdAt' | 'updatedAt'> & { id?: string });
    setMovements('salesReturn', rec.id, rec.no, rec.date, lines.map((l) => ({ productId: l.productId, godownId: l.godownId, direction: 'IN' as const, qtyKg: l.qtyKg, reason: 'sale-return' as MovementReason })));
    return rec;
  });
}
export function deleteSalesReturn(id: string) { transaction(() => { clearMovements('salesReturn', id); remove('salesReturns', id); }); }

// ---------------- job work ----------------
function syncJWGivenMovements(j: JobWorkGiven) {
  setMovements('jobGiven', j.id, j.no, j.date, [
    { productId: j.productId, godownId: j.godownId, direction: 'OUT', qtyKg: j.sentKg, reason: 'jobwork-out' },
    ...j.receipts.map((r) => ({ productId: r.productId, godownId: r.godownId, direction: 'IN' as const, qtyKg: r.qtyKg, reason: 'jobwork-in' as MovementReason, date: r.date, remarks: r.remarks })),
  ]);
}
export interface JWGivenInput { id?: string; date: string; companyId: string; description: string; materialIssued?: string; productId: string; godownId: string; sentQty: number; unitId: string; expectedReturnDate?: string; rate: number; remarks?: string }
export function saveJWGiven(i: JWGivenInput) {
  return transaction(() => {
    mustBeTxt(i.companyId, 'Please select the company.'); mustBeTxt(i.description, 'Please describe the work.'); mustBeTxt(i.productId, 'Please select the product.'); mustBeTxt(i.godownId, 'Please select the sending godown.');
    const sentKg = toKg(i.sentQty, unitFactor(i.unitId)); if (sentKg <= 0) fail('Quantity sent must be more than zero.');
    const ex = isNew('jobWorkGiven', i.id) ? undefined : get('jobWorkGiven', i.id)!;
    const receipts = ex?.receipts || [];
    const done = receipts.reduce((s, r) => s + r.qtyKg + r.rejectedKg, 0);
    if (sentKg < done - 0.001) fail(`Quantity sent cannot be less than material already received back (${round3(done)} KG).`);
    const rec = save('jobWorkGiven', { id: i.id, no: ex?.no || nextNumber('jobGiven'), date: i.date, companyId: i.companyId, description: i.description, materialIssued: i.materialIssued, productId: i.productId, godownId: i.godownId, sentKg, expectedReturnDate: i.expectedReturnDate, rate: num(i.rate), receipts, remarks: i.remarks } as Omit<JobWorkGiven, 'id' | 'createdAt' | 'updatedAt'> & { id?: string });
    syncJWGivenMovements(rec); assertNotOverpaid('jobGiven', rec.id);
    return rec;
  });
}
export function saveJWGivenReceipt(jobId: string, r: Omit<JWReceipt, 'id' | 'qtyKg' | 'rejectedKg'> & { id?: string; qty: number; rejected: number; unitId: string }) {
  transaction(() => {
    const j = get('jobWorkGiven', jobId); if (!j) return;
    mustBeTxt(r.productId, 'Please select the received product.'); mustBeTxt(r.godownId, 'Please select the receiving godown.');
    const f = unitFactor(r.unitId);
    const rec: JWReceipt = { id: r.id || uid(), date: r.date, productId: r.productId, godownId: r.godownId, qtyKg: toKg(r.qty, f), rejectedKg: toKg(r.rejected, f), remarks: r.remarks };
    if (rec.qtyKg <= 0 && rec.rejectedKg <= 0) fail('Enter the quantity received or rejected.');
    const receipts = j.receipts.some((x) => x.id === rec.id) ? j.receipts.map((x) => (x.id === rec.id ? rec : x)) : [...j.receipts, rec];
    const done = receipts.reduce((s, x) => s + x.qtyKg + x.rejectedKg, 0);
    if (done > j.sentKg + 0.001) fail(`Received + rejected (${round3(done)} KG) cannot be more than quantity sent (${j.sentKg} KG).`);
    const nj = save('jobWorkGiven', { ...j, receipts });
    syncJWGivenMovements(nj); assertNotOverpaid('jobGiven', nj.id);
  });
}
export function deleteJWGivenReceipt(jobId: string, receiptId: string) {
  transaction(() => { const j = get('jobWorkGiven', jobId); if (!j) return; const nj = save('jobWorkGiven', { ...j, receipts: j.receipts.filter((x) => x.id !== receiptId) }); syncJWGivenMovements(nj); assertNotOverpaid('jobGiven', nj.id); });
}
export function deleteJWGiven(id: string) {
  transaction(() => {
    if (manualPayments('jobGiven', id).length) fail('Payments are recorded for this job work. Delete the payments first.');
    clearMovements('jobGiven', id); remove('jobWorkGiven', id);
  });
}

function syncJWReceivedMovements(j: JobWorkReceived) {
  setMovements('jobReceived', j.id, j.no, j.date, [
    { productId: j.productId, godownId: j.godownId, direction: 'IN', qtyKg: j.receivedKg, reason: 'jobwork-material-in', external: true },
    ...j.deliveries.map((d) => ({ productId: j.productId, godownId: j.godownId, direction: 'OUT' as const, qtyKg: d.qtyKg, reason: 'jobwork-delivery' as MovementReason, date: d.date, external: true, remarks: d.remarks })),
  ]);
}
export interface JWReceivedInput { id?: string; date: string; clientId: string; productId: string; godownId: string; receivedQty: number; unitId: string; requirements?: string; rawMaterial?: string; rate: number; expectedDate?: string; completedQty: number; remarks?: string }
export function saveJWReceived(i: JWReceivedInput) {
  return transaction(() => {
    mustBeTxt(i.clientId, 'Please select the client company.'); mustBeTxt(i.productId, 'Please select the product.'); mustBeTxt(i.godownId, 'Please select the godown where material is kept.');
    const f = unitFactor(i.unitId);
    const receivedKg = toKg(i.receivedQty, f); if (receivedKg <= 0) fail('Quantity received must be more than zero.');
    const completedKg = toKg(i.completedQty, f);
    const ex = isNew('jobWorkReceived', i.id) ? undefined : get('jobWorkReceived', i.id)!;
    const deliveries = ex?.deliveries || [];
    const delivered = deliveries.reduce((s, d) => s + d.qtyKg, 0);
    if (completedKg > receivedKg + 0.001) fail('Quantity completed cannot be more than quantity received.');
    if (completedKg < delivered - 0.001) fail(`Quantity completed cannot be less than quantity already delivered (${round3(delivered)} KG).`);
    const rec = save('jobWorkReceived', { id: i.id, no: ex?.no || nextNumber('jobReceived'), date: i.date, clientId: i.clientId, productId: i.productId, godownId: i.godownId, receivedKg, requirements: i.requirements, rawMaterial: i.rawMaterial, rate: num(i.rate), expectedDate: i.expectedDate, completedKg, deliveries, remarks: i.remarks } as Omit<JobWorkReceived, 'id' | 'createdAt' | 'updatedAt'> & { id?: string });
    syncJWReceivedMovements(rec); assertNotOverpaid('jobReceived', rec.id);
    return rec;
  });
}
export function addJWCompleted(jobId: string, addKg: number) {
  transaction(() => {
    const j = get('jobWorkReceived', jobId); if (!j) return;
    if (num(addKg) <= 0) fail('Enter a quantity above zero.');
    const c = round3(j.completedKg + num(addKg));
    if (c > j.receivedKg + 0.001) fail(`Completed quantity cannot be more than received (${j.receivedKg} KG).`);
    save('jobWorkReceived', { ...j, completedKg: c });
  });
}
export function addJWDelivery(jobId: string, d: { date: string; qtyKg: number; remarks?: string }) {
  transaction(() => {
    const j = get('jobWorkReceived', jobId); if (!j) return;
    const t = jwReceivedTotals(j);
    if (num(d.qtyKg) <= 0) fail('Enter a delivery quantity above zero.');
    if (num(d.qtyKg) > t.toDeliver + 0.001) fail(`Only ${t.toDeliver} KG of completed work is ready to deliver.`);
    const del: JWDelivery = { id: uid(), date: d.date, qtyKg: round3(num(d.qtyKg)), remarks: d.remarks };
    syncJWReceivedMovements(save('jobWorkReceived', { ...j, deliveries: [...j.deliveries, del] }));
  });
}
export function deleteJWDelivery(jobId: string, id: string) {
  transaction(() => { const j = get('jobWorkReceived', jobId); if (!j) return; syncJWReceivedMovements(save('jobWorkReceived', { ...j, deliveries: j.deliveries.filter((d) => d.id !== id) })); });
}
export function deleteJWReceived(id: string) {
  transaction(() => {
    if (manualPayments('jobReceived', id).length) fail('Payments are recorded for this job work. Delete the payments first.');
    clearMovements('jobReceived', id); remove('jobWorkReceived', id);
  });
}

// ---------------- payments & expenses ----------------
export interface PaymentInput { id?: string; date: string; refType: PayRefType; refId: string; amount: number; modeId?: string; reference?: string; remarks?: string }
export function savePayment(i: PaymentInput) {
  return transaction(() => {
    const ex = isNew('payments', i.id) ? undefined : get('payments', i.id)!;
    if (ex?.autoRef) fail('This payment was created automatically from another entry. Change it from the original entry.');
    const doc = buildLedger(getDB()).find((d) => d.refType === i.refType && d.refId === i.refId);
    if (!doc) return fail('Please select the bill or invoice this payment is for.');
    if (num(i.amount) <= 0) fail('Amount must be more than zero.');
    mustBeTxt(i.date, 'Please select the payment date.'); mustBeTxt(i.modeId, 'Please select the payment mode.');
    const direction = doc.direction === 'receivable' ? 'receipt' : 'payment';
    const rec = save('payments', { id: i.id, no: ex?.no || nextNumber(direction), date: i.date, direction, refType: i.refType, refId: i.refId, partyId: doc.partyId, amount: round2(num(i.amount)), modeId: i.modeId, reference: i.reference, remarks: i.remarks } as Omit<Payment, 'id' | 'createdAt' | 'updatedAt'> & { id?: string });
    assertNotOverpaid(i.refType, i.refId);
    return rec;
  });
}
export function deletePayment(id: string) {
  transaction(() => {
    const p = get('payments', id); if (!p) return;
    if (p.autoRef) fail('This payment was created automatically from another entry. Change it from the original entry.');
    remove('payments', id);
  });
}
export function saveExpense(i: Omit<Expense, 'no' | 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) {
  return transaction(() => {
    if (num(i.amount) <= 0) fail('Amount must be more than zero.');
    mustBeTxt(i.categoryId, 'Please select the expense type.'); mustBeTxt(i.modeId, 'Please select the payment mode.');
    const ex = isNew('expenses', i.id) ? undefined : get('expenses', i.id)!;
    return save('expenses', { ...i, amount: round2(num(i.amount)), no: ex?.no || nextNumber('expense') });
  });
}
export const deleteExpense = (id: string) => transaction(() => remove('expenses', id));

// ---------------- masters ----------------
export function deleteMaster(name: CollectionName, id: string) {
  transaction(() => {
    if (isReferenced(id, name)) fail('This record is already used in transactions, so it cannot be deleted. You can edit it instead.');
    remove(name, id);
  });
}
export const isAppError = (e: unknown): e is AppError => e instanceof AppError;
export const errMsg = (e: unknown) => (e instanceof AppError ? e.message : 'Something went wrong. Please try again.');

// ---------------- cost helpers ----------------
/** Average purchase cost per KG for a raw product (or of one purchase). */
export function rawRate(productId: string, purchaseId?: string): number {
  const ps = list('purchases');
  const p = purchaseId ? ps.find((x) => x.id === purchaseId) : undefined;
  if (p && p.qtyKg > 0) return round2(p.finalCost / p.qtyKg);
  const same = ps.filter((x) => x.productId === productId);
  const q = same.reduce((s, x) => s + x.qtyKg, 0);
  return q > 0 ? round2(same.reduce((s, x) => s + x.finalCost, 0) / q) : 0;
}
export { jwGivenTotals };
