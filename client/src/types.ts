export type UserRole = 'ADMIN' | 'CASHIER';

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: UserRole;
  is_active?: number;
  created_at?: string;
}

export interface Settings {
  shopName: string;
  shopTagline: string;
  shopAddress: string;
  shopPhone: string;
  shopEmail: string;
  taxId: string;
  currencySymbol: string;
  currencyCode: string;
  taxMode: 'GST' | 'SINGLE';
  taxInclusive: string;
  autoRoundOff: string;
  invoicePrefix: string;
  nextInvoiceSeq: string;
  nextCreditNoteSeq: string;
  receiptWidth: '80mm' | '58mm';
  receiptFooter: string;
  allowNegativeStock: string;
}

export interface Product {
  id: number;
  sku: string;
  barcode: string | null;
  name: string;
  category: string;
  hsn_code: string;
  unit: string;
  cost_cents: number;
  price_cents: number;
  tax_rate_bps: number;
  stock_qty: number;
  low_stock_threshold: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: number;
  name: string;
  phone: string | null;
  email: string;
  address: string;
  tax_id: string;
  credit_balance_cents: number;
  created_at: string;
}

export interface CartItem {
  productId: number;
  name: string;
  sku: string;
  barcode: string;
  unit: string;
  qty: number;
  unitPriceCents: number;
  taxRateBps: number;
  discountCents: number;
  stockQty: number;
}

export interface HeldBill {
  id: number;
  label: string;
  customer_id: number | null;
  customer_name?: string | null;
  items: CartItem[];
  discount_type: 'NONE' | 'PERCENT' | 'FLAT';
  discount_value: number;
  notes: string;
  created_at: string;
}

export interface InvoiceItem {
  id: number;
  invoice_id: number;
  product_id: number | null;
  product_name: string;
  sku: string;
  barcode: string;
  hsn_code: string;
  qty: number;
  unit: string;
  unit_price_cents: number;
  cost_cents: number;
  tax_rate_bps: number;
  discount_cents: number;
  line_subtotal_cents: number;
  line_tax_cents: number;
  line_total_cents: number;
}

export interface PaymentRecord {
  id: number;
  invoice_id: number;
  customer_id: number | null;
  amount_cents: number;
  method: 'CASH' | 'UPI' | 'CARD' | 'BANK';
  reference: string;
  screenshot_data?: string;
  created_at: string;
}

export interface PaymentLedgerRow extends PaymentRecord {
  invoice_number: string;
  customer_name: string;
  customer_phone: string;
}

export interface Expense {
  id: number;
  title: string;
  category: string;
  amount_cents: number;
  payment_method: 'CASH' | 'UPI' | 'CARD' | 'BANK';
  expense_date: string;
  notes: string;
  recorded_by: string;
  created_at: string;
}

export interface CreditNote {
  id: number;
  credit_note_number: string;
  invoice_id: number;
  reason: string;
  refund_cents: number;
  restock_items: number;
  items: Array<{
    invoiceItemId: number;
    productId: number | null;
    productName: string;
    qty: number;
    refundCents: number;
  }>;
  created_at: string;
}

export interface Invoice {
  id: number;
  invoice_number: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  customer_address?: string;
  customer_tax_id: string;
  status: 'PAID' | 'PARTIAL' | 'UNPAID' | 'VOID';
  tax_mode: 'GST' | 'SINGLE';
  tax_inclusive: number;
  subtotal_cents: number;
  discount_cents: number;
  tax_cents: number;
  cgst_cents: number;
  sgst_cents: number;
  round_off_cents: number;
  total_cents: number;
  paid_cents: number;
  payment_method: string;
  notes: string;
  billed_by?: string;
  created_at: string;
}

export interface InvoiceDetail extends Invoice {
  items: InvoiceItem[];
  payments: PaymentRecord[];
  creditNotes: CreditNote[];
  tenderedCents?: number;
  changeCents?: number;
  pendingAmountCents?: number;
  customerTotalPendingCents?: number;
}

export interface ReportSummary {
  from: string;
  to: string;
  today: {
    invoice_count: number;
    sales_cents: number;
    tax_cents: number;
    collected_cents: number;
    expenses_cents: number;
  };
  range: {
    invoice_count: number;
    subtotal_cents: number;
    discount_cents: number;
    tax_cents: number;
    cgst_cents: number;
    sgst_cents: number;
    sales_cents: number;
    collected_cents: number;
    estimated_profit_cents: number;
    expenses_cents: number;
    net_profit_cents: number;
  };
  paymentBreakdown: Array<{ method: string; amount_cents: number; tx_count: number }>;
  topProducts: Array<{ product_name: string; sku: string; qty_sold: number; revenue_cents: number }>;
  dailyTrend: Array<{ day: string; invoice_count: number; sales_cents: number }>;
  lowStockProducts: Product[];
  dueCustomers: Customer[];
}
