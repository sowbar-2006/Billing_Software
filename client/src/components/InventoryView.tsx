import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  AlertTriangle,
  PackagePlus,
  X,
} from 'lucide-react';
import type { Product, Settings } from '../types';
import { api, formatMoney, formatTaxRate, parseMajorToCents } from '../api';

interface Props {
  settings: Settings;
  products: Product[];
  isAdmin: boolean;
  initialLowStock?: boolean;
  onDataChanged: () => Promise<void>;
}

const emptyForm = {
  sku: '',
  barcode: '',
  name: '',
  category: 'Groceries',
  hsn_code: '',
  unit: 'pcs',
  costMajor: '',
  priceMajor: '',
  taxPct: '5',
  stockQty: '10',
  lowStockThreshold: '5',
};

export function InventoryView({
  settings,
  products,
  isAdmin,
  initialLowStock = false,
  onDataChanged,
}: Props) {
  const sym = settings.currencySymbol || '₹';
  const [search, setSearch] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(initialLowStock);

  useEffect(() => {
    setOnlyLowStock(initialLowStock);
  }, [initialLowStock]);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [errorMsg, setErrorMsg] = useState('');

  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [restockDelta, setRestockDelta] = useState('10');

  const lowStockCount = useMemo(
    () => products.filter((p) => p.stock_qty <= p.low_stock_threshold).length,
    [products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (onlyLowStock && p.stock_qty > p.low_stock_threshold) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [products, search, onlyLowStock]);

  const openAdd = () => {
    setEditingProduct(null);
    setForm(emptyForm);
    setErrorMsg('');
    setShowForm(true);
  };

  const openEdit = (p: Product) => {
    setEditingProduct(p);
    setForm({
      sku: p.sku,
      barcode: p.barcode || '',
      name: p.name,
      category: p.category,
      hsn_code: p.hsn_code || '',
      unit: p.unit,
      costMajor: (p.cost_cents / 100).toFixed(2),
      priceMajor: (p.price_cents / 100).toFixed(2),
      taxPct: String(p.tax_rate_bps / 100),
      stockQty: String(p.stock_qty),
      lowStockThreshold: String(p.low_stock_threshold),
    });
    setErrorMsg('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const payload = {
      sku: form.sku.trim() || undefined,
      barcode: form.barcode.trim() || null,
      name: form.name.trim(),
      category: form.category.trim() || 'General',
      hsn_code: form.hsn_code.trim(),
      unit: form.unit.trim() || 'pcs',
      cost_cents: parseMajorToCents(form.costMajor),
      price_cents: parseMajorToCents(form.priceMajor),
      tax_rate_bps: Math.round((Number(form.taxPct) || 0) * 100),
      stock_qty: Number(form.stockQty) || 0,
      low_stock_threshold: Number(form.lowStockThreshold) || 5,
    };

    try {
      if (editingProduct) {
        await api.put(`/api/products/${editingProduct.id}`, payload);
      } else {
        await api.post('/api/products', payload);
      }
      setShowForm(false);
      await onDataChanged();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    try {
      await api.patch(`/api/products/${restockTarget.id}/stock`, {
        delta: Number(restockDelta),
      });
      setRestockTarget(null);
      await onDataChanged();
    } catch (err) {
      alert((err as Error).message);
    }
  };

  const handleDelete = async (p: Product) => {
    if (!confirm(`Archive "${p.name}" from active catalog?`)) return;
    await api.delete(`/api/products/${p.id}`);
    await onDataChanged();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item name, barcode, SKU, or category..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyLowStock((v) => !v)}
            className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              onlyLowStock
                ? 'border-amber-500 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Low Stock ({lowStockCount})
          </button>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openAdd}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">SKU / Barcode</th>
                <th className="px-4 py-3">Category</th>
                {isAdmin && <th className="px-4 py-3 text-right">Cost</th>}
                <th className="px-4 py-3 text-right">Selling Price</th>
                <th className="px-4 py-3 text-right">GST %</th>
                <th className="px-4 py-3 text-right">Stock</th>
                {isAdmin && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => {
                const isLow = p.stock_qty <= p.low_stock_threshold;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      {p.hsn_code && (
                        <div className="text-xs text-slate-400">HSN: {p.hsn_code}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      <div>{p.sku}</div>
                      {p.barcode && <div className="text-slate-400">{p.barcode}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-600">{p.category}</td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right text-slate-600">
                        {formatMoney(p.cost_cents, sym)}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right font-bold text-slate-900">
                      {formatMoney(p.price_cents, sym)}
                    </td>
                    <td className="px-4 py-3 text-right text-xs text-slate-600">
                      {formatTaxRate(p.tax_rate_bps)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          p.stock_qty <= 0
                            ? 'bg-rose-100 text-rose-700'
                            : isLow
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {p.stock_qty} {p.unit}
                      </span>
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setRestockTarget(p);
                              setRestockDelta('10');
                            }}
                            className="rounded-lg border border-emerald-200 bg-emerald-50 p-1.5 text-emerald-700 hover:bg-emerald-100"
                            title="Add / Adjust Stock"
                          >
                            <PackagePlus className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Edit"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="rounded-lg border border-slate-200 p-1.5 text-rose-500 hover:bg-rose-50"
                            title="Archive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-bold text-slate-900">
                {editingProduct ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {errorMsg && (
              <div className="rounded-lg bg-rose-50 p-2.5 text-xs font-medium text-rose-700">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-600">Product Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Barcode</label>
                <input
                  type="text"
                  value={form.barcode}
                  onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                  placeholder="Scan or type barcode"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">SKU (auto if empty)</label>
                <input
                  type="text"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Category</label>
                <input
                  type="text"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Unit</label>
                  <input
                    type="text"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    placeholder="pcs / kg"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">HSN Code</label>
                  <input
                    type="text"
                    value={form.hsn_code}
                    onChange={(e) => setForm({ ...form, hsn_code: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Cost Price ({sym})</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={form.costMajor}
                  onChange={(e) => setForm({ ...form, costMajor: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Selling Price ({sym}) *</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={form.priceMajor}
                  onChange={(e) => setForm({ ...form, priceMajor: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">GST Rate (%)</label>
                <select
                  value={form.taxPct}
                  onChange={(e) => setForm({ ...form, taxPct: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="0">0% (Exempt)</option>
                  <option value="5">5% GST</option>
                  <option value="18">18% GST</option>
                  <option value="40">40% GST</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Stock Qty</label>
                  <input
                    type="number"
                    step="any"
                    value={form.stockQty}
                    onChange={(e) => setForm({ ...form, stockQty: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600">Low Alert</label>
                  <input
                    type="number"
                    step="any"
                    value={form.lowStockThreshold}
                    onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              {editingProduct ? 'Save Changes' : 'Create Product'}
            </button>
          </form>
        </div>
      )}

      {/* Quick Stock Restock Modal */}
      {restockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleRestock}
            className="w-full max-w-xs rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Adjust Stock</h3>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              <span className="font-semibold text-slate-900">{restockTarget.name}</span>
              <br />
              Current stock: {restockTarget.stock_qty} {restockTarget.unit}
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Quantity to Add (use negative to subtract)
              </label>
              <input
                type="number"
                step="any"
                required
                autoFocus
                value={restockDelta}
                onChange={(e) => setRestockDelta(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-base font-bold"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              Update Stock
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
