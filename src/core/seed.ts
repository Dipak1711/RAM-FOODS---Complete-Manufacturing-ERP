import type { Category, Godown, Named, PaymentMode, Product, Settings, Unit, DB } from './types';
import { nowIso, uid } from './format';

const base = () => ({ id: uid(), createdAt: nowIso(), updatedAt: nowIso() });

export const defaultSettings = (): Settings => ({
  company: {
    name: 'RAM FOODS', tagline: 'Onion Processing & Manufacturing', address: '', city: '', state: '',
    mobile: '', email: '', gstin: '', pan: '', bankDetails: '',
  },
  gst: { enabled: true, defaultMode: 'none', defaultRate: 0 },
  bag: { defaultWeightKg: 50 },
  invoice: {
    prefixes: {
      purchase: 'PUR', onionPurchase: 'ONP', fgPurchase: 'FGP', batch: 'BAT', transfer: 'TRF', brokerage: 'BRK',
      salesOrder: 'SO', invoice: 'INV', salesReturn: 'SR', jobGiven: 'JWG', jobReceived: 'JWR',
      payment: 'PAY', receipt: 'RCT', expense: 'EXP', cheque: 'CHQ',
      bankReceipt: 'BR', bankPayment: 'BP', cashReceipt: 'CR', cashPayment: 'CP', contra: 'CT', journal: 'JV',
    },
    terms: 'Goods once sold will not be taken back. Subject to local jurisdiction.',
    footer: 'Thank you for doing business with RAM FOODS.',
  },
  counters: {},
});

/** Starting master data every new installation needs (no business transactions). */
export function seedMasters(): Partial<DB> {
  const cats: Category[] = [
    { ...base(), name: 'Raw Onion', kind: 'raw' },
    { ...base(), name: 'Main Product', kind: 'main' },
    { ...base(), name: 'Flex', kind: 'flex' },
    { ...base(), name: 'Other Finished Products', kind: 'other' },
    { ...base(), name: 'Waste / Rejected Material', kind: 'waste' },
  ];
  const c = (k: string) => cats.find((x) => x.kind === k)!.id;
  const products: Product[] = [
    { ...base(), name: 'Red Onion', categoryId: c('raw') },
    { ...base(), name: 'White Onion', categoryId: c('raw') },
    { ...base(), name: 'Pink Onion', categoryId: c('raw') },
    { ...base(), name: 'Garlic', categoryId: c('raw') },
    { ...base(), name: 'Main Product', categoryId: c('main') },
    { ...base(), name: 'Flex', categoryId: c('flex') },
    { ...base(), name: 'Other Product', categoryId: c('other') },
    { ...base(), name: 'Waste', categoryId: c('waste') },
  ];
  const godowns: Godown[] = [
    { ...base(), name: 'Main Godown', location: '' },
    { ...base(), name: 'Marketing Yard', location: '' },
    { ...base(), name: 'Finished Goods Godown', location: '' },
  ];
  const named = (n: string): Named => ({ ...base(), name: n });
  const units: Unit[] = [
    { ...base(), name: 'KG', toKg: 1 },
    { ...base(), name: 'Ton', toKg: 1000 },
    { ...base(), name: 'Quintal', toKg: 100 },
    { ...base(), name: 'Maan', toKg: 20 },
    { ...base(), name: 'Number', toKg: 1 },
  ];
  const modes: PaymentMode[] = [
    { ...base(), name: 'Cash', kind: 'Cash' },
    { ...base(), name: 'Bank Transfer', kind: 'Bank' },
    { ...base(), name: 'Cheque', kind: 'Bank' },
    { ...base(), name: 'UPI', kind: 'Bank' },
  ];
  return {
    categories: cats, products, godowns, units, paymentModes: modes,
    departments: ['Sorting', 'Peeling', 'Cutting', 'Drying', 'Packing'].map(named),
    divisions: ['Division A', 'Division B'].map(named),
    jobWorkTypes: ['Dehydration', 'Packing', 'Grinding / Powder Making', 'Sorting & Grading', 'Peeling & Cutting', 'Other'].map(named),
    expenseCategories: ['Salary & Wages', 'Electricity', 'Rent', 'Fuel', 'Maintenance', 'Transport', 'Office', 'Other'].map(named),
  };
}
