import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Banknote,
  Smartphone,
  CreditCard,
  Landmark,
  IndianRupee,
  X,
  ImagePlus,
  Image as ImageIcon,
} from 'lucide-react';
import type { Customer, PaymentLedgerRow, Settings } from '../types';
import { api, formatDateTime, formatMoney, parseMajorToCents, readImageAsDataUrl } from '../api';

interface Props {
  settings: Settings;
  customers: Customer[];
  initialSubTab?: 'history' | 'dues';
  onDataChanged: () => Promise<void>;
}

const METHOD_LABELS: Record<string, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Credit Card',
  BANK: 'Bank Transfer',
};

export function PaymentsView({
  settings,
  customers,
  initialSubTab = 'history',
  onDataChanged,
}: Props) {
  const sym = settings.currencySymbol || '₹';
  const [subTab, setSubTab] = useState<'history' | 'dues'>(initialSubTab);
  const [payments, setPayments] = useState<PaymentLedgerRow[]>([]);
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const [settleTarget, setSettleTarget] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'BANK'>('CASH');
  const [payRef, setPayRef] = useState('');
  const [payScreenshot, setPayScreenshot] = useState('');
  const [previewScreenshot, setPreviewScreenshot] = useState<PaymentLedgerRow | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const loadPayments = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (methodFilter !== 'ALL') params.set('method', methodFilter);
      const rows = await api.get<PaymentLedgerRow[]>(`/api/payments?${params.toString()}`);
      setPayments(rows);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayments();
  }, [methodFilter]);

  const dueCustomers = useMemo(
    () => customers.filter((c) => c.credit_balance_cents > 0),
    [customers]
  );

  const totalCollected = useMemo(
    () => payments.reduce((sum, p) => sum + p.amount_cents, 0),
    [payments]
  );

  const handleSettleDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    setErrorMsg('');
    try {
      await api.post(`/api/customers/${settleTarget.id}/pay-due`, {
        amount_cents: parseMajorToCents(payAmount),
        method: payMethod,
        reference: payRef.trim(),
        screenshotData: payMethod === 'UPI' ? payScreenshot : '',
      });
      setSettleTarget(null);
      await Promise.all([onDataChanged(), loadPayments()]);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const methodIcon = (method: string) => {
    if (method === 'CASH') return <Banknote className="h-3.5 w-3.5 text-emerald-600" />;
    if (method === 'UPI') return <Smartphone className="h-3.5 w-3.5 text-indigo-600" />;
    if (method === 'CARD') return <CreditCard className="h-3.5 w-3.5 text-blue-600" />;
    return <Landmark className="h-3.5 w-3.5 text-amber-600" />;
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === 'history'
                ? 'bg-[#1b1e36] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Payment History
          </button>
          <button
            type="button"
            onClick={() => setSubTab('dues')}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === 'dues'
                ? 'bg-[#1b1e36] text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Collect Customer Dues ({dueCustomers.length})
          </button>
        </div>

        {subTab === 'history' && (
          <div className="text-sm font-bold text-emerald-700">
            Showing Total: {formatMoney(totalCollected, sym)}
          </div>
        )}
      </div>

      {subTab === 'history' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadPayments();
              }}
              className="flex flex-1 min-w-[240px] gap-2"
            >
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search bill #, customer, or reference..."
                  className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
              >
                Filter
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'ALL', label: 'All' },
                { id: 'CASH', label: 'Cash' },
                { id: 'UPI', label: 'UPI' },
                { id: 'CARD', label: 'Credit Card' },
                { id: 'BANK', label: 'Bank Transfer' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethodFilter(m.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    methodFilter === m.id
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date & Time</th>
                    <th className="px-4 py-3">Bill #</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Payment Method</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Screenshot</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                        Loading payments...
                      </td>
                    </tr>
                  ) : payments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                        No payment transactions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    payments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {formatDateTime(p.created_at)}
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-900">{p.invoice_number}</td>
                        <td className="px-4 py-3">{p.customer_name}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                            {methodIcon(p.method)}
                            {METHOD_LABELS[p.method] || p.method}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">
                          {p.reference || '-'}
                        </td>
                        <td className="px-4 py-3">
                          {p.screenshot_data ? (
                            <button
                              type="button"
                              onClick={() => setPreviewScreenshot(p)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                            >
                              <ImageIcon className="h-3.5 w-3.5" />
                              View
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700">
                          {formatMoney(p.amount_cents, sym)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3 text-right">Outstanding Due</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dueCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-12 text-center text-slate-400">
                      All customer dues are settled!
                    </td>
                  </tr>
                ) : (
                  dueCustomers.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">{c.name}</td>
                      <td className="px-4 py-3 text-slate-600">{c.phone || '-'}</td>
                      <td className="px-4 py-3 text-right font-bold text-rose-600">
                        {formatMoney(c.credit_balance_cents, sym)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSettleTarget(c);
                            setPayAmount((c.credit_balance_cents / 100).toFixed(2));
                            setPayMethod('CASH');
                            setPayRef('');
                            setPayScreenshot('');
                            setErrorMsg('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <IndianRupee className="h-3.5 w-3.5" />
                          Collect Payment
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {settleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSettleDue}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Collect Due — {settleTarget.name}</h3>
              <button
                type="button"
                onClick={() => setSettleTarget(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {errorMsg && (
              <div className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{errorMsg}</div>
            )}
            <div className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              Outstanding: {formatMoney(settleTarget.credit_balance_cents, sym)}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Amount ({sym})</label>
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
              <label className="block text-xs font-semibold text-slate-600">Payment Method</label>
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
            <div>
              <label className="block text-xs font-semibold text-slate-600">Reference (Optional)</label>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="UTR / Bank Ref"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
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

      {previewScreenshot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  UPI Payment Screenshot — {previewScreenshot.invoice_number}
                </h3>
                <p className="text-xs text-slate-500">
                  {previewScreenshot.customer_name} • {formatMoney(previewScreenshot.amount_cents, sym)}
                  {previewScreenshot.reference ? ` • Ref: ${previewScreenshot.reference}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewScreenshot(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="bg-slate-100 p-4 flex justify-center">
              <img
                src={previewScreenshot.screenshot_data}
                alt="UPI Payment Proof"
                className="max-h-[70vh] rounded-xl border border-slate-200 bg-white object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
