import { useEffect, useState } from 'react';
import {
  TrendingUp,
  Receipt,
  AlertTriangle,
  Download,
  IndianRupee,
  Wallet,
} from 'lucide-react';
import type { ReportSummary, Settings } from '../types';
import { api, formatMoney } from '../api';

interface Props {
  settings: Settings;
}

export function ReportsView({ settings }: Props) {
  const sym = settings.currencySymbol || '₹';
  const todayStr = new Date().toISOString().slice(0, 10);
  const thirtyAgo = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);

  const [from, setFrom] = useState(thirtyAgo);
  const [to, setTo] = useState(todayStr);
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const loadReport = async () => {
    setLoading(true);
    try {
      const data = await api.get<ReportSummary>(
        `/api/reports/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );
      setReport(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
  }, [from, to]);

  const exportCsv = () => {
    if (!report) return;
    const rows = [
      ['Date', 'Invoices', 'Sales'],
      ...report.dailyTrend.map((d) => [d.day, String(d.invoice_count), (d.sales_cents / 100).toFixed(2)]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-report-${from}-to-${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !report) {
    return <div className="py-16 text-center text-slate-500">Loading reports...</div>;
  }
  if (!report) return null;

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">From:</span>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">To:</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Download className="h-4 w-4" />
          Export Daily CSV
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Today&apos;s Sales</span>
            <IndianRupee className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {formatMoney(report.today.sales_cents, sym)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {report.today.invoice_count} bills today
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Period Revenue</span>
            <Receipt className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {formatMoney(report.range.sales_cents, sym)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {report.range.invoice_count} invoices • Collected {formatMoney(report.range.collected_cents, sym)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Est. Net Profit</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-emerald-700">
            {formatMoney(report.range.net_profit_cents, sym)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Gross {formatMoney(report.range.estimated_profit_cents, sym)} − Expenses{' '}
            {formatMoney(report.range.expenses_cents, sym)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
            <span>Tax Collected</span>
            <Wallet className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">
            {formatMoney(report.range.tax_cents, sym)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {settings.taxMode === 'GST'
              ? `CGST ${formatMoney(report.range.cgst_cents, sym)} • SGST ${formatMoney(report.range.sgst_cents, sym)}`
              : 'Total tax collected'}
          </div>
        </div>
      </div>

      {/* Breakdown Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Payment Breakdown */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900">Payment Mode Collections</h3>
          <div className="mt-3 space-y-2.5">
            {report.paymentBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400">No payments recorded in this date range.</p>
            ) : (
              report.paymentBreakdown.map((p) => (
                <div
                  key={p.method}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <span className="font-bold text-slate-800">{p.method}</span>
                    <span className="ml-2 text-xs text-slate-500">({p.tx_count} txns)</span>
                  </div>
                  <span className="font-bold text-slate-900">
                    {formatMoney(p.amount_cents, sym)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Top Products */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900">Top Selling Products</h3>
          <div className="mt-3 space-y-2">
            {report.topProducts.length === 0 ? (
              <p className="text-xs text-slate-400">No sales in this date range yet.</p>
            ) : (
              report.topProducts.map((tp, i) => (
                <div
                  key={`${tp.sku}-${i}`}
                  className="flex items-center justify-between border-b border-slate-100 pb-2 text-sm last:border-0"
                >
                  <div className="min-w-0 flex-1 pr-2">
                    <div className="truncate font-semibold text-slate-900">{tp.product_name}</div>
                    <div className="text-xs text-slate-500">Qty sold: {tp.qty_sold}</div>
                  </div>
                  <span className="font-bold text-slate-900">
                    {formatMoney(tp.revenue_cents, sym)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Actionable Watchlists */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Low Stock Alert ({report.lowStockProducts.length})
          </h3>
          <div className="mt-3 space-y-2">
            {report.lowStockProducts.length === 0 ? (
              <p className="text-xs text-slate-500">All products have healthy stock levels.</p>
            ) : (
              report.lowStockProducts.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs shadow-2xs"
                >
                  <span className="font-semibold text-slate-900">{p.name}</span>
                  <span className="font-bold text-rose-600">
                    {p.stock_qty} {p.unit} left (min {p.low_stock_threshold})
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5">
          <h3 className="text-sm font-bold text-rose-900">
            Outstanding Customer Dues ({report.dueCustomers.length})
          </h3>
          <div className="mt-3 space-y-2">
            {report.dueCustomers.length === 0 ? (
              <p className="text-xs text-slate-500">No pending customer dues.</p>
            ) : (
              report.dueCustomers.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs shadow-2xs"
                >
                  <span className="font-semibold text-slate-900">
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </span>
                  <span className="font-bold text-rose-600">
                    {formatMoney(c.credit_balance_cents, sym)}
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
