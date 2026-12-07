import { useEffect, useState } from 'react';
import {
  ShoppingCart,
  IndianRupee,
  Receipt,
  AlertTriangle,
  Users,
  Wallet,
  ArrowRight,
  Package,
} from 'lucide-react';
import type { Customer, Product, ReportSummary, Settings } from '../types';
import { api, formatMoney } from '../api';

interface Props {
  settings: Settings;
  products: Product[];
  customers: Customer[];
  onNavigate: (view: string) => void;
}

export function HomeView({ settings, products, customers, onNavigate }: Props) {
  const sym = settings.currencySymbol || '₹';
  const [summary, setSummary] = useState<ReportSummary | null>(null);

  useEffect(() => {
    api.get<ReportSummary>('/api/reports/summary').then(setSummary).catch(() => {});
  }, []);

  const lowStock = products.filter((p) => p.stock_qty <= p.low_stock_threshold);
  const dueCustomers = customers.filter((c) => c.credit_balance_cents > 0);
  const totalDueCents = dueCustomers.reduce((s, c) => s + c.credit_balance_cents, 0);

  return (
    <div className="space-y-5">
      {/* Welcome Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#1b1e36] p-6 text-white shadow-sm">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            <span>Cashier Counter</span>
            <span>•</span>
            <span>{settings.taxInclusive !== 'false' ? 'Inclusive GST Default' : 'Exclusive GST Default'}</span>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold">
            Welcome to {settings.shopName}
          </h1>
          <p className="mt-0.5 text-sm text-slate-300">
            {settings.shopName} — {products.length} active products • {customers.length} customers
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('sales:pos')}
          className="flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-white shadow-md transition hover:bg-emerald-600"
        >
          <ShoppingCart className="h-5 w-5" />
          Open POS Billing Counter
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Today&apos;s Sales</span>
            <IndianRupee className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {summary ? formatMoney(summary.today.sales_cents, sym) : '...'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {summary ? `${summary.today.invoice_count} bills generated today` : 'Loading'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Today&apos;s Expenses</span>
            <Wallet className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {summary ? formatMoney(summary.today.expenses_cents, sym) : '...'}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('expenses:list')}
            className="mt-1 text-xs font-semibold text-emerald-700 hover:underline"
          >
            View or add expenses →
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Pending Customer Dues</span>
            <Users className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-rose-600">
            {formatMoney(totalDueCents, sym)}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('payments:dues')}
            className="mt-1 text-xs font-semibold text-emerald-700 hover:underline"
          >
            {dueCustomers.length} customers with due →
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Low Stock Alerts</span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-amber-700">{lowStock.length}</div>
          <button
            type="button"
            onClick={() => onNavigate('catalog:low')}
            className="mt-1 text-xs font-semibold text-emerald-700 hover:underline"
          >
            Inspect low stock items →
          </button>
        </div>
      </div>

      {/* Quick Shortcuts + Watchlists */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Quick Actions</h2>
          <div className="grid grid-cols-2 gap-2.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => onNavigate('sales:pos')}
              className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 hover:border-emerald-500 hover:bg-emerald-50/40"
            >
              <ShoppingCart className="h-4 w-4 text-emerald-600" />
              New Bill (POS)
            </button>
            <button
              type="button"
              onClick={() => onNavigate('sales:invoices')}
              className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 hover:border-emerald-500 hover:bg-emerald-50/40"
            >
              <Receipt className="h-4 w-4 text-blue-600" />
              Bills & Returns
            </button>
            <button
              type="button"
              onClick={() => onNavigate('catalog:all')}
              className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 hover:border-emerald-500 hover:bg-emerald-50/40"
            >
              <Package className="h-4 w-4 text-indigo-600" />
              Product Catalog
            </button>
            <button
              type="button"
              onClick={() => onNavigate('expenses:add')}
              className="flex items-center gap-2 rounded-xl border border-slate-200 p-3 hover:border-emerald-500 hover:bg-emerald-50/40"
            >
              <Wallet className="h-4 w-4 text-rose-600" />
              Record Expense
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Low Stock Watchlist ({lowStock.length})
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('catalog:low')}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              View All
            </button>
          </div>
          <div className="mt-3 space-y-2">
            {lowStock.length === 0 ? (
              <p className="text-xs text-slate-500">All catalog products are well-stocked.</p>
            ) : (
              lowStock.slice(0, 5).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900">{p.name}</span>
                    <span className="ml-2 text-slate-400">({p.sku})</span>
                  </div>
                  <span className="font-bold text-rose-600">
                    {p.stock_qty} {p.unit} left
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
