import type { Batch, CommissionType, SaleLine, TaxMode } from './types';
import { num, round2, round3 } from './format';

export const toKg = (qty: number, unitFactor: number) => round3(num(qty) * (unitFactor || 1));

export function brokerageAmount(type: CommissionType | undefined, rate: number, qtyKg: number, basic: number): number {
  const r = num(rate);
  if (!type || !r) return 0;
  if (type === 'percent') return round2((basic * r) / 100);
  if (type === 'perKg') return round2(qtyKg * r);
  return round2(r);
}

export const commissionOf = (basic: number, pct: number) => round2((num(basic) * num(pct)) / 100);

export function purchaseTotals(p: { qtyKg: number; rate: number; transport: number; otherExpenses: number; labour?: number; commissionPct?: number; brokerageAmount?: number }) {
  const basic = round2(num(p.qtyKg) * num(p.rate));
  const commission = commissionOf(basic, num(p.commissionPct));
  const total = round2(basic + num(p.transport) + num(p.otherExpenses) + num(p.labour) + commission);
  const finalCost = round2(total + num(p.brokerageAmount));
  return { basic, commission, total, finalCost };
}

export const yieldPct = (out: number, input: number) => (input > 0 ? round2((out / input) * 100) : 0);

export function batchSummary(b: Pick<Batch, 'inputKg' | 'outputs' | 'labour' | 'processingExpenses' | 'otherExpenses'> & Partial<Pick<Batch, 'fuelCost' | 'electricityCost' | 'maintenanceCost'>>, wasteIds: Set<string>, rawRate = 0) {
  const totalOutput = round3(b.outputs.reduce((s, o) => s + num(o.qtyKg), 0));
  const waste = round3(b.outputs.filter((o) => wasteIds.has(o.productId)).reduce((s, o) => s + num(o.qtyKg), 0));
  const good = round3(totalOutput - waste);
  const expenses = round2(num(b.labour) + num(b.processingExpenses) + num(b.otherExpenses) + num(b.fuelCost) + num(b.electricityCost) + num(b.maintenanceCost));
  const rawCost = round2(num(b.inputKg) * rawRate);
  const totalCost = round2(rawCost + expenses);
  return {
    totalOutput, waste, good, expenses, rawCost, totalCost,
    difference: round3(num(b.inputKg) - totalOutput), // moisture / process loss
    recovery: yieldPct(totalOutput, b.inputKg),
    costPerKg: good > 0 ? round2(totalCost / good) : 0,
    expensePerKg: b.inputKg > 0 ? round2(expenses / b.inputKg) : 0,
    goodYield: yieldPct(good, b.inputKg),
  };
}

export function invoiceTotals(lines: Pick<SaleLine, 'qtyKg' | 'rate'>[], discount: number, taxMode: TaxMode, taxRate: number, transport: number) {
  const subtotal = round2(lines.reduce((s, l) => s + num(l.qtyKg) * num(l.rate), 0));
  const taxable = Math.max(0, round2(subtotal - num(discount)));
  const taxAmount = taxMode === 'none' ? 0 : round2((taxable * num(taxRate)) / 100);
  const total = round2(taxable + taxAmount + num(transport));
  return { subtotal, taxable, taxAmount, total };
}

export function statusOf(total: number, paid: number): 'Unpaid' | 'Partial' | 'Paid' {
  if (paid <= 0.005) return 'Unpaid';
  if (paid + 0.005 >= total) return 'Paid';
  return 'Partial';
}

const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (n: number) => (n < 20 ? ones[n] : tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : ''));
const three = (n: number) => (n >= 100 ? ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + two(n % 100) : '') : two(n));
export function amountInWords(amount: number): string {
  const n = Math.floor(Math.abs(amount));
  const paise = Math.round((Math.abs(amount) - n) * 100);
  if (n === 0 && paise === 0) return 'Zero Rupees Only';
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000), lakh = Math.floor((n % 10000000) / 100000), thou = Math.floor((n % 100000) / 1000), rest = n % 1000;
  if (crore) parts.push(three(crore) + ' Crore');
  if (lakh) parts.push(two(lakh) + ' Lakh');
  if (thou) parts.push(two(thou) + ' Thousand');
  if (rest) parts.push(three(rest));
  let s = parts.join(' ') + (n ? ' Rupees' : '');
  if (paise) s += (n ? ' and ' : '') + two(paise) + ' Paise';
  return s + ' Only';
}
