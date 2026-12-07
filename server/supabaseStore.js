import { createClient } from '@supabase/supabase-js';
import { DEFAULT_SETTINGS, hashPassword } from './defaults.js';
import { calculateInvoiceTotals } from './billingMath.js';

const SAMPLE_PRODUCTS = [
  { sku: 'GRC-001', barcode: '8901001', name: 'Aashirvaad Whole Wheat Atta 5kg', category: 'Groceries', hsn_code: '1101', unit: 'bag', cost_cents: 23500, price_cents: 27500, tax_rate_bps: 500, stock_qty: 28, low_stock_threshold: 6 },
  { sku: 'GRC-002', barcode: '8901002', name: 'Fortune Sunlite Refined Oil 1L', category: 'Groceries', hsn_code: '1512', unit: 'btl', cost_cents: 12800, price_cents: 15500, tax_rate_bps: 500, stock_qty: 42, low_stock_threshold: 10 },
  { sku: 'DRY-001', barcode: '8901003', name: 'Amul Taaza Toned Milk 1L', category: 'Dairy', hsn_code: '0401', unit: 'pack', cost_cents: 6400, price_cents: 7200, tax_rate_bps: 0, stock_qty: 35, low_stock_threshold: 12 },
  { sku: 'DRY-002', barcode: '8901004', name: 'Amul Butter Pasteurised 500g', category: 'Dairy', hsn_code: '0405', unit: 'pack', cost_cents: 24500, price_cents: 28500, tax_rate_bps: 500, stock_qty: 14, low_stock_threshold: 5 },
  { sku: 'BEV-001', barcode: '8901005', name: 'Tata Tea Gold 500g', category: 'Beverages', hsn_code: '0902', unit: 'pack', cost_cents: 24000, price_cents: 29500, tax_rate_bps: 500, stock_qty: 19, low_stock_threshold: 5 },
  { sku: 'BEV-002', barcode: '8901006', name: 'Nescafe Classic Coffee Jar 90g', category: 'Beverages', hsn_code: '2101', unit: 'jar', cost_cents: 27000, price_cents: 33000, tax_rate_bps: 1800, stock_qty: 4, low_stock_threshold: 6 },
  { sku: 'BEV-003', barcode: '8901013', name: 'Aerated Energy Drink 250ml', category: 'Beverages', hsn_code: '2202', unit: 'can', cost_cents: 9500, price_cents: 12500, tax_rate_bps: 4000, stock_qty: 24, low_stock_threshold: 6 },
  { sku: 'SNK-001', barcode: '8901007', name: 'Britannia Good Day Cashew 200g', category: 'Snacks', hsn_code: '1905', unit: 'pack', cost_cents: 3200, price_cents: 4000, tax_rate_bps: 1800, stock_qty: 60, low_stock_threshold: 15 },
  { sku: 'SNK-002', barcode: '8901008', name: 'Lay’s Classic Salted 90g', category: 'Snacks', hsn_code: '2005', unit: 'pack', cost_cents: 4000, price_cents: 5000, tax_rate_bps: 1800, stock_qty: 3, low_stock_threshold: 10 },
  { sku: 'HOM-001', barcode: '8901009', name: 'Surf Excel Matic Liquid 1L', category: 'Household', hsn_code: '3402', unit: 'btl', cost_cents: 18500, price_cents: 23000, tax_rate_bps: 1800, stock_qty: 16, low_stock_threshold: 5 },
  { sku: 'HOM-002', barcode: '8901010', name: 'Vim Dishwash Gel Lemon 750ml', category: 'Household', hsn_code: '3402', unit: 'btl', cost_cents: 13500, price_cents: 16500, tax_rate_bps: 1800, stock_qty: 22, low_stock_threshold: 6 },
  { sku: 'PER-001', barcode: '8901011', name: 'Colgate Strong Teeth 200g', category: 'Personal Care', hsn_code: '3306', unit: 'box', cost_cents: 9500, price_cents: 12000, tax_rate_bps: 1800, stock_qty: 25, low_stock_threshold: 8 },
  { sku: 'GRC-003', barcode: '8901012', name: 'India Gate Basmati Rice Classic 1kg', category: 'Groceries', hsn_code: '1006', unit: 'kg', cost_cents: 14500, price_cents: 18000, tax_rate_bps: 500, stock_qty: 32, low_stock_threshold: 8 },
];

