export interface Base { id: string; createdAt: string; updatedAt: string }

export interface Party extends Base { name: string; mobile?: string; address?: string; city?: string; gstin?: string; remarks?: string }
export type Supplier = Party;
export type Customer = Party;
export type JobWorkCompany = Party;

export type CommissionType = 'percent' | 'perKg' | 'fixed';
export interface Broker extends Base { name: string; mobile?: string; address?: string; commissionType: CommissionType; commissionRate: number; remarks?: string }

export type CategoryKind = 'raw' | 'main' | 'flex' | 'other' | 'waste';
export interface Category extends Base { name: string; kind: CategoryKind }
export interface Product extends Base { name: string; categoryId: string; code?: string; hsn?: string; remarks?: string }
export interface Godown extends Base { name: string; location?: string; manager?: string; capacityKg?: number; remarks?: string }
export interface Named extends Base { name: string }
export type Department = Named;
export type Division = Named;
export type ExpenseCategory = Named;
export interface Unit extends Base { name: string; toKg: number }
export interface PaymentMode extends Base { name: string; kind: 'Cash' | 'Bank' }

export interface Attachment { name: string; dataUrl: string }

export interface Purchase extends Base {
  no: string; date: string; kind: 'own' | 'outside';
  supplierId: string; productId: string;
  qty: number; unitId: string; qtyKg: number; rate: number;
  basicAmount: number; transport: number; otherExpenses: number;
  total: number;            // payable to supplier
  godownId: string;
  billNo?: string;
  brokerId?: string; brokerOrderId?: string;
  brokerageType?: CommissionType; brokerageRate?: number; brokerageAmount: number;
  finalCost: number;        // total + brokerage
  paidNow: number; paymentModeId?: string;
  remarks?: string; attachment?: Attachment;
}

export type ChequeStatus = 'Issued' | 'Pending' | 'Cleared' | 'Bounced';
export interface ChequeRecord extends Base {
  no: string; chequeNo: string; date: string; amount: number; issuedTo: string;
  status: ChequeStatus; purchaseId?: string; yardEntryId?: string; supplierId?: string;
}

export interface YardEntry extends Base {
  no: string; date: string; purchaseId: string; supplierId: string; productId: string;
  qtySentKg: number; sourceGodownId: string;
  vehicleNo?: string; driverName?: string; driverMobile?: string;
  yardName: string; receivingGodownId: string;
  chequeId?: string;
  qtyReceivedKg?: number; receivedDate?: string; remarks?: string;
}

export interface BatchOutput { id: string; productId: string; qtyKg: number }
export interface Batch extends Base {
  no: string; date: string; purchaseId?: string; rawProductId: string; inputKg: number;
  departmentId?: string; divisionId?: string; location?: string; responsible?: string;
  godownId: string; outputGodownId: string;
  labour: number; processingExpenses: number; otherExpenses: number;
  outputs: BatchOutput[]; status: 'In Process' | 'Completed'; remarks?: string;
}

export type MovementReason =
  | 'opening' | 'adjustment-in' | 'adjustment-out' | 'purchase' | 'yard-out' | 'yard-in'
  | 'production-in' | 'production-use' | 'sale' | 'sale-return' | 'jobwork-out' | 'jobwork-in'
  | 'jobwork-material-in' | 'jobwork-delivery' | 'transfer-out' | 'transfer-in';
export interface StockMovement extends Base {
  date: string; productId: string; godownId: string; direction: 'IN' | 'OUT'; qtyKg: number;
  reason: MovementReason; refType: string; refId: string; refNo: string; remarks?: string; external?: boolean;
}
export interface StockTransfer extends Base { no: string; date: string; productId: string; fromGodownId: string; toGodownId: string; qtyKg: number; remarks?: string }

