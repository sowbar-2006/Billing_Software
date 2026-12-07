import { useMemo, useState } from 'react';
import { UserPlus, Search, Edit3, IndianRupee, History, X } from 'lucide-react';
import type { Customer, Invoice, Settings } from '../types';
import { api, formatDateTime, formatMoney, parseMajorToCents } from '../api';

interface Props {
  settings: Settings;
  customers: Customer[];
  onDataChanged: () => Promise<void>;
}

const emptyCustomer = {
  name: '',
  phone: '',
  email: '',
  address: '',
  tax_id: '',
};

export function CustomersView({ settings, customers, onDataChanged }: Props) {
  const sym = settings.currencySymbol || '₹';
  const [search, setSearch] = useState('');
  const [onlyDues, setOnlyDues] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState(emptyCustomer);
  const [errorMsg, setErrorMsg] = useState('');

  const [settleTarget, setSettleTarget] = useState<Customer | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'BANK'>('CASH');

  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);
  const [historyInvoices, setHistoryInvoices] = useState<Invoice[]>([]);

  const totalDueCents = useMemo(
    () => customers.reduce((sum, c) => sum + c.credit_balance_cents, 0),
    [customers]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (onlyDues && c.credit_balance_cents <= 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        c.tax_id.toLowerCase().includes(q)
      );
    });
  }, [customers, search, onlyDues]);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyCustomer);
    setErrorMsg('');
    setShowForm(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setForm({
      name: c.name,
      phone: c.phone || '',
      email: c.email || '',
      address: c.address || '',
      tax_id: c.tax_id || '',
    });
    setErrorMsg('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      if (editing) {
        await api.put(`/api/customers/${editing.id}`, form);
      } else {
        await api.post('/api/customers', form);
      }
      setShowForm(false);
      await onDataChanged();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleSettleDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    setErrorMsg('');
    try {
      await api.post(`/api/customers/${settleTarget.id}/pay-due`, {
        amount_cents: parseMajorToCents(payAmount),
        method: payMethod,
      });
      setSettleTarget(null);
      await onDataChanged();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const openHistory = async (c: Customer) => {
    const data = await api.get<{ customer: Customer; invoices: Invoice[] }>(
      `/api/customers/${c.id}/history`
    );
    setHistoryCustomer(data.customer);
    setHistoryInvoices(data.invoices);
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
              placeholder="Search customer by name, phone, or GSTIN..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyDues((v) => !v)}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              onlyDues
                ? 'border-rose-500 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Pay-Later Dues ({formatMoney(totalDueCents, sym)})
          </button>
        </div>

        <button
          type="button"
          onClick={openAdd}
          className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <UserPlus className="h-4 w-4" />
          Add Customer
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Address</th>
                <th className="px-4 py-3">Tax ID / GSTIN</th>
                <th className="px-4 py-3 text-right">Due Balance</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{c.name}</div>
                    {c.email && <div className="text-xs text-slate-400">{c.email}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{c.phone || '-'}</td>
                  <td className="px-4 py-3 text-xs text-slate-500 max-w-xs truncate">
                    {c.address || '-'}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">
                    {c.tax_id || '-'}
                  </td>
                  <td className="px-4 py-3 text-right font-bold">
                    {c.credit_balance_cents > 0 ? (
                      <span className="text-rose-600">
                        {formatMoney(c.credit_balance_cents, sym)}
                      </span>
                    ) : (
                      <span className="text-emerald-600">Settled</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-1.5">
                      {c.credit_balance_cents > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSettleTarget(c);
                            setPayAmount((c.credit_balance_cents / 100).toFixed(2));
                            setPayMethod('CASH');
                            setErrorMsg('');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <IndianRupee className="h-3.5 w-3.5" />
                          Settle Due
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openHistory(c)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <History className="h-3.5 w-3.5" />
                        History
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Customer Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-bold text-slate-900">
                {editing ? 'Edit Customer' : 'New Customer'}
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
              <div className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{errorMsg}</div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-600">Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Phone</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Tax ID / GSTIN</label>
                <input
                  type="text"
                  value={form.tax_id}
                  onChange={(e) => setForm({ ...form, tax_id: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Address</label>
              <textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              Save Customer
            </button>
          </form>
        </div>
      )}

      {/* Settle Due Modal */}
      {settleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSettleDue}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Settle Due — {settleTarget.name}</h3>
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
              Total Outstanding: {formatMoney(settleTarget.credit_balance_cents, sym)}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">
                Payment Received ({sym})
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
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              Record Payment
            </button>
          </form>
        </div>
      )}

      {/* History Modal */}
      {historyCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-bold text-slate-900">
                Purchase History — {historyCustomer.name}
              </h3>
              <button
                type="button"
                onClick={() => setHistoryCustomer(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
              {historyInvoices.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">No invoices yet.</p>
              ) : (
                historyInvoices.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <div className="font-bold text-slate-900">{inv.invoice_number}</div>
                      <div className="text-xs text-slate-500">{formatDateTime(inv.created_at)}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold">{formatMoney(inv.total_cents, sym)}</div>
                      <div className="text-xs text-slate-500">
                        Paid: {formatMoney(inv.paid_cents, sym)} • {inv.status}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
