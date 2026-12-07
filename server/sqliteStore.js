import { getSettingsMap, runTransaction } from './db.js';
import { calculateInvoiceTotals } from './billingMath.js';

export function createSqliteStore(db, dbPath = ':memory:') {
  return {
    provider: 'sqlite',
    connectionLabel: dbPath,
    dbPath,

    async ensureSeeded() {
      // Seeded inside initDb(dbPath)
    },

    async findActiveUserByUsername(username) {
      return (
        db
          .prepare('SELECT * FROM users WHERE LOWER(username) = ? AND is_active = 1')
          .get(String(username).trim().toLowerCase()) || null
      );
    },

    async createSession(token, userId) {
      db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, userId);
    },

    async getSessionUser(token) {
      return (
        db
          .prepare(
            `SELECT u.id, u.username, u.full_name, u.role, u.is_active
             FROM sessions s
             JOIN users u ON u.id = s.user_id
             WHERE s.token = ? AND u.is_active = 1`
          )
          .get(token) || null
      );
    },

    async deleteSession(token) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    },

    async getUserById(id) {
      return db.prepare('SELECT * FROM users WHERE id = ?').get(id) || null;
    },

    async updateUserAccount(id, { fullName, passwordHash }) {
      db.prepare('UPDATE users SET full_name = ?, password_hash = ? WHERE id = ?').run(
        fullName,
        passwordHash,
        id
      );
      return db
        .prepare('SELECT id, username, full_name, role, is_active FROM users WHERE id = ?')
        .get(id);
    },

    async getSettingsMap() {
      return getSettingsMap(db);
    },

    async upsertSettings(payload) {
      const upsert = db.prepare(`
        INSERT INTO settings (key, value) VALUES (?, ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `);
      runTransaction(db, () => {
        for (const [key, val] of Object.entries(payload)) {
          if (val !== undefined && val !== null) {
            upsert.run(key, String(val));
          }
        }
      });
      return getSettingsMap(db);
    },

    async listProducts({ q = '', category = '', lowStock = false, includeInactive = false } = {}) {
      const conditions = [];
      const params = [];
      if (!includeInactive) conditions.push('is_active = 1');
      if (q && String(q).trim()) {
        const term = `%${String(q).trim()}%`;
        conditions.push('(name LIKE ? OR sku LIKE ? OR barcode LIKE ?)');
        params.push(term, term, term);
      }
      if (category && String(category).trim() && category !== 'ALL') {
        conditions.push('category = ?');
        params.push(String(category).trim());
      }
      if (lowStock) conditions.push('stock_qty <= low_stock_threshold');
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      return db.prepare(`SELECT * FROM products ${whereClause} ORDER BY name ASC`).all(...params);
    },

    async listCategories() {
      return db
        .prepare('SELECT DISTINCT category FROM products WHERE is_active = 1 ORDER BY category ASC')
        .all()
        .map((r) => r.category);
    },

    async findProductByCode(code) {
      return (
        db
          .prepare(
            'SELECT * FROM products WHERE is_active = 1 AND (barcode = ? OR LOWER(sku) = LOWER(?)) LIMIT 1'
          )
          .get(code, code) || null
      );
    },

    async createProduct(payload) {
      try {
        const info = db
          .prepare(
            `INSERT INTO products (sku, barcode, name, category, hsn_code, unit, cost_cents, price_cents, tax_rate_bps, stock_qty, low_stock_threshold)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            payload.sku,
            payload.barcode,
            payload.name,
            payload.category,
            payload.hsn_code,
            payload.unit,
            payload.cost_cents,
            payload.price_cents,
            payload.tax_rate_bps,
            payload.stock_qty,
            payload.low_stock_threshold
          );
        return db.prepare('SELECT * FROM products WHERE id = ?').get(Number(info.lastInsertRowid));
      } catch (err) {
        if (String(err.message).includes('UNIQUE')) {
          const conflict = new Error('SKU or Barcode already exists');
          conflict.statusCode = 409;
          throw conflict;
        }
        throw err;
      }
    },

    async getProductById(id) {
      return db.prepare('SELECT * FROM products WHERE id = ?').get(id) || null;
    },

    async updateProduct(id, payload) {
      try {
        db.prepare(
          `UPDATE products
           SET sku = ?, barcode = ?, name = ?, category = ?, hsn_code = ?, unit = ?,
               cost_cents = ?, price_cents = ?, tax_rate_bps = ?, stock_qty = ?,
               low_stock_threshold = ?, is_active = ?, updated_at = datetime('now', 'localtime')
           WHERE id = ?`
        ).run(
          payload.sku,
          payload.barcode,
          payload.name,
          payload.category,
          payload.hsn_code,
          payload.unit,
          payload.cost_cents,
          payload.price_cents,
          payload.tax_rate_bps,
          payload.stock_qty,
          payload.low_stock_threshold,
          payload.is_active,
          id
        );
        return db.prepare('SELECT * FROM products WHERE id = ?').get(id);
      } catch (err) {
        if (String(err.message).includes('UNIQUE')) {
          const conflict = new Error('SKU or Barcode already exists');
          conflict.statusCode = 409;
          throw conflict;
        }
        throw err;
      }
    },

    async setProductStock(id, nextQty) {
      db.prepare(
        "UPDATE products SET stock_qty = ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
      ).run(nextQty, id);
      return db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    },

    async archiveProduct(id) {
      const info = db
        .prepare("UPDATE products SET is_active = 0, updated_at = datetime('now', 'localtime') WHERE id = ?")
        .run(id);
      return info.changes > 0;
    },

    async listCustomers(q = '') {
      if (q && String(q).trim()) {
        const term = `%${String(q).trim()}%`;
        return db
          .prepare(
            'SELECT * FROM customers WHERE name LIKE ? OR phone LIKE ? OR tax_id LIKE ? ORDER BY name ASC'
          )
          .all(term, term, term);
      }
      return db.prepare('SELECT * FROM customers ORDER BY name ASC').all();
    },

    async createCustomer(payload) {
      try {
        const info = db
          .prepare(
            'INSERT INTO customers (name, phone, email, address, tax_id) VALUES (?, ?, ?, ?, ?)'
          )
          .run(payload.name, payload.phone, payload.email, payload.address, payload.tax_id);
        return db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(info.lastInsertRowid));
      } catch (err) {
        if (String(err.message).includes('UNIQUE')) {
          const conflict = new Error('A customer with this phone number already exists');
          conflict.statusCode = 409;
          throw conflict;
        }
        throw err;
      }
    },

    async getCustomerById(id) {
      return db.prepare('SELECT * FROM customers WHERE id = ?').get(id) || null;
    },

    async updateCustomer(id, payload) {
      try {
        db.prepare(
          'UPDATE customers SET name = ?, phone = ?, email = ?, address = ?, tax_id = ? WHERE id = ?'
        ).run(payload.name, payload.phone, payload.email, payload.address, payload.tax_id, id);
        return db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
      } catch (err) {
        if (String(err.message).includes('UNIQUE')) {
          const conflict = new Error('A customer with this phone number already exists');
          conflict.statusCode = 409;
          throw conflict;
        }
        throw err;
      }
    },

    async getCustomerHistory(id) {
      const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
      if (!customer) return null;
      const invoices = db
        .prepare('SELECT * FROM invoices WHERE customer_id = ? ORDER BY id DESC')
        .all(id);
      const payments = db
        .prepare('SELECT * FROM payments WHERE customer_id = ? ORDER BY id DESC')
        .all(id);
      return { customer, invoices, payments };
    },

    async payCustomerDue(id, { amountCents, method, reference, screenshotData }) {
      return runTransaction(db, () => {
        const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
        if (!customer) {
          const err = new Error('Customer not found');
          err.statusCode = 404;
          throw err;
        }
        const openInvoices = db
          .prepare(
            "SELECT * FROM invoices WHERE customer_id = ? AND status IN ('UNPAID', 'PARTIAL') ORDER BY id ASC"
          )
          .all(id);
        if (openInvoices.length === 0) {
          const err = new Error('This customer has no unpaid invoices');
          err.statusCode = 400;
          throw err;
        }

        let remaining = amountCents;
        const settled = [];
        for (const inv of openInvoices) {
          if (remaining <= 0) break;
          const due = Math.max(0, inv.total_cents - inv.paid_cents);
          if (due <= 0) continue;
          const apply = Math.min(remaining, due);
          const nextPaid = inv.paid_cents + apply;
          const nextStatus = nextPaid >= inv.total_cents ? 'PAID' : 'PARTIAL';
          db.prepare('UPDATE invoices SET paid_cents = ?, status = ? WHERE id = ?').run(
            nextPaid,
            nextStatus,
            inv.id
          );
          db.prepare(
            'INSERT INTO payments (invoice_id, customer_id, amount_cents, method, reference, screenshot_data) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(inv.id, id, apply, method, reference, screenshotData);
          settled.push({ invoiceId: inv.id, invoiceNumber: inv.invoice_number, appliedCents: apply, status: nextStatus });
          remaining -= apply;
        }

        const totalApplied = amountCents - remaining;
        const nextBalance = Math.max(0, customer.credit_balance_cents - totalApplied);
        db.prepare('UPDATE customers SET credit_balance_cents = ? WHERE id = ?').run(nextBalance, id);

        return {
          customer: db.prepare('SELECT * FROM customers WHERE id = ?').get(id),
          appliedCents: totalApplied,
          unappliedChangeCents: remaining,
          settled,
        };
      });
    },

    async listHeldBills() {
      const rows = db
        .prepare(
          `SELECT h.*, c.name AS customer_name
           FROM held_bills h
           LEFT JOIN customers c ON c.id = h.customer_id
           ORDER BY h.id DESC`
        )
        .all();
      return rows.map((r) => ({ ...r, items: JSON.parse(r.items_json) }));
    },

    async createHeldBill(payload) {
      const info = db
        .prepare(
          `INSERT INTO held_bills (label, customer_id, items_json, discount_type, discount_value, notes)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          payload.label,
          payload.customer_id,
          payload.items_json,
          payload.discount_type,
          payload.discount_value,
          payload.notes
        );
      const created = db
        .prepare('SELECT * FROM held_bills WHERE id = ?')
        .get(Number(info.lastInsertRowid));
      return { ...created, items: JSON.parse(created.items_json) };
    },

    async deleteHeldBill(id) {
      db.prepare('DELETE FROM held_bills WHERE id = ?').run(id);
    },

    async listInvoices({ q = '', status = '', from = '', to = '', limit = 100 } = {}) {
      const conditions = [];
      const params = [];
      if (q && String(q).trim()) {
        const term = `%${String(q).trim()}%`;
        conditions.push('(invoice_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)');
        params.push(term, term, term);
      }
      if (status && status !== 'ALL') {
        conditions.push('status = ?');
        params.push(String(status));
      }
      if (from) {
        conditions.push('date(created_at) >= date(?)');
        params.push(String(from));
      }
      if (to) {
        conditions.push('date(created_at) <= date(?)');
        params.push(String(to));
      }
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      return db
        .prepare(`SELECT * FROM invoices ${whereClause} ORDER BY id DESC LIMIT ?`)
        .all(...params, limit);
    },

    async getInvoiceDetail(id) {
      const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
      if (!invoice) return null;
      const items = db
        .prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC')
        .all(id);
      const payments = db
        .prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY id ASC')
        .all(id);
      const creditNotes = db
        .prepare('SELECT * FROM credit_notes WHERE invoice_id = ? ORDER BY id ASC')
        .all(id)
        .map((cn) => ({ ...cn, items: JSON.parse(cn.items_json) }));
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
      return runTransaction(db, () => {
        const settings = getSettingsMap(db);
        const taxMode = settings.taxMode === 'SINGLE' ? 'SINGLE' : 'GST';
        const taxInclusive =
          typeof reqTaxInclusive === 'boolean'
            ? reqTaxInclusive
            : settings.taxInclusive !== 'false';
        const autoRoundOff = settings.autoRoundOff === 'true';
        const allowNegativeStock = settings.allowNegativeStock === 'true';

        let customer = null;
        if (customerId) {
          customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(customerId));
          if (!customer) {
            const err = new Error('Selected customer does not exist');
            err.statusCode = 400;
            throw err;
          }
        }

        const preparedLines = [];
        for (const reqItem of items) {
          const product = db
            .prepare('SELECT * FROM products WHERE id = ? AND is_active = 1')
            .get(Number(reqItem.productId));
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

          preparedLines.push({
            productId: product.id,
            productName: product.name,
            sku: product.sku,
            barcode: product.barcode || '',
            hsnCode: product.hsn_code || '',
            unit: product.unit,
            qty,
            unitPriceCents:
              reqItem.unitPriceCents !== undefined
                ? Math.max(0, Math.round(Number(reqItem.unitPriceCents)))
                : product.price_cents,
            costCents: product.cost_cents,
            taxRateBps: product.tax_rate_bps,
            discountCents: Math.max(0, Math.round(Number(reqItem.discountCents) || 0)),
          });
        }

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

        let status = 'PAID';
        if (dueCents > 0) {
          if (!customer) {
            const cleanName = String(customerName || '').trim();
            const cleanPhone = String(customerPhone || '').trim();
            if (!cleanName || cleanName.toLowerCase() === 'walk-in customer' || !cleanPhone) {
              const err = new Error(
                'Walk-in customer full name and phone number are required for Pay-Later bills'
              );
              err.statusCode = 400;
              throw err;
            }
            const cleanEmail = String(customerEmail || '').trim();
            const cleanAddr = String(customerAddress || '').trim();
            const cleanTax = String(customerTaxId || '').trim();

            customer = db.prepare('SELECT * FROM customers WHERE phone = ?').get(cleanPhone);
            if (!customer) {
              const custInfo = db
                .prepare(
                  'INSERT INTO customers (name, phone, email, address, tax_id) VALUES (?, ?, ?, ?, ?)'
                )
                .run(cleanName, cleanPhone, cleanEmail, cleanAddr, cleanTax);
              customer = db
                .prepare('SELECT * FROM customers WHERE id = ?')
                .get(Number(custInfo.lastInsertRowid));
            } else {
              db.prepare(
                `UPDATE customers
                 SET name = ?,
                     email = CASE WHEN ? != '' THEN ? ELSE email END,
                     address = CASE WHEN ? != '' THEN ? ELSE address END,
                     tax_id = CASE WHEN ? != '' THEN ? ELSE tax_id END
                 WHERE id = ?`
              ).run(cleanName, cleanEmail, cleanEmail, cleanAddr, cleanAddr, cleanTax, cleanTax, customer.id);
              customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customer.id);
            }
          }
          status = appliedPaidCents > 0 ? 'PARTIAL' : 'UNPAID';
        }

        const paymentMethodSummary =
          validPayments.length === 0
            ? 'CREDIT'
            : validPayments.length === 1
              ? validPayments[0].method
              : 'SPLIT';

        const seqNum = parseInt(settings.nextInvoiceSeq || '1001', 10);
        const invoiceNumber = `${settings.invoicePrefix || 'INV-'}${seqNum}`;
        db.prepare(
          "INSERT INTO settings (key, value) VALUES ('nextInvoiceSeq', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        ).run(String(seqNum + 1));

        const invInfo = db
          .prepare(
            `INSERT INTO invoices (
              invoice_number, customer_id, customer_name, customer_phone, customer_address, customer_tax_id,
              status, tax_mode, tax_inclusive, subtotal_cents, discount_cents, tax_cents,
              cgst_cents, sgst_cents, round_off_cents, total_cents, paid_cents, payment_method, notes, billed_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            invoiceNumber,
            customer ? customer.id : null,
            customer ? customer.name : String(customerName || 'Walk-in Customer').trim(),
            customer ? customer.phone || '' : String(customerPhone || '').trim(),
            customer ? customer.address || '' : String(customerAddress || '').trim(),
            customer ? customer.tax_id || '' : String(customerTaxId || '').trim(),
            status,
            taxMode,
            taxInclusive ? 1 : 0,
            totals.subtotalCents,
            totals.discountCents,
            totals.taxCents,
            totals.cgstCents,
            totals.sgstCents,
            totals.roundOffCents,
            totals.totalCents,
            appliedPaidCents,
            paymentMethodSummary,
            String(notes || '').trim(),
            billedBy || 'Counter Cashier'
          );
        const invoiceId = Number(invInfo.lastInsertRowid);

        const insertLine = db.prepare(
          `INSERT INTO invoice_items (
            invoice_id, product_id, product_name, sku, barcode, hsn_code, qty, unit,
            unit_price_cents, cost_cents, tax_rate_bps, discount_cents,
            line_subtotal_cents, line_tax_cents, line_total_cents
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        const deductStock = db.prepare(
          "UPDATE products SET stock_qty = stock_qty - ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
        );

        for (const line of totals.items) {
          insertLine.run(
            invoiceId,
            line.productId,
            line.productName,
            line.sku,
            line.barcode,
            line.hsnCode,
            line.qty,
            line.unit,
            line.unitPriceCents,
            line.costCents,
            line.taxRateBps,
            line.discountCents,
            line.lineSubtotalCents,
            line.lineTaxCents,
            line.lineTotalCents
          );
          deductStock.run(line.qty, line.productId);
        }

        let remainingToRecord = appliedPaidCents;
        const insertPayment = db.prepare(
          'INSERT INTO payments (invoice_id, customer_id, amount_cents, method, reference, screenshot_data) VALUES (?, ?, ?, ?, ?, ?)'
        );
        for (const p of validPayments) {
          if (remainingToRecord <= 0) break;
          const recordAmt = Math.min(p.amountCents, remainingToRecord);
          insertPayment.run(
            invoiceId,
            customer ? customer.id : null,
            recordAmt,
            p.method,
            p.reference,
            p.screenshotData || ''
          );
          remainingToRecord -= recordAmt;
        }

        if (customer && dueCents > 0) {
          db.prepare(
            'UPDATE customers SET credit_balance_cents = credit_balance_cents + ? WHERE id = ?'
          ).run(dueCents, customer.id);
        }

        if (heldBillId) {
          db.prepare('DELETE FROM held_bills WHERE id = ?').run(Number(heldBillId));
        }

        const fullInvoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
        const savedItems = db
          .prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC')
          .all(invoiceId);
        const savedPayments = db
          .prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY id ASC')
          .all(invoiceId);
        const updatedCustomer = customer
          ? db.prepare('SELECT * FROM customers WHERE id = ?').get(customer.id)
          : null;

        return {
          ...fullInvoice,
          items: savedItems,
          payments: savedPayments,
          creditNotes: [],
          tenderedCents,
          changeCents,
          pendingAmountCents: dueCents,
          customerTotalPendingCents: updatedCustomer ? updatedCustomer.credit_balance_cents : 0,
        };
      });
    },

    async collectInvoicePayment(id, { amountCents, method, reference, screenshotData }) {
      return runTransaction(db, () => {
        const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
        if (!inv) {
          const err = new Error('Invoice not found');
          err.statusCode = 404;
          throw err;
        }
        if (inv.status === 'VOID') {
          const err = new Error('Cannot collect payment on a voided invoice');
          err.statusCode = 400;
          throw err;
        }
        const due = Math.max(0, inv.total_cents - inv.paid_cents);
        if (due === 0) {
          const err = new Error('Invoice is already fully paid');
          err.statusCode = 400;
          throw err;
        }

        const applied = Math.min(amountCents, due);
        const nextPaid = inv.paid_cents + applied;
        const nextStatus = nextPaid >= inv.total_cents ? 'PAID' : 'PARTIAL';

        db.prepare('UPDATE invoices SET paid_cents = ?, status = ? WHERE id = ?').run(
          nextPaid,
          nextStatus,
          id
        );
        db.prepare(
          'INSERT INTO payments (invoice_id, customer_id, amount_cents, method, reference, screenshot_data) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(id, inv.customer_id, applied, method, reference, screenshotData);

        if (inv.customer_id) {
          db.prepare(
            'UPDATE customers SET credit_balance_cents = MAX(0, credit_balance_cents - ?) WHERE id = ?'
          ).run(applied, inv.customer_id);
        }

        return {
          invoice: db.prepare('SELECT * FROM invoices WHERE id = ?').get(id),
          appliedCents: applied,
          changeCents: Math.max(0, amountCents - due),
        };
      });
    },

    async processInvoiceReturn(id, { items, reason, restockItems }) {
      return runTransaction(db, () => {
        const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
        if (!inv) {
          const err = new Error('Invoice not found');
          err.statusCode = 404;
          throw err;
        }
        if (inv.status === 'VOID') {
          const err = new Error('Invoice is already voided / fully returned');
          err.statusCode = 400;
          throw err;
        }

        const invItems = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(id);
        const itemMap = new Map(invItems.map((it) => [it.id, it]));

        const prevCNs = db.prepare('SELECT items_json FROM credit_notes WHERE invoice_id = ?').all(id);
        const returnedQtyByLine = new Map();
        for (const cn of prevCNs) {
          for (const ret of JSON.parse(cn.items_json)) {
            returnedQtyByLine.set(
              ret.invoiceItemId,
              (returnedQtyByLine.get(ret.invoiceItemId) || 0) + Number(ret.qty)
            );
          }
        }

        let totalRefundCents = 0;
        const returnDetails = [];

        for (const r of items) {
          const line = itemMap.get(Number(r.invoiceItemId));
          if (!line) {
            const err = new Error(`Invoice item #${r.invoiceItemId} not found`);
            err.statusCode = 400;
            throw err;
          }
          const alreadyReturned = returnedQtyByLine.get(line.id) || 0;
          const remainingQty = line.qty - alreadyReturned;
          const reqQty = Number(r.qty);
          if (!Number.isFinite(reqQty) || reqQty <= 0 || reqQty > remainingQty + 1e-6) {
            const err = new Error(
              `Cannot return ${reqQty} of "${line.product_name}" (max returnable: ${remainingQty})`
            );
            err.statusCode = 400;
            throw err;
          }

          const lineRefund = Math.round((line.line_total_cents * reqQty) / line.qty);
          totalRefundCents += lineRefund;
          returnedQtyByLine.set(line.id, alreadyReturned + reqQty);

          returnDetails.push({
            invoiceItemId: line.id,
            productId: line.product_id,
            productName: line.product_name,
            qty: reqQty,
            refundCents: lineRefund,
          });

          if (restockItems && line.product_id) {
            db.prepare(
              "UPDATE products SET stock_qty = stock_qty + ?, updated_at = datetime('now', 'localtime') WHERE id = ?"
            ).run(reqQty, line.product_id);
          }
        }

        const settings = getSettingsMap(db);
        const cnSeq = parseInt(settings.nextCreditNoteSeq || '101', 10);
        const cnNumber = `CN-${cnSeq}`;
        db.prepare(
          "INSERT INTO settings (key, value) VALUES ('nextCreditNoteSeq', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        ).run(String(cnSeq + 1));

        const cnInfo = db
          .prepare(
            `INSERT INTO credit_notes (credit_note_number, invoice_id, reason, refund_cents, restock_items, items_json)
             VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(cnNumber, id, reason, totalRefundCents, restockItems ? 1 : 0, JSON.stringify(returnDetails));

        const currentDue = Math.max(0, inv.total_cents - inv.paid_cents);
        const dueReduced = Math.min(currentDue, totalRefundCents);
        if (inv.customer_id && dueReduced > 0) {
          db.prepare(
            'UPDATE customers SET credit_balance_cents = MAX(0, credit_balance_cents - ?) WHERE id = ?'
          ).run(dueReduced, inv.customer_id);
        }

        const allReturned = invItems.every(
          (line) => (returnedQtyByLine.get(line.id) || 0) >= line.qty - 1e-6
        );
        if (allReturned) {
          db.prepare("UPDATE invoices SET status = 'VOID' WHERE id = ?").run(id);
        }

        return db.prepare('SELECT * FROM credit_notes WHERE id = ?').get(Number(cnInfo.lastInsertRowid));
      });
    },

    async listPayments({ q = '', method = '', from = '', to = '', limit = 200 } = {}) {
      const conditions = [];
      const params = [];
      if (q && String(q).trim()) {
        const term = `%${String(q).trim()}%`;
        conditions.push('(i.invoice_number LIKE ? OR i.customer_name LIKE ? OR p.reference LIKE ?)');
        params.push(term, term, term);
      }
      if (method && method !== 'ALL') {
        conditions.push('p.method = ?');
        params.push(String(method).toUpperCase());
      }
      if (from) {
        conditions.push('date(p.created_at) >= date(?)');
        params.push(String(from));
      }
      if (to) {
        conditions.push('date(p.created_at) <= date(?)');
        params.push(String(to));
      }
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      return db
        .prepare(
          `SELECT p.*, i.invoice_number, i.customer_name, i.customer_phone
           FROM payments p
           JOIN invoices i ON i.id = p.invoice_id
           ${whereClause}
           ORDER BY p.id DESC
           LIMIT ?`
        )
        .all(...params, limit);
    },

    async listExpenses({ q = '', category = '', from = '', to = '' } = {}) {
      const conditions = [];
      const params = [];
      if (q && String(q).trim()) {
        const term = `%${String(q).trim()}%`;
        conditions.push('(title LIKE ? OR notes LIKE ?)');
        params.push(term, term);
      }
      if (category && category !== 'ALL') {
        conditions.push('category = ?');
        params.push(String(category));
      }
      if (from) {
        conditions.push('date(expense_date) >= date(?)');
        params.push(String(from));
      }
      if (to) {
        conditions.push('date(expense_date) <= date(?)');
        params.push(String(to));
      }
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const expenses = db
        .prepare(`SELECT * FROM expenses ${whereClause} ORDER BY expense_date DESC, id DESC`)
        .all(...params);
      const totalCents = expenses.reduce((sum, r) => sum + r.amount_cents, 0);
      return { expenses, totalCents };
    },

    async createExpense(payload) {
      const info = db
        .prepare(
          `INSERT INTO expenses (title, category, amount_cents, payment_method, expense_date, notes, recorded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          payload.title,
          payload.category,
          payload.amount_cents,
          payload.payment_method,
          payload.expense_date,
          payload.notes,
          payload.recorded_by
        );
      return db.prepare('SELECT * FROM expenses WHERE id = ?').get(Number(info.lastInsertRowid));
    },

    async getExpenseById(id) {
      return db.prepare('SELECT * FROM expenses WHERE id = ?').get(id) || null;
    },

    async updateExpense(id, payload) {
      db.prepare(
        `UPDATE expenses
         SET title = ?, category = ?, amount_cents = ?, payment_method = ?, expense_date = ?, notes = ?
         WHERE id = ?`
      ).run(
        payload.title,
        payload.category,
        payload.amount_cents,
        payload.payment_method,
        payload.expense_date,
        payload.notes,
        id
      );
      return db.prepare('SELECT * FROM expenses WHERE id = ?').get(id);
    },

    async deleteExpense(id) {
      return db.prepare('DELETE FROM expenses WHERE id = ?').run(id).changes > 0;
    },

    async getReportSummary({ from, to }) {
      const todaySummary = db
        .prepare(
          `SELECT
             COUNT(*) AS invoice_count,
             COALESCE(SUM(total_cents), 0) AS sales_cents,
             COALESCE(SUM(tax_cents), 0) AS tax_cents,
             COALESCE(SUM(paid_cents), 0) AS collected_cents
           FROM invoices
           WHERE status != 'VOID' AND date(created_at) = date('now', 'localtime')`
        )
        .get();

      const todayExpenses = db
        .prepare(
          `SELECT COALESCE(SUM(amount_cents), 0) AS expenses_cents
           FROM expenses
           WHERE date(expense_date) = date('now', 'localtime')`
        )
        .get();

      const rangeSummary = db
        .prepare(
          `SELECT
             COUNT(*) AS invoice_count,
             COALESCE(SUM(subtotal_cents), 0) AS subtotal_cents,
             COALESCE(SUM(discount_cents), 0) AS discount_cents,
             COALESCE(SUM(tax_cents), 0) AS tax_cents,
             COALESCE(SUM(cgst_cents), 0) AS cgst_cents,
             COALESCE(SUM(sgst_cents), 0) AS sgst_cents,
             COALESCE(SUM(total_cents), 0) AS sales_cents,
             COALESCE(SUM(paid_cents), 0) AS collected_cents
           FROM invoices
           WHERE status != 'VOID' AND date(created_at) BETWEEN date(?) AND date(?)`
        )
        .get(from, to);

      const rangeExpenses = db
        .prepare(
          `SELECT COALESCE(SUM(amount_cents), 0) AS expenses_cents
           FROM expenses
           WHERE date(expense_date) BETWEEN date(?) AND date(?)`
        )
        .get(from, to);

      const profitRow = db
        .prepare(
          `SELECT
             COALESCE(SUM(ii.line_subtotal_cents), 0) AS net_revenue_cents,
             COALESCE(SUM(ROUND(ii.qty * ii.cost_cents)), 0) AS total_cost_cents
           FROM invoice_items ii
           JOIN invoices i ON i.id = ii.invoice_id
           WHERE i.status != 'VOID' AND date(i.created_at) BETWEEN date(?) AND date(?)`
        )
        .get(from, to);

      const paymentBreakdown = db
        .prepare(
          `SELECT method, COALESCE(SUM(amount_cents), 0) AS amount_cents, COUNT(*) AS tx_count
           FROM payments
           WHERE date(created_at) BETWEEN date(?) AND date(?)
           GROUP BY method
           ORDER BY amount_cents DESC`
        )
        .all(from, to);

      const topProducts = db
        .prepare(
          `SELECT
             ii.product_name,
             ii.sku,
             SUM(ii.qty) AS qty_sold,
             SUM(ii.line_total_cents) AS revenue_cents
           FROM invoice_items ii
           JOIN invoices i ON i.id = ii.invoice_id
           WHERE i.status != 'VOID' AND date(i.created_at) BETWEEN date(?) AND date(?)
           GROUP BY ii.product_id, ii.product_name, ii.sku
           ORDER BY revenue_cents DESC
           LIMIT 10`
        )
        .all(from, to);

      const dailyTrend = db
        .prepare(
          `SELECT
             date(created_at) AS day,
             COUNT(*) AS invoice_count,
             COALESCE(SUM(total_cents), 0) AS sales_cents
           FROM invoices
           WHERE status != 'VOID' AND date(created_at) BETWEEN date(?) AND date(?)
           GROUP BY date(created_at)
           ORDER BY day ASC`
        )
        .all(from, to);

      const lowStockProducts = db
        .prepare(
          'SELECT * FROM products WHERE is_active = 1 AND stock_qty <= low_stock_threshold ORDER BY stock_qty ASC'
        )
        .all();

      const dueCustomers = db
        .prepare(
          'SELECT * FROM customers WHERE credit_balance_cents > 0 ORDER BY credit_balance_cents DESC'
        )
        .all();

      const grossProfitCents = profitRow.net_revenue_cents - profitRow.total_cost_cents;

      return {
        from,
        to,
        today: {
          ...todaySummary,
          expenses_cents: todayExpenses.expenses_cents,
        },
        range: {
          ...rangeSummary,
          estimated_profit_cents: grossProfitCents,
          expenses_cents: rangeExpenses.expenses_cents,
          net_profit_cents: grossProfitCents - rangeExpenses.expenses_cents,
        },
        paymentBreakdown,
        topProducts,
        dailyTrend,
        lowStockProducts,
        dueCustomers,
      };
    },

    async exportJsonDump() {
      return {
        exportedAt: new Date().toISOString(),
        provider: 'sqlite',
        settings: getSettingsMap(db),
        products: db.prepare('SELECT * FROM products').all(),
        customers: db.prepare('SELECT * FROM customers').all(),
        invoices: db.prepare('SELECT * FROM invoices').all(),
        invoice_items: db.prepare('SELECT * FROM invoice_items').all(),
        payments: db.prepare('SELECT * FROM payments').all(),
        credit_notes: db.prepare('SELECT * FROM credit_notes').all(),
        expenses: db.prepare('SELECT * FROM expenses').all(),
      };
    },
  };
}