export type BrokerOrderStatus = 'Open' | 'In Progress' | 'Fulfilled' | 'Cancelled';
export interface BrokerOrder extends Base { no: string; date: string; brokerId: string; productId: string; qtyKg: number; expectedRate: number; deliveryDate?: string; status: BrokerOrderStatus; remarks?: string }
export interface Brokerage extends Base { no: string; date: string; brokerId: string; purchaseId: string; qtyKg: number; basicAmount: number; type: CommissionType; rate: number; amount: number }

export interface SaleLine { id: string; productId: string; godownId: string; qtyKg: number; rate: number; amount: number }
export type TaxMode = 'none' | 'gst' | 'igst';
export interface SalesOrder extends Base { no: string; date: string; customerId: string; lines: SaleLine[]; expectedDate?: string; status: 'Open' | 'Invoiced' | 'Cancelled'; remarks?: string }
export interface SalesInvoice extends Base {
  no: string; date: string; customerId: string; orderId?: string; lines: SaleLine[];
  subtotal: number; discount: number; taxMode: TaxMode; taxRate: number; taxAmount: number; transport: number; total: number;
  paidNow: number; paymentModeId?: string; dueDate?: string; vehicleNo?: string; remarks?: string;
}
export interface SalesReturn extends Base { no: string; date: string; invoiceId: string; customerId: string; lines: SaleLine[]; amount: number; reason?: string; remarks?: string }

export interface JWReceipt { id: string; date: string; productId: string; godownId: string; qtyKg: number; rejectedKg: number; remarks?: string }
export interface JobWorkGiven extends Base {
  no: string; date: string; companyId: string; description: string; materialIssued?: string;
  productId: string; godownId: string; sentKg: number; expectedReturnDate?: string; rate: number;
  receipts: JWReceipt[]; remarks?: string;
}
export interface JWDelivery { id: string; date: string; qtyKg: number; remarks?: string }
export interface JobWorkReceived extends Base {
  no: string; date: string; clientId: string; productId: string; godownId: string; receivedKg: number;
  requirements?: string; rawMaterial?: string; rate: number; expectedDate?: string;
  completedKg: number; deliveries: JWDelivery[]; remarks?: string;
}

export type PayRefType = 'purchase' | 'brokerage' | 'jobGiven' | 'sale' | 'jobReceived';
export interface Payment extends Base {
  no: string; date: string; direction: 'receipt' | 'payment'; refType: PayRefType; refId: string; partyId: string;
  amount: number; modeId?: string; reference?: string; remarks?: string; autoRef?: string;
}
export interface Expense extends Base { no: string; date: string; categoryId?: string; amount: number; modeId?: string; paidTo?: string; remarks?: string }

export interface Settings {
  company: { name: string; tagline: string; address: string; city: string; state: string; mobile: string; email: string; gstin: string; pan: string; bankDetails: string };
  gst: { enabled: boolean; defaultMode: TaxMode; defaultRate: number };
  invoice: { prefixes: Record<string, string>; terms: string; footer: string };
  counters: Record<string, number>;
  lastExportAt?: string;
}

export interface Schema {
  suppliers: Supplier; customers: Customer; jobWorkCompanies: JobWorkCompany; brokers: Broker;
  categories: Category; products: Product; godowns: Godown; departments: Department; divisions: Division;
  units: Unit; paymentModes: PaymentMode; expenseCategories: ExpenseCategory;
  purchases: Purchase; yardEntries: YardEntry; cheques: ChequeRecord; batches: Batch;
  stockMovements: StockMovement; stockTransfers: StockTransfer;
  brokerOrders: BrokerOrder; brokerage: Brokerage;
  salesOrders: SalesOrder; salesInvoices: SalesInvoice; salesReturns: SalesReturn;
  jobWorkGiven: JobWorkGiven; jobWorkReceived: JobWorkReceived;
  payments: Payment; expenses: Expense;
}
export type CollectionName = keyof Schema;
export type DB = { [K in CollectionName]: Schema[K][] };
