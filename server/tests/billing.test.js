import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateInvoiceTotals, calculateLineItem } from '../billingMath.js';
import { initDb } from '../db.js';
import { createSqliteStore } from '../sqliteStore.js';
import { createApp } from '../app.js';

function startTestServer() {
  const db = initDb(':memory:');
  const store = createSqliteStore(db, ':memory:');
  const app = createApp(store);
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ db, server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function loginAs(baseUrl, username, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(res.status, 200);
  return res.json();
}

test('calculateLineItem handles tax-inclusive and tax-exclusive accurately in minor units', () => {
  const inclusive = calculateLineItem({
    qty: 1,
    unitPriceCents: 11800,
    taxRateBps: 1800,
    taxInclusive: true,
  });
  assert.equal(inclusive.taxableCents, 10000);
  assert.equal(inclusive.taxCents, 1800);
  assert.equal(inclusive.totalCents, 11800);

  const exclusive = calculateLineItem({
    qty: 1,
    unitPriceCents: 10000,
    taxRateBps: 1800,
    taxInclusive: false,
  });
  assert.equal(exclusive.taxableCents, 10000);
  assert.equal(exclusive.taxCents, 1800);
  assert.equal(exclusive.totalCents, 11800);
});

test('calculateInvoiceTotals splits GST into CGST+SGST and distributes invoice discount', () => {
  const result = calculateInvoiceTotals({
    items: [
      { productName: 'Item A', qty: 2, unitPriceCents: 10000, taxRateBps: 1800 },
      { productName: 'Item B', qty: 1, unitPriceCents: 5000, taxRateBps: 500 },
    ],
    invoiceDiscountType: 'PERCENT',
    invoiceDiscountValue: 10,
    taxInclusive: true,
    taxMode: 'GST',
    autoRoundOff: false,
  });

  assert.equal(result.discountCents, 2500);
  assert.equal(result.totalCents, 22500);
  assert.equal(result.cgstCents + result.sgstCents, result.taxCents);
  assert.equal(result.subtotalCents + result.taxCents, result.totalCents);
});

test('POS end-to-end: open access, barcode lookup, inclusive/exclusive GST, payments, expenses, and returns', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const headers = {
      'Content-Type': 'application/json',
    };

    // Can update settings directly without login token
    const settingsRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ shopTagline: 'Verified Retail Counter' }),
    });
    assert.equal(settingsRes.status, 200);

    // 1. Barcode lookup (includes 40% GST item)
    const prodRes = await fetch(`${baseUrl}/api/products/barcode/8901001`, { headers });
    assert.equal(prodRes.status, 200);
    const atta = await prodRes.json();
    const initialStock = atta.stock_qty;

    const luxuryRes = await fetch(`${baseUrl}/api/products/barcode/8901013`, { headers });
    assert.equal(luxuryRes.status, 200);
    const energyDrink = await luxuryRes.json();
    assert.equal(energyDrink.tax_rate_bps, 4000); // 40% GST

    // 2. Reject overselling atomically
    const failRes = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        items: [{ productId: atta.id, qty: initialStock + 10 }],
        payments: [{ method: 'CASH', amountCents: 100000 }],
      }),
    });
    assert.equal(failRes.status, 400);

    // 3. Create partial credit invoice (Inclusive GST)
    const custRes = await fetch(`${baseUrl}/api/customers`, { headers });
    const customers = await custRes.json();
    const customer = customers[0];

    const invRes = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customerId: customer.id,
        taxInclusive: true,
        items: [{ productId: atta.id, qty: 2 }],
        payments: [
          {
            method: 'UPI',
            amountCents: 20000,
            reference: 'UTR123456',
            screenshotData: 'data:image/png;base64,iVBORw0KGgo=',
          },
        ],
      }),
    });
    assert.equal(invRes.status, 201);
    const invoice = await invRes.json();
    assert.equal(invoice.payments[0].screenshot_data, 'data:image/png;base64,iVBORw0KGgo=');
    assert.equal(invoice.invoice_number, 'INV-1001');
    assert.equal(invoice.tax_inclusive, 1);
    assert.equal(invoice.status, 'PARTIAL');
    assert.equal(invoice.paid_cents, 20000);
    assert.equal(invoice.total_cents, 55000);

    // 3b. Create Exclusive GST invoice with 40% GST item
    const exclRes = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        taxInclusive: false,
        items: [{ productId: energyDrink.id, qty: 1 }],
        payments: [{ method: 'BANK', amountCents: 17500 }],
      }),
    });
    assert.equal(exclRes.status, 201);
    const exclInv = await exclRes.json();
    assert.equal(exclInv.tax_inclusive, 0);
    assert.equal(exclInv.subtotal_cents, 12500);
    assert.equal(exclInv.tax_cents, 5000); // 40% of 12500
    assert.equal(exclInv.total_cents, 17500);

    // 3c. Walk-in Customer Pay Later requires full details and adds pending amount
    const walkInMissingRes = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        items: [{ productId: energyDrink.id, qty: 1 }],
        payments: [],
      }),
    });
    assert.equal(walkInMissingRes.status, 400);

    const walkInPayLaterRes = await fetch(`${baseUrl}/api/invoices`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customerName: 'Suresh Kumar',
        customerPhone: '9988776655',
        customerAddress: '45 Main Street, Indiranagar',
        customerEmail: 'suresh@example.com',
        taxInclusive: true,
        items: [{ productId: energyDrink.id, qty: 2 }],
        payments: [{ method: 'CASH', amountCents: 10000 }], // 25000 total - 10000 paid = 15000 pending
      }),
    });
    assert.equal(walkInPayLaterRes.status, 201);
    const walkInInv = await walkInPayLaterRes.json();
    assert.equal(walkInInv.customer_name, 'Suresh Kumar');
    assert.equal(walkInInv.customer_phone, '9988776655');
    assert.equal(walkInInv.customer_address, '45 Main Street, Indiranagar');
    assert.equal(walkInInv.pendingAmountCents, 15000);
    assert.equal(walkInInv.customerTotalPendingCents, 15000);
    assert.ok(walkInInv.customer_id);

    // Verify stock deducted
    const afterProdRes = await fetch(`${baseUrl}/api/products/barcode/8901001`, { headers });
    const afterAtta = await afterProdRes.json();
    assert.equal(afterAtta.stock_qty, initialStock - 2);

    // 4. Settle customer due & check /api/payments
    const dueRes = await fetch(`${baseUrl}/api/customers/${customer.id}/pay-due`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ amount_cents: 35000, method: 'CASH' }),
    });
    assert.equal(dueRes.status, 200);
    const dueData = await dueRes.json();
    assert.equal(dueData.customer.credit_balance_cents, 0);
    assert.equal(dueData.settled[0].status, 'PAID');

    const payListRes = await fetch(`${baseUrl}/api/payments`, { headers });
    assert.equal(payListRes.status, 200);
    const payList = await payListRes.json();
    assert.ok(payList.length >= 3);

    // 5. Record expense & verify report net profit
    const expRes = await fetch(`${baseUrl}/api/expenses`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: 'Electricity Bill',
        category: 'Utilities',
        amount_cents: 10000,
        payment_method: 'BANK',
      }),
    });
    assert.equal(expRes.status, 201);

    const repRes = await fetch(`${baseUrl}/api/reports/summary`, { headers });
    const repData = await repRes.json();
    assert.equal(repData.range.expenses_cents, 10000);
    assert.equal(
      repData.range.net_profit_cents,
      repData.range.estimated_profit_cents - 10000
    );

    // 6. Return 1 unit via credit note and verify restock
    const retRes = await fetch(`${baseUrl}/api/invoices/${invoice.id}/return`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        items: [{ invoiceItemId: invoice.items[0].id, qty: 1 }],
        reason: 'Damaged bag',
        restockItems: true,
      }),
    });
    assert.equal(retRes.status, 201);
    const cn = await retRes.json();
    assert.equal(cn.credit_note_number, 'CN-101');
    assert.equal(cn.refund_cents, 27500);

    const restockedRes = await fetch(`${baseUrl}/api/products/barcode/8901001`, { headers });
    const restocked = await restockedRes.json();
    assert.equal(restocked.stock_qty, initialStock - 1);
  } finally {
    server.close();
  }
});