function mapPgError(error, fallbackMsg = 'Database error') {
  const err = new Error(error?.message || fallbackMsg);
  if (error?.code === '23505') {
    err.statusCode = 409;
  } else if (error?.code === 'P0001' || error?.code === '22P02' || error?.code === '23514') {
    err.statusCode = 400;
  } else if (error?.code === 'PGRST116') {
    err.statusCode = 404;
  } else {
    err.statusCode = 500;
  }
  return err;
}

function must(res, fallbackMsg) {
  if (res.error) throw mapPgError(res.error, fallbackMsg);
  return res.data;
}

function formatDay(ts) {
  if (!ts) return '';
  return String(ts).slice(0, 10);
}

export function createSupabaseStore(supabaseUrl, supabaseKey) {
  const retryFetch = async (url, options) => {
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        return await fetch(url, options);
      } catch (err) {
        lastErr = err;
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 500 * attempt));
        }
      }
    }
    throw lastErr;
  };

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: retryFetch },
  });

  // Short-lived in-memory caches to avoid redundant network round-trips per checkout
  const sessionCache = new Map(); // token -> { user, expiresAt }
  const settingsCache = { map: null, expiresAt: 0 };
  const productsCache = { byId: new Map(), expiresAt: 0 };
  const CACHE_TTL_MS = 120_000;

  const store = {
    provider: 'supabase',
    connectionLabel: supabaseUrl,

    async ensureSeeded() {
      // Verify schema exists first using a GET query (so PostgREST returns full error details if missing)
      const { data: settingsRows, error: settingsErr } = await supabase
        .from('settings')
        .select('key')
        .limit(1);
      if (settingsErr) {
        if (
          settingsErr.code === '42501' ||
          String(settingsErr.message).toLowerCase().includes('permission denied')
        ) {
          throw new Error(
            `Permission denied for Supabase tables (${settingsErr.message}).\n` +
              `Make sure SUPABASE_SERVICE_ROLE_KEY in .env is your Secret key (sb_secret_... or service_role), NOT the publishable/anon key.`
          );
        }
        throw new Error(
          `Supabase tables are not created yet (${settingsErr.message || settingsErr.code || 'missing schema'}).\n` +
            `Open Supabase Dashboard -> SQL Editor -> New Query, paste the contents of supabase/schema.sql, and click Run.`
        );
      }

      if ((settingsRows?.length || 0) === 0) {
        const rows = Object.entries(DEFAULT_SETTINGS).map(([key, value]) => ({
          key,
          value: String(value),
        }));
        must(await supabase.from('settings').upsert(rows));
      }

      const { data: userRows } = await supabase.from('users').select('id').limit(1);
      if ((userRows?.length || 0) === 0) {
        must(
          await supabase.from('users').insert({
            username: 'cashier',
            full_name: 'Counter Cashier',
            role: 'CASHIER',
            password_hash: hashPassword('cashier123'),
          })
        );
      }

      const { data: prodRows } = await supabase.from('products').select('id').limit(1);
      if ((prodRows?.length || 0) === 0) {
        must(await supabase.from('products').insert(SAMPLE_PRODUCTS));
      }

      const { data: custRows } = await supabase.from('customers').select('id').limit(1);
      if ((custRows?.length || 0) === 0) {
        must(
          await supabase.from('customers').insert([
            { name: 'Ramesh Verma', phone: '9876500101', email: 'ramesh@example.com', address: '12 MG Road, Sector 2', tax_id: '', credit_balance_cents: 0 },
            { name: 'Priya Nair', phone: '9876500202', email: 'priya.nair@example.com', address: '88 Park View Apt', tax_id: '29PQRST5678G1Z2', credit_balance_cents: 0 },
            { name: 'Anil Kirana Reseller', phone: '9876500303', email: '', address: 'Main Bazaar Lane 3', tax_id: '', credit_balance_cents: 0 },
          ])
        );
      }
    },

    // --- Auth & Users ---
    async findActiveUserByUsername(username) {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .ilike('username', username)
        .eq('is_active', 1)
        .maybeSingle();
      if (error) throw mapPgError(error);
      return data;
    },

    async createSession(token, userId) {
      must(await supabase.from('sessions').insert({ token, user_id: userId }));
    },

    async getSessionUser(token) {
      const cached = sessionCache.get(token);
      if (cached && Date.now() < cached.expiresAt) {
        return cached.user;
      }
      const { data, error } = await supabase
        .from('sessions')
        .select('token, users!inner(id, username, full_name, role, is_active)')
        .eq('token', token)
        .maybeSingle();
      if (error || !data || !data.users || data.users.is_active !== 1) {
        sessionCache.delete(token);
        return null;
      }
      sessionCache.set(token, { user: data.users, expiresAt: Date.now() + CACHE_TTL_MS });
      return data.users;
    },

    async deleteSession(token) {
      sessionCache.delete(token);
      await supabase.from('sessions').delete().eq('token', token);
    },

    async getUserById(id) {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) throw mapPgError(error);
      return data;
    },

    async updateUserAccount(id, { fullName, passwordHash }) {
      const data = must(
        await supabase
          .from('users')
          .update({ full_name: fullName, password_hash: passwordHash })
          .eq('id', id)
          .select('id, username, full_name, role, is_active')
          .single()
      );
      sessionCache.clear();
      return data;
    },

    // --- Settings ---
    async getSettingsMap() {
      if (settingsCache.map && Date.now() < settingsCache.expiresAt) {
        return settingsCache.map;
      }
      const rows = must(await supabase.from('settings').select('key, value'));
      const map = { ...DEFAULT_SETTINGS };
      for (const row of rows) map[row.key] = row.value;
      settingsCache.map = map;
      settingsCache.expiresAt = Date.now() + CACHE_TTL_MS;
      return map;
    },

    async upsertSettings(payload) {
      const rows = Object.entries(payload)
        .filter(([, val]) => val !== undefined && val !== null)
        .map(([key, val]) => ({ key, value: String(val) }));
      if (rows.length > 0) {
        must(await supabase.from('settings').upsert(rows, { onConflict: 'key' }));
      }
      settingsCache.map = null;
      settingsCache.expiresAt = 0;
      return this.getSettingsMap();
    },

    // --- Products ---
    async listProducts({ q = '', category = '', lowStock = false, includeInactive = false } = {}) {
      let query = supabase.from('products').select('*').order('name', { ascending: true });
      if (!includeInactive) query = query.eq('is_active', 1);
      if (category && category !== 'ALL') query = query.eq('category', category);
      if (q && q.trim()) {
        const term = `%${q.trim()}%`;
        query = query.or(`name.ilike.${term},sku.ilike.${term},barcode.ilike.${term}`);
      }
      const rows = must(await query);
      if (!includeInactive && (!category || category === 'ALL') && !q.trim()) {
        productsCache.byId = new Map(rows.map((p) => [Number(p.id), p]));
        productsCache.expiresAt = Date.now() + CACHE_TTL_MS;
      }
      return lowStock ? rows.filter((p) => p.stock_qty <= p.low_stock_threshold) : rows;
    },

    async listCategories() {
      const rows = must(
        await supabase.from('products').select('category').eq('is_active', 1).order('category')
      );
      return Array.from(new Set(rows.map((r) => r.category)));
    },

    async findProductByCode(code) {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('is_active', 1)
        .or(`barcode.eq.${code},sku.ilike.${code}`)
        .limit(1)
        .maybeSingle();
      if (error) throw mapPgError(error);
      return data;
    },

    async createProduct(payload) {
      try {
        const created = must(await supabase.from('products').insert(payload).select('*').single());
        productsCache.byId.set(Number(created.id), created);
        return created;
      } catch (err) {
        if (err.statusCode === 409) err.message = 'SKU or Barcode already exists';
        throw err;
      }
    },

    async getProductById(id) {
      const { data, error } = await supabase.from('products').select('*').eq('id', id).maybeSingle();
      if (error) throw mapPgError(error);
      return data;
    },

    async updateProduct(id, payload) {
      try {
        const updated = must(
          await supabase
            .from('products')
            .update({ ...payload, updated_at: new Date().toISOString() })
            .eq('id', id)
            .select('*')
            .single()
        );
        if (updated.is_active === 1) {
          productsCache.byId.set(Number(updated.id), updated);
        } else {
          productsCache.byId.delete(Number(updated.id));
        }
        return updated;
      } catch (err) {
        if (err.statusCode === 409) err.message = 'SKU or Barcode already exists';
        throw err;
      }
    },

    async setProductStock(id, nextQty) {
      const updated = must(
        await supabase
          .from('products')
          .update({ stock_qty: nextQty, updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('*')
          .single()
      );
      productsCache.byId.set(Number(updated.id), updated);
      return updated;
    },

    async archiveProduct(id) {
      const data = must(
        await supabase
          .from('products')
          .update({ is_active: 0, updated_at: new Date().toISOString() })
          .eq('id', id)
          .select('id')
      );
      productsCache.byId.delete(Number(id));
      return data.length > 0;
    },

    // --- Customers ---
    async listCustomers(q = '') {
      let query = supabase.from('customers').select('*').order('name', { ascending: true });
      if (q && q.trim()) {
        const term = `%${q.trim()}%`;
        query = query.or(`name.ilike.${term},phone.ilike.${term},tax_id.ilike.${term}`);
      }
      return must(await query);
    },

    async createCustomer(payload) {
      try {
        return must(await supabase.from('customers').insert(payload).select('*').single());
      } catch (err) {
        if (err.statusCode === 409) err.message = 'A customer with this phone number already exists';
        throw err;
      }
    },

    async getCustomerById(id) {
      const { data, error } = await supabase.from('customers').select('*').eq('id', id).maybeSingle();
      if (error) throw mapPgError(error);
      return data;
    },

    async updateCustomer(id, payload) {
      try {
        return must(
          await supabase.from('customers').update(payload).eq('id', id).select('*').single()
        );
      } catch (err) {
        if (err.statusCode === 409) err.message = 'A customer with this phone number already exists';
        throw err;
      }
    },

    async getCustomerHistory(id) {
      const customer = await this.getCustomerById(id);
      if (!customer) return null;
      const invoices = must(
        await supabase.from('invoices').select('*').eq('customer_id', id).order('id', { ascending: false })
      );
      const payments = must(
        await supabase.from('payments').select('*').eq('customer_id', id).order('id', { ascending: false })
      );
      return { customer, invoices, payments };
    },

    async payCustomerDue(id, { amountCents, method, reference, screenshotData }) {
      const data = must(
        await supabase.rpc('pay_customer_due_atomic', {
          p_customer_id: id,
          p_amount_cents: amountCents,
          p_method: method,
          p_reference: reference,
          p_screenshot_data: screenshotData,
        })
      );
      return data;
    },

    // --- Held Bills ---
    async listHeldBills() {
      const rows = must(
        await supabase
          .from('held_bills')
          .select('*, customers(name)')
          .order('id', { ascending: false })
      );
      return rows.map((r) => ({
        ...r,
        customer_name: r.customers?.name || null,
        customers: undefined,
        items: JSON.parse(r.items_json),
      }));
    },

    async createHeldBill(payload) {
      const created = must(await supabase.from('held_bills').insert(payload).select('*').single());
      return { ...created, items: JSON.parse(created.items_json) };
    },

    async deleteHeldBill(id) {
      must(await supabase.from('held_bills').delete().eq('id', id));
    },

    // --- Invoices ---
    async listInvoices({ q = '', status = '', from = '', to = '', limit = 100 } = {}) {
      let query = supabase
        .from('invoices')
        .select('*')
        .order('id', { ascending: false })
        .limit(limit);

      if (q && q.trim()) {
        const term = `%${q.trim()}%`;
        query = query.or(
          `invoice_number.ilike.${term},customer_name.ilike.${term},customer_phone.ilike.${term}`
        );
      }
      if (status && status !== 'ALL') query = query.eq('status', status);
      if (from) query = query.gte('created_at', `${from}T00:00:00`);
      if (to) query = query.lte('created_at', `${to}T23:59:59.999`);

      return must(await query);
    },

    async getInvoiceDetail(id) {
      const { data: invoice, error } = await supabase
        .from('invoices')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) throw mapPgError(error);
      if (!invoice) return null;

      const [itemsRes, paymentsRes, cnRes] = await Promise.all([
        supabase.from('invoice_items').select('*').eq('invoice_id', id).order('id'),
        supabase.from('payments').select('*').eq('invoice_id', id).order('id'),
        supabase.from('credit_notes').select('*').eq('invoice_id', id).order('id'),
      ]);
      const items = must(itemsRes);
      const payments = must(paymentsRes);
      const creditNotes = must(cnRes).map((cn) => ({ ...cn, items: JSON.parse(cn.items_json) }));

      return { ...invoice, items, payments, creditNotes };
    },

    async createInvoice({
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
      billedBy,
    }) {
      const productIds = Array.from(new Set(items.map((i) => Number(i.productId))));
      const canUseProductsCache =
        Date.now() < productsCache.expiresAt &&
        productIds.every((pid) => productsCache.byId.has(pid));

      let settings;
      let productMap;
      if (canUseProductsCache) {
        settings = await this.getSettingsMap();
        productMap = productsCache.byId;
      } else {
        const [loadedSettings, prodRes] = await Promise.all([
          this.getSettingsMap(),
          supabase
            .from('products')
            .select('id, name, sku, barcode, hsn_code, unit, price_cents, cost_cents, tax_rate_bps, stock_qty, is_active')
            .in('id', productIds)
            .eq('is_active', 1),
        ]);
        settings = loadedSettings;
        const productRows = must(prodRes);
        productMap = new Map(productRows.map((p) => [Number(p.id), p]));
      }

      const taxMode = settings.taxMode === 'SINGLE' ? 'SINGLE' : 'GST';
      const taxInclusive =
        typeof reqTaxInclusive === 'boolean'
          ? reqTaxInclusive
          : settings.taxInclusive !== 'false';
      const autoRoundOff = settings.autoRoundOff === 'true';
      const allowNegativeStock = settings.allowNegativeStock === 'true';

      const preparedLines = items.map((reqItem) => {
        const product = productMap.get(Number(reqItem.productId));
        if (!product) {
          const err = new Error(`Product #${reqItem.productId} not found or inactive`);
          err.statusCode = 400;
          throw err;
        }
        const qty = Number(reqItem.qty);
        if (!Number.isFinite(qty) || qty <= 0) {
          const err = new Error(`Invalid quantity for "${product.name}"`);
          err.statusCode = 400;
          throw err;
        }
        if (!allowNegativeStock && product.stock_qty < qty) {
          const err = new Error(
            `Insufficient stock for "${product.name}" (available: ${product.stock_qty} ${product.unit}, requested: ${qty})`
          );
          err.statusCode = 400;
          throw err;
        }
        return {
          productId: Number(product.id),
          productName: product.name,
          sku: product.sku,
          barcode: product.barcode || '',
          hsnCode: product.hsn_code || '',
          unit: product.unit,
          qty,
          unitPriceCents:
            reqItem.unitPriceCents !== undefined
              ? Math.max(0, Math.round(Number(reqItem.unitPriceCents)))
              : Number(product.price_cents),
          costCents: Number(product.cost_cents),
          taxRateBps: Number(product.tax_rate_bps),
          discountCents: Math.max(0, Math.round(Number(reqItem.discountCents) || 0)),
        };
      });

      const totals = calculateInvoiceTotals({
        items: preparedLines,
        invoiceDiscountType: discountType,
        invoiceDiscountValue: discountValue,
        taxInclusive,
        taxMode,
        autoRoundOff,
      });

      const appliedPaidCents = Math.min(tenderedCents, totals.totalCents);
      const changeCents = Math.max(0, tenderedCents - totals.totalCents);
      const dueCents = Math.max(0, totals.totalCents - appliedPaidCents);
      const status =
        dueCents === 0 ? 'PAID' : appliedPaidCents > 0 ? 'PARTIAL' : 'UNPAID';
      const paymentMethodSummary =
        validPayments.length === 0
          ? 'CREDIT'
          : validPayments.length === 1
            ? validPayments[0].method
            : 'SPLIT';

      const payload = {
        customerId: customerId || '',
        customerName: customerName || '',
        customerPhone: customerPhone || '',
        customerEmail: customerEmail || '',
        customerAddress: customerAddress || '',
        customerTaxId: customerTaxId || '',
        allowNegativeStock,
        invoicePrefix: settings.invoicePrefix || 'INV-',
        taxMode,
        taxInclusive,
        subtotalCents: totals.subtotalCents,
        discountCents: totals.discountCents,
        taxCents: totals.taxCents,
        cgstCents: totals.cgstCents,
        sgstCents: totals.sgstCents,
        roundOffCents: totals.roundOffCents,
        totalCents: totals.totalCents,
        appliedPaidCents,
        dueCents,
        tenderedCents,
        changeCents,
        status,
        paymentMethodSummary,
        notes: String(notes || '').trim(),
        billedBy: billedBy || 'Counter Cashier',
        heldBillId: heldBillId || '',
        items: totals.items,
        payments: validPayments,
      };

      const created = must(await supabase.rpc('create_invoice_atomic', { p_payload: payload }));
      // Keep cached stock quantities in sync immediately
      for (const line of totals.items) {
        const cached = productsCache.byId.get(Number(line.productId));
        if (cached) cached.stock_qty -= line.qty;
      }
      return created;
    },

    async collectInvoicePayment(id, { amountCents, method, reference, screenshotData }) {
      return must(
        await supabase.rpc('collect_invoice_payment_atomic', {
          p_invoice_id: id,
          p_amount_cents: amountCents,
          p_method: method,
          p_reference: reference,
          p_screenshot_data: screenshotData,
        })
      );
    },

    async processInvoiceReturn(id, { items, reason, restockItems }) {
      const result = must(
        await supabase.rpc('process_invoice_return_atomic', {
          p_invoice_id: id,
          p_items: items,
          p_reason: reason,
          p_restock: restockItems,
        })
      );
      if (restockItems) productsCache.expiresAt = 0;
      return result;
    },

    // --- Payments Ledger ---
    async listPayments({ q = '', method = '', from = '', to = '', limit = 200 } = {}) {
      let query = supabase
        .from('payments')
        .select('*, invoices!inner(invoice_number, customer_name, customer_phone)')
        .order('id', { ascending: false })
        .limit(limit);

      if (method && method !== 'ALL') query = query.eq('method', method);
      if (from) query = query.gte('created_at', `${from}T00:00:00`);
      if (to) query = query.lte('created_at', `${to}T23:59:59.999`);

      const rows = must(await query).map((r) => ({
        ...r,
        invoice_number: r.invoices?.invoice_number || '',
        customer_name: r.invoices?.customer_name || '',
        customer_phone: r.invoices?.customer_phone || '',
        invoices: undefined,
      }));

      if (q && q.trim()) {
        const needle = q.trim().toLowerCase();
        return rows.filter(
          (r) =>
            r.invoice_number.toLowerCase().includes(needle) ||
            r.customer_name.toLowerCase().includes(needle) ||
            (r.reference || '').toLowerCase().includes(needle)
        );
      }
      return rows;
    },

    // --- Expenses ---
    async listExpenses({ q = '', category = '', from = '', to = '' } = {}) {
      let query = supabase
        .from('expenses')
        .select('*')
        .order('expense_date', { ascending: false })
        .order('id', { ascending: false });

      if (category && category !== 'ALL') query = query.eq('category', category);
      if (from) query = query.gte('expense_date', from);
      if (to) query = query.lte('expense_date', to);
      if (q && q.trim()) {
        const term = `%${q.trim()}%`;
        query = query.or(`title.ilike.${term},notes.ilike.${term}`);
      }

      const expenses = must(await query);
      const totalCents = expenses.reduce((s, r) => s + Number(r.amount_cents), 0);
      return { expenses, totalCents };
    },

    async createExpense(payload) {
      return must(await supabase.from('expenses').insert(payload).select('*').single());
    },

    async getExpenseById(id) {
      const { data, error } = await supabase.from('expenses').select('*').eq('id', id).maybeSingle();
      if (error) throw mapPgError(error);
      return data;
    },

    async updateExpense(id, payload) {
      return must(await supabase.from('expenses').update(payload).eq('id', id).select('*').single());
    },

    async deleteExpense(id) {
      const data = must(await supabase.from('expenses').delete().eq('id', id).select('id'));
      return data.length > 0;
    },

    // --- Reports ---
    async getReportSummary({ from, to }) {
      const today = new Date().toISOString().slice(0, 10);

      const [
        allInvoices,
        allItems,
        allPayments,
        allExpenses,
        lowStockRaw,
        dueCustomers,
      ] = await Promise.all([
        must(await supabase.from('invoices').select('*').neq('status', 'VOID')),
        must(await supabase.from('invoice_items').select('*, invoices!inner(status, created_at)')),
        must(
          await supabase
            .from('payments')
            .select('method, amount_cents, created_at')
            .gte('created_at', `${from}T00:00:00`)
            .lte('created_at', `${to}T23:59:59.999`)
        ),
        must(await supabase.from('expenses').select('*')),
        must(await supabase.from('products').select('*').eq('is_active', 1).order('stock_qty')),
        must(
          await supabase
            .from('customers')
            .select('*')
            .gt('credit_balance_cents', 0)
            .order('credit_balance_cents', { ascending: false })
        ),
      ]);

      const todayInvoices = allInvoices.filter((i) => formatDay(i.created_at) === today);
      const rangeInvoices = allInvoices.filter((i) => {
        const d = formatDay(i.created_at);
        return d >= from && d <= to;
      });

      const todayExpensesCents = allExpenses
        .filter((e) => formatDay(e.expense_date) === today)
        .reduce((s, e) => s + Number(e.amount_cents), 0);
      const rangeExpensesCents = allExpenses
        .filter((e) => {
          const d = formatDay(e.expense_date);
          return d >= from && d <= to;
        })
        .reduce((s, e) => s + Number(e.amount_cents), 0);

      const sumField = (arr, field) => arr.reduce((s, r) => s + Number(r[field] || 0), 0);

      const rangeItems = allItems.filter((it) => {
        if (it.invoices?.status === 'VOID') return false;
        const d = formatDay(it.invoices?.created_at);
        return d >= from && d <= to;
      });

      const netRev = rangeItems.reduce((s, it) => s + Number(it.line_subtotal_cents), 0);
      const totalCost = rangeItems.reduce(
        (s, it) => s + Math.round(Number(it.qty) * Number(it.cost_cents)),
        0
      );
      const grossProfitCents = netRev - totalCost;

      const payMap = new Map();
      for (const p of allPayments) {
        const cur = payMap.get(p.method) || { method: p.method, amount_cents: 0, tx_count: 0 };
        cur.amount_cents += Number(p.amount_cents);
        cur.tx_count += 1;
        payMap.set(p.method, cur);
      }

      const prodMap = new Map();
      for (const it of rangeItems) {
        const key = `${it.product_id || ''}:${it.product_name}`;
        const cur = prodMap.get(key) || {
          product_name: it.product_name,
          sku: it.sku,
          qty_sold: 0,
          revenue_cents: 0,
        };
        cur.qty_sold += Number(it.qty);
        cur.revenue_cents += Number(it.line_total_cents);
        prodMap.set(key, cur);
      }

      const dayMap = new Map();
      for (const inv of rangeInvoices) {
        const day = formatDay(inv.created_at);
        const cur = dayMap.get(day) || { day, invoice_count: 0, sales_cents: 0 };
        cur.invoice_count += 1;
        cur.sales_cents += Number(inv.total_cents);
        dayMap.set(day, cur);
      }

      return {
        from,
        to,
        today: {
          invoice_count: todayInvoices.length,
          sales_cents: sumField(todayInvoices, 'total_cents'),
          tax_cents: sumField(todayInvoices, 'tax_cents'),
          collected_cents: sumField(todayInvoices, 'paid_cents'),
          expenses_cents: todayExpensesCents,
        },
        range: {
          invoice_count: rangeInvoices.length,
          subtotal_cents: sumField(rangeInvoices, 'subtotal_cents'),
          discount_cents: sumField(rangeInvoices, 'discount_cents'),
          tax_cents: sumField(rangeInvoices, 'tax_cents'),
          cgst_cents: sumField(rangeInvoices, 'cgst_cents'),
          sgst_cents: sumField(rangeInvoices, 'sgst_cents'),
          sales_cents: sumField(rangeInvoices, 'total_cents'),
          collected_cents: sumField(rangeInvoices, 'paid_cents'),
          estimated_profit_cents: grossProfitCents,
          expenses_cents: rangeExpensesCents,
          net_profit_cents: grossProfitCents - rangeExpensesCents,
        },
        paymentBreakdown: Array.from(payMap.values()).sort(
          (a, b) => b.amount_cents - a.amount_cents
        ),
        topProducts: Array.from(prodMap.values())
          .sort((a, b) => b.revenue_cents - a.revenue_cents)
          .slice(0, 10),
        dailyTrend: Array.from(dayMap.values()).sort((a, b) => a.day.localeCompare(b.day)),
        lowStockProducts: lowStockRaw.filter((p) => p.stock_qty <= p.low_stock_threshold),
        dueCustomers,
      };
    },

    // --- Backup ---
    async exportJsonDump() {
      const [settings, products, customers, invoices, invoice_items, payments, credit_notes, expenses] =
        await Promise.all([
          this.getSettingsMap(),
          must(await supabase.from('products').select('*')),
          must(await supabase.from('customers').select('*')),
          must(await supabase.from('invoices').select('*')),
          must(await supabase.from('invoice_items').select('*')),
          must(await supabase.from('payments').select('*')),
          must(await supabase.from('credit_notes').select('*')),
          must(await supabase.from('expenses').select('*')),
        ]);
      return {
        exportedAt: new Date().toISOString(),
        provider: 'supabase',
        settings,
        products,
        customers,
        invoices,
        invoice_items,
        payments,
        credit_notes,
        expenses,
      };
    },
  };

  return store;
}
