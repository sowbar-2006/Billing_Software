import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SETTINGS, hashPassword, verifyPassword } from './defaults.js';

export { DEFAULT_SETTINGS, hashPassword, verifyPassword };

export function initDb(dbPath) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('ADMIN', 'CASHIER')),
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT UNIQUE NOT NULL,
      barcode TEXT UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      hsn_code TEXT DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'pcs',
      cost_cents INTEGER NOT NULL DEFAULT 0,
      price_cents INTEGER NOT NULL,
      tax_rate_bps INTEGER NOT NULL DEFAULT 0,
      stock_qty REAL NOT NULL DEFAULT 0,
      low_stock_threshold REAL NOT NULL DEFAULT 5,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
    CREATE INDEX IF NOT EXISTS idx_products_name ON products(name);

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT UNIQUE,
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      tax_id TEXT DEFAULT '',
      credit_balance_cents INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS held_bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      items_json TEXT NOT NULL,
      discount_type TEXT NOT NULL DEFAULT 'NONE',
      discount_value REAL NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT UNIQUE NOT NULL,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
      customer_phone TEXT DEFAULT '',
      customer_address TEXT DEFAULT '',
      customer_tax_id TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'PAID', -- PAID | PARTIAL | UNPAID | VOID
      tax_mode TEXT NOT NULL DEFAULT 'GST',
      tax_inclusive INTEGER NOT NULL DEFAULT 1,
      subtotal_cents INTEGER NOT NULL,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      tax_cents INTEGER NOT NULL DEFAULT 0,
      cgst_cents INTEGER NOT NULL DEFAULT 0,
      sgst_cents INTEGER NOT NULL DEFAULT 0,
      round_off_cents INTEGER NOT NULL DEFAULT 0,
      total_cents INTEGER NOT NULL,
      paid_cents INTEGER NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'CASH',
      notes TEXT DEFAULT '',
      billed_by TEXT DEFAULT 'Admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_invoices_created_at ON invoices(created_at);
    CREATE INDEX IF NOT EXISTS idx_invoices_customer_id ON invoices(customer_id);

    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_name TEXT NOT NULL,
      sku TEXT DEFAULT '',
      barcode TEXT DEFAULT '',
      hsn_code TEXT DEFAULT '',
      qty REAL NOT NULL,
      unit TEXT NOT NULL DEFAULT 'pcs',
      unit_price_cents INTEGER NOT NULL,
      cost_cents INTEGER NOT NULL DEFAULT 0,
      tax_rate_bps INTEGER NOT NULL DEFAULT 0,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      line_subtotal_cents INTEGER NOT NULL,
      line_tax_cents INTEGER NOT NULL,
      line_total_cents INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      amount_cents INTEGER NOT NULL,
      method TEXT NOT NULL, -- CASH | UPI | CARD | BANK
      reference TEXT DEFAULT '',
      screenshot_data TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS credit_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      credit_note_number TEXT UNIQUE NOT NULL,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      reason TEXT NOT NULL DEFAULT 'Customer Return',
      refund_cents INTEGER NOT NULL,
      restock_items INTEGER NOT NULL DEFAULT 1,
      items_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'General',
      amount_cents INTEGER NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'CASH',
      expense_date TEXT NOT NULL DEFAULT (date('now', 'localtime')),
      notes TEXT DEFAULT '',
      recorded_by TEXT DEFAULT 'Admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
  `);

  // Safe migration for existing DBs created before billed_by / customer_address columns existed
  const invCols = db.prepare('PRAGMA table_info(invoices)').all();
  if (!invCols.some((c) => c.name === 'billed_by')) {
    db.exec("ALTER TABLE invoices ADD COLUMN billed_by TEXT DEFAULT 'Admin'");
  }
  if (!invCols.some((c) => c.name === 'customer_address')) {
    db.exec("ALTER TABLE invoices ADD COLUMN customer_address TEXT DEFAULT ''");
  }
  const payCols = db.prepare('PRAGMA table_info(payments)').all();
  if (!payCols.some((c) => c.name === 'screenshot_data')) {
    db.exec("ALTER TABLE payments ADD COLUMN screenshot_data TEXT DEFAULT ''");
  }

  // Migrate legacy 12% and 28% GST slabs to 5% / 18% / 40% slabs
  db.exec(`
    UPDATE products SET tax_rate_bps = 1800 WHERE tax_rate_bps = 1200 AND category = 'Snacks';
    UPDATE products SET tax_rate_bps = 500 WHERE tax_rate_bps = 1200;
    UPDATE products SET tax_rate_bps = 4000 WHERE tax_rate_bps = 2800;
  `);

  seedInitialData(db);

  // Ensure a 40% GST sample item exists for slab completeness if not already present
  db.prepare(`
    INSERT OR IGNORE INTO products (sku, barcode, name, category, hsn_code, unit, cost_cents, price_cents, tax_rate_bps, stock_qty, low_stock_threshold)
    VALUES ('BEV-003', '8901013', 'Aerated Energy Drink 250ml', 'Beverages', '2202', 'can', 9500, 12500, 4000, 24, 6)
  `).run();

  return db;
}

export function runTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors if connection already rolled back
    }
    throw err;
  }
}

export function getSettingsMap(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

function seedInitialData(db) {
  const settingsCount = db.prepare('SELECT COUNT(*) AS cnt FROM settings').get().cnt;
  if (settingsCount === 0) {
    const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
      insertSetting.run(k, String(v));
    }
  }

  const usersCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (usersCount === 0) {
    const insertUser = db.prepare(
      'INSERT INTO users (username, full_name, role, password_hash) VALUES (?, ?, ?, ?)'
    );
    insertUser.run('cashier', 'Counter Cashier', 'CASHIER', hashPassword('cashier123'));
  }

  const productCount = db.prepare('SELECT COUNT(*) AS cnt FROM products').get().cnt;
  if (productCount === 0) {
    // Seed products using 0%, 5%, 18%, 40% GST slabs
    const sampleProducts = [
      { sku: 'GRC-001', barcode: '8901001', name: 'Aashirvaad Whole Wheat Atta 5kg', category: 'Groceries', hsn_code: '1101', unit: 'bag', cost_cents: 23500, price_cents: 27500, tax_rate_bps: 500, stock_qty: 28, low_stock_threshold: 6 },
      { sku: 'GRC-002', barcode: '8901002', name: 'Fortune Sunlite Refined Oil 1L', category: 'Groceries', hsn_code: '1512', unit: 'btl', cost_cents: 12800, price_cents: 15500, tax_rate_bps: 500, stock_qty: 42, low_stock_threshold: 10 },
      { sku: 'DRY-001', barcode: '8901003', name: 'Amul Taaza Toned Milk 1L', category: 'Dairy', hsn_code: '0401', unit: 'pack', cost_cents: 6400, price_cents: 7200, tax_rate_bps: 0, stock_qty: 35, low_stock_threshold: 12 },
      { sku: 'DRY-002', barcode: '8901004', name: 'Amul Butter Pasteurised 500g', category: 'Dairy', hsn_code: '0405', unit: 'pack', cost_cents: 24500, price_cents: 28500, tax_rate_bps: 500, stock_qty: 14, low_stock_threshold: 5 },
      { sku: 'BEV-001', barcode: '8901005', name: 'Tata Tea Gold 500g', category: 'Beverages', hsn_code: '0902', unit: 'pack', cost_cents: 24000, price_cents: 29500, tax_rate_bps: 500, stock_qty: 19, low_stock_threshold: 5 },
      { sku: 'BEV-002', barcode: '8901006', name: 'Nescafe Classic Coffee Jar 90g', category: 'Beverages', hsn_code: '2101', unit: 'jar', cost_cents: 27000, price_cents: 33000, tax_rate_bps: 1800, stock_qty: 4, low_stock_threshold: 6 },
      { sku: 'BEV-003', barcode: '8901013', name: 'Aerated Energy Drink 250ml', category: 'Beverages', hsn_code: '2202', unit: 'can', cost_cents: 9500, price_cents: 12500, tax_rate_bps: 4000, stock_qty: 24, low_stock_threshold: 6 },
      { sku: 'SNK-001', barcode: '8901007', name: 'Britannia Good Day Cashew 200g', category: 'Snacks', hsn_code: '1905', unit: 'pack', cost_cents: 3200, price_cents: 4000, tax_rate_bps: 1800, stock_qty: 60, low_stock_threshold: 15 },
      { sku: 'SNK-002', barcode: '8901008', name: 'Lay’s Classic Salted 90g', category: 'Snacks', hsn_code: '2005', unit: 'pack', cost_cents: 4000, price_cents: 5000, tax_rate_bps: 500, stock_qty: 3, low_stock_threshold: 10 },
      { sku: 'HOM-001', barcode: '8901009', name: 'Surf Excel Matic Liquid 1L', category: 'Household', hsn_code: '3402', unit: 'btl', cost_cents: 18500, price_cents: 23000, tax_rate_bps: 1800, stock_qty: 16, low_stock_threshold: 5 },
      { sku: 'HOM-002', barcode: '8901010', name: 'Vim Dishwash Gel Lemon 750ml', category: 'Household', hsn_code: '3402', unit: 'btl', cost_cents: 13500, price_cents: 16500, tax_rate_bps: 1800, stock_qty: 22, low_stock_threshold: 6 },
      { sku: 'PER-001', barcode: '8901011', name: 'Colgate Strong Teeth 200g', category: 'Personal Care', hsn_code: '3306', unit: 'box', cost_cents: 9500, price_cents: 12000, tax_rate_bps: 1800, stock_qty: 25, low_stock_threshold: 8 },
      { sku: 'GRC-003', barcode: '8901012', name: 'India Gate Basmati Rice Classic 1kg', category: 'Groceries', hsn_code: '1006', unit: 'kg', cost_cents: 14500, price_cents: 18000, tax_rate_bps: 0, stock_qty: 32, low_stock_threshold: 8 },
    ];

    const insertProduct = db.prepare(`
      INSERT INTO products (sku, barcode, name, category, hsn_code, unit, cost_cents, price_cents, tax_rate_bps, stock_qty, low_stock_threshold)
      VALUES (@sku, @barcode, @name, @category, @hsn_code, @unit, @cost_cents, @price_cents, @tax_rate_bps, @stock_qty, @low_stock_threshold)
    `);
    for (const p of sampleProducts) {
      insertProduct.run(p);
    }
  }

  const customerCount = db.prepare('SELECT COUNT(*) AS cnt FROM customers').get().cnt;
  if (customerCount === 0) {
    const insertCustomer = db.prepare(`
      INSERT INTO customers (name, phone, email, address, tax_id, credit_balance_cents)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertCustomer.run('Ramesh Verma', '9876500101', 'ramesh@example.com', '12 MG Road, Sector 2', '', 0);
    insertCustomer.run('Priya Nair', '9876500202', 'priya.nair@example.com', '88 Park View Apt', '29PQRST5678G1Z2', 0);
    insertCustomer.run('Anil Kirana Reseller', '9876500303', '', 'Main Bazaar Lane 3', '', 0);
  }
}
