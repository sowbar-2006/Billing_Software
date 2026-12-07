import { useEffect, useState } from 'react';
import {
  Search,
  Printer,
  RotateCcw,
  IndianRupee,
  X,
  FileCheck2,
  ImagePlus,
} from 'lucide-react';
import type { Invoice, InvoiceDetail, Settings } from '../types';
import { formatDateTime, api, formatMoney, parseMajorToCents, readImageAsDataUrl } from '../api';

interface Props {
  settings: Settings;
  onViewReceipt: (inv: InvoiceDetail) => void;
  onDataChanged: () => Promise<void>;
}

export function InvoicesView({ settings, onViewReceipt, onDataChanged }: Props) {
  const sym = settings.currencySymbol || '₹';
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const [payModalInv, setPayModalInv] = useState<Invoice | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'BANK'>('CASH');
  const [payScreenshot, setPayScreenshot] = useState('');

  const [returnModalInv, setReturnModalInv] = useState<InvoiceDetail | null>(null);
  const [returnQtys, setReturnQtys] = useState<Record<number, number>>({});
  const [returnReason, setReturnReason] = useState('Customer Return');
  const [restockItems, setRestockItems] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadInvoices = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      const data = await api.get<Invoice[]>(`/api/invoices?${params.toString()}`);
      setInvoices(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInvoices();
  }, [statusFilter]);

  const openReceipt = async (id: number) => {
    const detail = await api.get<InvoiceDetail>(`/api/invoices/${id}`);
    onViewReceipt(detail);
  };

  const openReturnModal = async (id: number) => {
    const detail = await api.get<InvoiceDetail>(`/api/invoices/${id}`);
    const returnedByLine: Record<number, number> = {};
    for (const cn of detail.creditNotes || []) {
      for (const item of cn.items) {
        returnedByLine[item.invoiceItemId] =
          (returnedByLine[item.invoiceItemId] || 0) + item.qty;
      }
    }
    const initial: Record<number, number> = {};
    for (const line of detail.items) {
      const rem = Math.max(0, line.qty - (returnedByLine[line.id] || 0));
      initial[line.id] = rem > 0 ? 0 : 0;
    }
    setReturnQtys(initial);
    setReturnReason('Customer Return');
    setRestockItems(true);
    setErrorMsg('');
    setReturnModalInv(detail);
  };

  const handleCollectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalInv) return;
    setErrorMsg('');
    try {
      await api.post(`/api/invoices/${payModalInv.id}/payments`, {
        amountCents: parseMajorToCents(payAmount),
        method: payMethod,
        screenshotData: payMethod === 'UPI' ? payScreenshot : '',
      });
      setPayModalInv(null);
      await Promise.all([loadInvoices(), onDataChanged()]);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnModalInv) return;
    setErrorMsg('');
    const items = Object.entries(returnQtys)
      .filter(([, qty]) => qty > 0)
      .map(([invoiceItemId, qty]) => ({ invoiceItemId: Number(invoiceItemId), qty }));
    if (items.length === 0) {
      setErrorMsg('Enter return quantity for at least one item');
      return;
    }
    try {
      await api.post(`/api/invoices/${returnModalInv.id}/return`, {
        items,
        reason: returnReason,
        restockItems,
      });
      setReturnModalInv(null);
      await Promise.all([loadInvoices(), onDataChanged()]);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const statusBadge = (status: Invoice['status']) => {
    const styles: Record<Invoice['status'], string> = {
      PAID: 'bg-emerald-100 text-emerald-700',
      PARTIAL: 'bg-amber-100 text-amber-800',
      UNPAID: 'bg-rose-100 text-rose-700',
      VOID: 'bg-slate-200 text-slate-600 line-through',
    };
    return (
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${styles[status]}`}>
        {status}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadInvoices();
          }}
          className="flex flex-1 min-w-[240px] gap-2"
        >
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search bill number, customer name, or phone..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
          >
            Search
          </button>
        </form>

        <div className="flex gap-1.5">
          {['ALL', 'PAID', 'PARTIAL', 'UNPAID', 'VOID'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                statusFilter === st
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Bill #</th>
                <th className="px-4 py-3">Date & Time</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Due</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    Loading bills...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-slate-400">
                    <FileCheck2 className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    No invoices found matching your filter.
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => {
                  const due = Math.max(0, inv.total_cents - inv.paid_cents);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-slate-900">{inv.invoice_number}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {formatDateTime(inv.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{inv.customer_name}</div>
                        {inv.customer_phone && (
                          <div className="text-xs text-slate-400">{inv.customer_phone}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-600">
                        {inv.payment_method}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-900">
                        {formatMoney(inv.total_cents, sym)}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-700 font-medium">
                        {formatMoney(inv.paid_cents, sym)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-rose-600">
                        {due > 0 && inv.status !== 'VOID' ? formatMoney(due, sym) : '-'}
                      </td>
                      <td className="px-4 py-3">{statusBadge(inv.status)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openReceipt(inv.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            Receipt
                          </button>
                          {due > 0 && inv.status !== 'VOID' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayModalInv(inv);
                                setPayAmount((due / 100).toFixed(2));
                                setPayMethod('CASH');
                                setPayScreenshot('');
                                setErrorMsg('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <IndianRupee className="h-3.5 w-3.5" />
                              Collect
                            </button>
                          )}
                          {inv.status !== 'VOID' && (
                            <button
                              type="button"
                              onClick={() => openReturnModal(inv.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Return
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collect Due Modal */}
      {payModalInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCollectPayment}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                Collect Payment — {payModalInv.invoice_number}
              </h3>
              <button
                type="button"
                onClick={() => setPayModalInv(null)}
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
            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Amount ({sym})
              </label>
              <input
                type="number"
                step="any"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-base font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Method</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Credit Card</option>
                <option value="BANK">Bank Transfer</option>
              </select>
            </div>
            {payMethod === 'UPI' && (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">UPI Screenshot (Optional)</span>
                  {payScreenshot ? (
                    <button
                      type="button"
                      onClick={() => setPayScreenshot('')}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  ) : (
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                      <ImagePlus className="h-3.5 w-3.5 text-emerald-600" />
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            setPayScreenshot(await readImageAsDataUrl(file));
                          } catch (err) {
                            setErrorMsg((err as Error).message);
                          }
                        }}
                      />
                    </label>
                  )}
                </div>
                {payScreenshot && (
                  <img
                    src={payScreenshot}
                    alt="UPI Screenshot"
                    className="mt-2 max-h-32 rounded-lg border border-slate-200 object-contain"
                  />
                )}
              </div>
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              Record Payment
            </button>
          </form>
        </div>
      )}

      {/* Return / Credit Note Modal */}
      {returnModalInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSubmitReturn}
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                Return / Credit Note — {returnModalInv.invoice_number}
              </h3>
              <button
                type="button"
                onClick={() => setReturnModalInv(null)}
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
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 p-3">
              {returnModalInv.items.map((line) => {
                const already = (returnModalInv.creditNotes || []).reduce((sum, cn) => {
                  const found = cn.items.find((i) => i.invoiceItemId === line.id);
                  return sum + (found ? found.qty : 0);
                }, 0);
                const maxReturn = Math.max(0, line.qty - already);
                return (
                  <div key={line.id} className="flex items-center justify-between py-2 gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {line.product_name}
                      </div>
                      <div className="text-xs text-slate-500">
                        Billed: {line.qty} • Returnable: {maxReturn} •{' '}
                        {formatMoney(line.line_total_cents, sym)}
                      </div>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={maxReturn}
                      step="any"
                      disabled={maxReturn <= 0}
                      value={returnQtys[line.id] ?? 0}
                      onChange={(e) =>
                        setReturnQtys((prev) => ({
                          ...prev,
                          [line.id]: Math.min(maxReturn, Math.max(0, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right text-sm font-bold"
                    />
                  </div>
                );
              })}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Reason</label>
              <input
                type="text"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={restockItems}
                onChange={(e) => setRestockItems(e.target.checked)}
                className="h-4 w-4 accent-emerald-600"
              />
              Add returned quantities back to inventory stock
            </label>
            <button
              type="submit"
              className="w-full rounded-xl bg-amber-600 py-2.5 text-sm font-bold text-white hover:bg-amber-700"
            >
              Issue Credit Note & Process Return
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
