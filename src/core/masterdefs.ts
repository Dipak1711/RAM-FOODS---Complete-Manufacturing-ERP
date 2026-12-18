import type { CollectionName, DB } from './types';
import type { Opt } from '../components/ui';

export interface FieldDef { key: string; label: string; type?: 'text' | 'number' | 'select' | 'textarea' | 'tel'; options?: (db: DB) => Opt[]; required?: boolean; span?: 1 | 2 | 3; placeholder?: string; hint?: string }
export interface MasterDef { coll: CollectionName; title: string; singular: string; fields: FieldDef[]; defaults?: Record<string, unknown>; filter?: (r: any, db: DB) => boolean; help?: string }

const partyFields = (): FieldDef[] => [
  { key: 'name', label: 'Name', required: true, placeholder: 'Full name or company name' },
  { key: 'mobile', label: 'Mobile Number', type: 'tel', placeholder: '10-digit mobile' },
  { key: 'city', label: 'City / Village' },
  { key: 'state', label: 'State', placeholder: 'e.g. Gujarat (used for GST)' },
  { key: 'address', label: 'Address', type: 'textarea', span: 3 },
  { key: 'gstin', label: 'GST Number (optional)' },
  { key: 'remarks', label: 'Remarks', span: 2 },
];
export const MASTERS: Record<string, MasterDef> = {
  suppliers: { coll: 'suppliers', title: 'Suppliers', singular: 'Supplier', fields: partyFields() },
  customers: { coll: 'customers', title: 'Customers', singular: 'Customer', fields: partyFields() },
  jobWorkCompanies: { coll: 'jobWorkCompanies', title: 'Job Work Companies', singular: 'Company', fields: partyFields() },
  brokers: {
    coll: 'brokers', title: 'Brokers', singular: 'Broker',
    fields: [
      { key: 'name', label: 'Broker Name', required: true },
      { key: 'mobile', label: 'Mobile Number', type: 'tel' },
      { key: 'commissionType', label: 'Commission Type', type: 'select', required: true, options: () => [{ value: 'percent', label: 'Percentage (%)' }, { value: 'perKg', label: 'Per KG (₹)' }, { value: 'fixed', label: 'Fixed amount (₹)' }] },
      { key: 'commissionRate', label: 'Commission Rate', type: 'number', required: true, hint: 'Usual rate. You can change it for each purchase.' },
      { key: 'address', label: 'Address', type: 'textarea', span: 2 },
      { key: 'remarks', label: 'Remarks', span: 3 },
    ],
    defaults: { commissionType: 'percent', commissionRate: 0 },
  },
  products: {
    coll: 'products', title: 'Products', singular: 'Product',
    fields: [
      { key: 'name', label: 'Product Name', required: true },
      { key: 'categoryId', label: 'Category', type: 'select', required: true, options: (db) => db.categories.map((c) => ({ value: c.id, label: c.name })) },
      { key: 'code', label: 'Product Code (optional)' },
      { key: 'hsn', label: 'HSN Code (optional)' },
      { key: 'defaultBagWeightKg', label: 'Default Bag Weight (KG)', type: 'number', hint: 'Optional. Overrides the global default in purchase forms.' },
      { key: 'remarks', label: 'Remarks', span: 2 },
    ],
  },
  onionTypes: {
    coll: 'products', title: 'Onion Types', singular: 'Onion Type',
    help: 'Onion types are raw onion products (for example Red Onion, White Onion). They appear in purchases and processing.',
    fields: [{ key: 'name', label: 'Onion Type', required: true, placeholder: 'e.g. Red Onion' }, { key: 'defaultBagWeightKg', label: 'Default Bag Weight (KG)', type: 'number', hint: 'Optional. Overrides the global default.' }, { key: 'remarks', label: 'Remarks', span: 2 }],
    filter: (r, db) => db.categories.find((c) => c.id === r.categoryId)?.kind === 'raw',
  },
  categories: {
    coll: 'categories', title: 'Output Categories', singular: 'Category',
    help: 'Categories group your products. "Type" tells the system how to treat stock (raw material, finished product or waste).',
    fields: [
      { key: 'name', label: 'Category Name', required: true },
      { key: 'kind', label: 'Type', type: 'select', required: true, options: () => [{ value: 'raw', label: 'Raw material' }, { value: 'main', label: 'Main product' }, { value: 'flex', label: 'Flex' }, { value: 'other', label: 'Other finished product' }, { value: 'waste', label: 'Waste / rejected' }] },
    ],
  },
  departments: { coll: 'departments', title: 'Departments', singular: 'Department', fields: [{ key: 'name', label: 'Department Name', required: true }] },
  divisions: { coll: 'divisions', title: 'Divisions', singular: 'Division', fields: [{ key: 'name', label: 'Division Name', required: true }] },
  godowns: {
    coll: 'godowns', title: 'Godowns', singular: 'Godown',
    fields: [
      { key: 'name', label: 'Godown Name', required: true },
      { key: 'location', label: 'Location' },
      { key: 'manager', label: 'Godown Manager' },
      { key: 'capacityKg', label: 'Capacity in KG (optional)', type: 'number' },
      { key: 'remarks', label: 'Remarks', span: 2 },
    ],
  },
  units: {
    coll: 'units', title: 'Units', singular: 'Unit',
    fields: [{ key: 'name', label: 'Unit Name', required: true, placeholder: 'e.g. Ton' }, { key: 'toKg', label: 'How many KG in 1 unit?', type: 'number', required: true, hint: 'KG = 1, Ton = 1000' }],
  },
  paymentModes: {
    coll: 'paymentModes', title: 'Payment Modes', singular: 'Payment Mode',
    fields: [{ key: 'name', label: 'Mode Name', required: true }, { key: 'kind', label: 'Goes through', type: 'select', required: true, options: () => [{ value: 'Cash', label: 'Cash' }, { value: 'Bank', label: 'Bank' }] }],
  },
  jobWorkTypes: { coll: 'jobWorkTypes', title: 'Job Work Types', singular: 'Job Work Type', help: 'The kinds of work you give to other companies. They appear in the Work Description dropdown on Job Work Given.', fields: [{ key: 'name', label: 'Work Type', required: true, placeholder: 'e.g. Dehydration' }] },
  expenseCategories: { coll: 'expenseCategories', title: 'Expense Types', singular: 'Expense Type', fields: [{ key: 'name', label: 'Expense Type', required: true }] },
};
