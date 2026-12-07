import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword, verifyPassword } from './defaults.js';

const VALID_PAYMENT_METHODS = new Set(['CASH', 'UPI', 'CARD', 'BANK']);
const ALLOWED_GST_BPS = new Set([0, 500, 1800, 4000]);

const asyncRoute = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export function createApp(store, options = {}) {
  const { staticDir = null } = options;
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '6mb' }));

  const sanitizeScreenshot = (val) => {
    const str = String(val || '').trim();
    if (!str) return '';
    return str.startsWith('data:image/') ? str : '';
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      provider: store.provider,
      timestamp: new Date().toISOString(),
    });
  });

  // ---------------------------------------------------------------------------
  // Authentication (Single Cashier Login)
  // ---------------------------------------------------------------------------
  const getTokenFromReq = (req) => {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
    if (req.query.token) return String(req.query.token).trim();
    return '';
  };

  const requireAuth = asyncRoute(async (req, res, next) => {
    const token = getTokenFromReq(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }
    const user = await store.getSessionUser(token);
    if (!user) {
      return res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
    }
    req.user = user;
    req.authToken = token;
    next();
  });

  app.post(
    '/api/auth/login',
    asyncRoute(async (req, res) => {
      const { username = '', password = '' } = req.body || {};
      const user = await store.findActiveUserByUsername(String(username).trim());
      if (!user || !verifyPassword(String(password), user.password_hash)) {
        return res.status(401).json({ error: 'Invalid username or password' });
      }
      const token = crypto.randomBytes(32).toString('hex');
      await store.createSession(token, user.id);
      res.json({
        token,
        user: {
          id: user.id,
          username: user.username,
          full_name: user.full_name,
          role: user.role,
        },
      });
    })
  );

  app.post(
    '/api/auth/logout',
    requireAuth,
    asyncRoute(async (req, res) => {
      await store.deleteSession(req.authToken);
      res.json({ ok: true });
    })
  );

  app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  app.put(
    '/api/auth/password',
    requireAuth,
    asyncRoute(async (req, res) => {
      const { currentPassword = '', newPassword = '', full_name } = req.body || {};
      const user = await store.getUserById(req.user.id);
      if (!user) return res.status(404).json({ error: 'User not found' });

      if (newPassword) {
        if (!verifyPassword(String(currentPassword), user.password_hash)) {
          return res.status(400).json({ error: 'Current password is incorrect' });
        }
        if (String(newPassword).length < 4) {
          return res.status(400).json({ error: 'New password must be at least 4 characters' });
        }
      }

      const nextName =
        full_name && String(full_name).trim() ? String(full_name).trim() : user.full_name;
      const nextHash = newPassword ? hashPassword(newPassword) : user.password_hash;

      const updated = await store.updateUserAccount(user.id, {
        fullName: nextName,
        passwordHash: nextHash,
      });
      res.json({ user: updated });
    })
  );

  // Open counter mode: no login barrier on /api routes
  // (auth endpoints above remain intact for backward compatibility if needed)

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------
  app.get(
    '/api/settings',
    asyncRoute(async (_req, res) => {
      res.json(await store.getSettingsMap());
    })
  );

  app.put(
    '/api/settings',
    asyncRoute(async (req, res) => {
      res.json(await store.upsertSettings(req.body || {}));
    })
  );

  // ---------------------------------------------------------------------------
  // Products & Inventory
  // ---------------------------------------------------------------------------
  app.get(
    '/api/products',
    asyncRoute(async (req, res) => {
      const { q = '', category = '', lowStock = '', includeInactive = '' } = req.query;
      const products = await store.listProducts({
        q: String(q),
        category: String(category),
        lowStock: lowStock === 'true',
        includeInactive: includeInactive === 'true',
      });
      res.json(products);
    })
  );

  app.get(
    '/api/products/categories',
    asyncRoute(async (_req, res) => {
      res.json(await store.listCategories());
    })
  );

  app.get(
    '/api/products/barcode/:code',
    asyncRoute(async (req, res) => {
      const code = String(req.params.code || '').trim();
      if (!code) {
        return res.status(400).json({ error: 'Barcode is required' });
      }
      const product = await store.findProductByCode(code);
      if (!product) {
        return res.status(404).json({ error: `No active product found for code "${code}"` });
      }
      res.json(product);
    })
  );

  app.post(
    '/api/products',
    asyncRoute(async (req, res) => {
      const {
        sku,
        barcode,
        name,
        category = 'General',
        hsn_code = '',
        unit = 'pcs',
        cost_cents = 0,
        price_cents,
        tax_rate_bps = 0,
        stock_qty = 0,
        low_stock_threshold = 5,
      } = req.body || {};

      if (!name || !String(name).trim()) {
        return res.status(400).json({ error: 'Product name is required' });
      }
      if (!Number.isInteger(price_cents) || price_cents < 0) {
        return res.status(400).json({ error: 'Valid price_cents (non-negative integer) is required' });
      }
      const taxBps = Math.max(0, Math.round(Number(tax_rate_bps) || 0));
      const settings = await store.getSettingsMap();
      if (settings.taxMode !== 'SINGLE' && !ALLOWED_GST_BPS.has(taxBps)) {
        return res.status(400).json({ error: 'GST rate must be 0%, 5%, 18%, or 40%' });
      }

      const finalSku =
        sku && String(sku).trim()
          ? String(sku).trim()
          : `SKU-${Date.now().toString(36).toUpperCase()}`;
      const finalBarcode = barcode && String(barcode).trim() ? String(barcode).trim() : null;

      const created = await store.createProduct({
        sku: finalSku,
        barcode: finalBarcode,
        name: String(name).trim(),
        category: String(category || 'General').trim(),
        hsn_code: String(hsn_code || '').trim(),
        unit: String(unit || 'pcs').trim(),
        cost_cents: Math.max(0, Math.round(Number(cost_cents) || 0)),
        price_cents,
        tax_rate_bps: taxBps,
        stock_qty: Number(stock_qty) || 0,
        low_stock_threshold: Number(low_stock_threshold) || 5,
      });
      res.status(201).json(created);
    })
  );

  app.put(
    '/api/products/:id',
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await store.getProductById(id);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found' });
      }

      const {
        sku = existing.sku,
        barcode = existing.barcode,
        name = existing.name,
        category = existing.category,
        hsn_code = existing.hsn_code,
        unit = existing.unit,
        cost_cents = existing.cost_cents,
        price_cents = existing.price_cents,
        tax_rate_bps = existing.tax_rate_bps,
        stock_qty = existing.stock_qty,
        low_stock_threshold = existing.low_stock_threshold,
        is_active = existing.is_active,
      } = req.body || {};

      if (!String(name).trim()) {
        return res.status(400).json({ error: 'Product name cannot be empty' });
      }
      const taxBps = Math.max(0, Math.round(Number(tax_rate_bps) || 0));
      const settings = await store.getSettingsMap();
      if (settings.taxMode !== 'SINGLE' && !ALLOWED_GST_BPS.has(taxBps)) {
        return res.status(400).json({ error: 'GST rate must be 0%, 5%, 18%, or 40%' });
      }

      const finalBarcode = barcode && String(barcode).trim() ? String(barcode).trim() : null;
      const updated = await store.updateProduct(id, {
        sku: String(sku).trim(),
        barcode: finalBarcode,
        name: String(name).trim(),
        category: String(category).trim(),
        hsn_code: String(hsn_code || '').trim(),
        unit: String(unit || 'pcs').trim(),
        cost_cents: Math.max(0, Math.round(Number(cost_cents) || 0)),
        price_cents: Math.max(0, Math.round(Number(price_cents) || 0)),
        tax_rate_bps: taxBps,
        stock_qty: Number(stock_qty) || 0,
        low_stock_threshold: Number(low_stock_threshold) || 0,
        is_active: is_active ? 1 : 0,
      });
      res.json(updated);
    })
  );

  app.patch(
    '/api/products/:id/stock',
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await store.getProductById(id);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found' });
      }
      const { delta, stock_qty } = req.body || {};
      let nextQty = existing.stock_qty;
      if (delta !== undefined) {
        nextQty = existing.stock_qty + Number(delta);
      } else if (stock_qty !== undefined) {
        nextQty = Number(stock_qty);
      } else {
        return res.status(400).json({ error: 'Provide delta or stock_qty' });
      }
      if (!Number.isFinite(nextQty) || nextQty < 0) {
        return res.status(400).json({ error: 'Stock quantity cannot be negative' });
      }
      res.json(await store.setProductStock(id, nextQty));
    })
  );

  app.delete(
    '/api/products/:id',
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      const ok = await store.archiveProduct(id);
      if (!ok) {
        return res.status(404).json({ error: 'Product not found' });
      }
      res.json({ deleted: true, id });
    })
  );

  // ---------------------------------------------------------------------------
  // Customers & Due / Credit Settlement
  // ---------------------------------------------------------------------------
  app.get(
    '/api/customers',
    asyncRoute(async (req, res) => {
      res.json(await store.listCustomers(String(req.query.q || '')));
    })
  );

  app.post(
    '/api/customers',
    asyncRoute(async (req, res) => {
      const { name, phone, email = '', address = '', tax_id = '' } = req.body || {};
      if (!name || !String(name).trim()) {
        return res.status(400).json({ error: 'Customer name is required' });
      }
      const cleanPhone = phone && String(phone).trim() ? String(phone).trim() : null;
      const created = await store.createCustomer({
        name: String(name).trim(),
        phone: cleanPhone,
        email: String(email || '').trim(),
        address: String(address || '').trim(),
        tax_id: String(tax_id || '').trim(),
      });
      res.status(201).json(created);
    })
  );

  app.put(
    '/api/customers/:id',
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await store.getCustomerById(id);
      if (!existing) {
        return res.status(404).json({ error: 'Customer not found' });
      }
      const {
        name = existing.name,
        phone = existing.phone,
        email = existing.email,
        address = existing.address,
        tax_id = existing.tax_id,
      } = req.body || {};
      if (!String(name).trim()) {
        return res.status(400).json({ error: 'Customer name cannot be empty' });
      }
      const cleanPhone = phone && String(phone).trim() ? String(phone).trim() : null;
      res.json(
        await store.updateCustomer(id, {
          name: String(name).trim(),
          phone: cleanPhone,
          email: String(email || '').trim(),
          address: String(address || '').trim(),
          tax_id: String(tax_id || '').trim(),
        })
      );
    })
  );

  app.get(
    '/api/customers/:id/history',
    asyncRoute(async (req, res) => {
      const history = await store.getCustomerHistory(Number(req.params.id));
      if (!history) {
        return res.status(404).json({ error: 'Customer not found' });
      }
      res.json(history);
    })
  );

  app.post(
    '/api/customers/:id/pay-due',
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      const { amount_cents, method = 'CASH', reference = '', screenshotData = '' } = req.body || {};
      const payCents = Math.round(Number(amount_cents));
      if (!Number.isInteger(payCents) || payCents <= 0) {
        return res.status(400).json({ error: 'Payment amount must be greater than zero' });
      }
      const cleanMethod = String(method || 'CASH').toUpperCase();
      if (!VALID_PAYMENT_METHODS.has(cleanMethod)) {
        return res.status(400).json({ error: 'Invalid payment method' });
      }
      const result = await store.payCustomerDue(id, {
        amountCents: payCents,
        method: cleanMethod,
        reference: String(reference || '').trim(),
        screenshotData: sanitizeScreenshot(screenshotData),
      });
      res.json(result);
    })
  );

  // ---------------------------------------------------------------------------
  // Held / Parked Bills
  // ---------------------------------------------------------------------------
  app.get(
    '/api/held-bills',
    asyncRoute(async (_req, res) => {
      res.json(await store.listHeldBills());
    })
  );

  app.post(
    '/api/held-bills',
    asyncRoute(async (req, res) => {
      const {
        label,
        customerId = null,
        items = [],
        discountType = 'NONE',
        discountValue = 0,
        notes = '',
      } = req.body || {};

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Cannot park an empty cart' });
      }

      const billLabel =
        label && String(label).trim()
          ? String(label).trim()
          : `Parked Bill (${new Date().toLocaleTimeString()})`;

      const created = await store.createHeldBill({
        label: billLabel,
        customer_id: customerId || null,
        items_json: JSON.stringify(items),
        discount_type: discountType,
        discount_value: Number(discountValue) || 0,
        notes: String(notes || ''),
      });
      res.status(201).json(created);
    })
  );

  app.delete(
    '/api/held-bills/:id',
    asyncRoute(async (req, res) => {
      await store.deleteHeldBill(Number(req.params.id));
      res.json({ deleted: true });
    })
  );

  // ---------------------------------------------------------------------------
  // Invoices & Atomic Checkout
  // ---------------------------------------------------------------------------
  app.get(
    '/api/invoices',
    asyncRoute(async (req, res) => {
      const { q = '', status = '', from = '', to = '', limit = '100' } = req.query;
      const safeLimit = Math.min(500, Math.max(1, Number(limit) || 100));
      res.json(
        await store.listInvoices({
          q: String(q),
          status: String(status),
          from: String(from),
          to: String(to),
          limit: safeLimit,
        })
      );
    })
  );

  app.get(
    '/api/invoices/:id',
    asyncRoute(async (req, res) => {
      const detail = await store.getInvoiceDetail(Number(req.params.id));
      if (!detail) {
        return res.status(404).json({ error: 'Invoice not found' });
      }
      res.json(detail);
    })
  );

  app.post(
    '/api/invoices',
    asyncRoute(async (req, res) => {
      const {
        customerId = null,
        customerName = 'Walk-in Customer',
        customerPhone = '',
        customerEmail = '',
        customerAddress = '',
        customerTaxId = '',
        items = [],
        discountType = 'NONE',
        discountValue = 0,
        payments = [],
        notes = '',
        heldBillId = null,
        taxInclusive: reqTaxInclusive,
      } = req.body || {};

      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Invoice must contain at least one item' });
      }

      const validPayments = [];
      let tenderedCents = 0;
      for (const p of Array.isArray(payments) ? payments : []) {
        const amt = Math.round(Number(p.amountCents || 0));
        if (amt <= 0) continue;
        const method = String(p.method || 'CASH').toUpperCase();
        if (!VALID_PAYMENT_METHODS.has(method)) {
          return res.status(400).json({ error: `Unsupported payment method: ${method}` });
        }
        validPayments.push({
          method,
          amountCents: amt,
          reference: String(p.reference || '').trim(),
          screenshotData: sanitizeScreenshot(p.screenshotData),
        });
        tenderedCents += amt;
      }

      const created = await store.createInvoice({
        customerId,
        customerName,
        customerPhone,
        customerEmail,
        customerAddress,
        customerTaxId,
        items,
        discountType,
        discountValue,
        validPayments,
        tenderedCents,
        notes,
        heldBillId,
        reqTaxInclusive,
        billedBy: req.user?.full_name || 'Counter Cashier',
      });
      res.status(201).json(created);
    })
  );

  app.post(
    '/api/invoices/:id/payments',
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      const { amountCents, method = 'CASH', reference = '', screenshotData = '' } = req.body || {};
      const payCents = Math.round(Number(amountCents));
      if (!Number.isInteger(payCents) || payCents <= 0) {
        return res.status(400).json({ error: 'Payment amount must be positive' });
      }
      const cleanMethod = String(method).toUpperCase();
      if (!VALID_PAYMENT_METHODS.has(cleanMethod)) {
        return res.status(400).json({ error: 'Invalid payment method' });
      }
      const updated = await store.collectInvoicePayment(id, {
        amountCents: payCents,
        method: cleanMethod,
        reference: String(reference || '').trim(),
        screenshotData: sanitizeScreenshot(screenshotData),
      });
      res.json(updated);
    })
  );

  app.post(
    '/api/invoices/:id/return',
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      const { items = [], reason = 'Customer Return', restockItems = true } = req.body || {};
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Select at least one item to return' });
      }
      const result = await store.processInvoiceReturn(id, {
        items,
        reason: String(reason || 'Customer Return').trim(),
        restockItems: Boolean(restockItems),
      });
      res.status(201).json(result);
    })
  );

  // ---------------------------------------------------------------------------
  // Payments History
  // ---------------------------------------------------------------------------
  app.get(
    '/api/payments',
    asyncRoute(async (req, res) => {
      const { q = '', method = '', from = '', to = '', limit = '200' } = req.query;
      const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
      res.json(
        await store.listPayments({
          q: String(q),
          method: String(method),
          from: String(from),
          to: String(to),
          limit: safeLimit,
        })
      );
    })
  );

  // ---------------------------------------------------------------------------
  // Shop Expenses
  // ---------------------------------------------------------------------------
  app.get(
    '/api/expenses',
    asyncRoute(async (req, res) => {
      const { q = '', category = '', from = '', to = '' } = req.query;
      res.json(
        await store.listExpenses({
          q: String(q),
          category: String(category),
          from: String(from),
          to: String(to),
        })
      );
    })
  );

  app.post(
    '/api/expenses',
    asyncRoute(async (req, res) => {
      const {
        title,
        category = 'General',
        amount_cents,
        payment_method = 'CASH',
        expense_date,
        notes = '',
      } = req.body || {};

      if (!title || !String(title).trim()) {
        return res.status(400).json({ error: 'Expense title is required' });
      }
      const amt = Math.round(Number(amount_cents));
      if (!Number.isInteger(amt) || amt <= 0) {
        return res.status(400).json({ error: 'Expense amount must be greater than zero' });
      }
      const method = String(payment_method || 'CASH').toUpperCase();
      if (!VALID_PAYMENT_METHODS.has(method)) {
        return res.status(400).json({ error: 'Invalid payment method' });
      }

      const finalDate =
        expense_date && String(expense_date).trim()
          ? String(expense_date).trim()
          : new Date().toISOString().slice(0, 10);

      const created = await store.createExpense({
        title: String(title).trim(),
        category: String(category || 'General').trim(),
        amount_cents: amt,
        payment_method: method,
        expense_date: finalDate,
        notes: String(notes || '').trim(),
        recorded_by: req.user?.full_name || 'Counter Cashier',
      });
      res.status(201).json(created);
    })
  );

  app.put(
    '/api/expenses/:id',
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      const existing = await store.getExpenseById(id);
      if (!existing) return res.status(404).json({ error: 'Expense not found' });

      const {
        title = existing.title,
        category = existing.category,
        amount_cents = existing.amount_cents,
        payment_method = existing.payment_method,
        expense_date = existing.expense_date,
        notes = existing.notes,
      } = req.body || {};

      if (!String(title).trim()) {
        return res.status(400).json({ error: 'Expense title cannot be empty' });
      }
      const amt = Math.round(Number(amount_cents));
      if (!Number.isInteger(amt) || amt <= 0) {
        return res.status(400).json({ error: 'Expense amount must be positive' });
      }

      res.json(
        await store.updateExpense(id, {
          title: String(title).trim(),
          category: String(category).trim(),
          amount_cents: amt,
          payment_method: String(payment_method).toUpperCase(),
          expense_date: String(expense_date),
          notes: String(notes || '').trim(),
        })
      );
    })
  );

  app.delete(
    '/api/expenses/:id',
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      const ok = await store.deleteExpense(id);
      if (!ok) return res.status(404).json({ error: 'Expense not found' });
      res.json({ deleted: true, id });
    })
  );

  // ---------------------------------------------------------------------------
  // Reports & Backup
  // ---------------------------------------------------------------------------
  app.get(
    '/api/reports/summary',
    asyncRoute(async (req, res) => {
      const today = new Date().toISOString().slice(0, 10);
      const thirtyDaysAgo = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
      const from = String(req.query.from || thirtyDaysAgo);
      const to = String(req.query.to || today);
      res.json(await store.getReportSummary({ from, to }));
    })
  );

  app.get(
    '/api/backup/json',
    asyncRoute(async (_req, res) => {
      const dump = await store.exportJsonDump();
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Disposition', `attachment; filename="retail-pos-backup-${stamp}.json"`);
      res.json(dump);
    })
  );

  // Serve production frontend if built
  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  // Centralized error handler
  app.use((err, _req, res, _next) => {
    const status = err.statusCode || 500;
    res.status(status).json({ error: err.message || 'Internal server error' });
  });

  return app;
}
