import crypto from 'node:crypto';

export const DEFAULT_SETTINGS = {
  shopName: 'Sunrise SuperMart',
  shopTagline: 'Fresh Groceries & Daily Essentials',
  shopAddress: '42 Market Road, Sector 4, Bengaluru - 560001',
  shopPhone: '+91 98765 43210',
  shopEmail: 'billing@sunrisesupermart.local',
  taxId: '29ABCDE1234F1Z5',
  currencySymbol: '₹',
  currencyCode: 'INR',
  taxMode: 'GST', // 'GST' | 'SINGLE'
  taxInclusive: 'true',
  autoRoundOff: 'true',
  invoicePrefix: 'INV-',
  nextInvoiceSeq: '1001',
  nextCreditNoteSeq: '101',
  receiptWidth: '80mm', // '80mm' | '58mm'
  receiptFooter: 'Thank you for shopping with us! Goods once sold will be exchanged within 7 days with original bill.',
  allowNegativeStock: 'false',
};

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}
