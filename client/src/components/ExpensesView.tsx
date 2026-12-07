import { useEffect, useState } from 'react';
import { Plus, Trash2, Search, Wallet, X } from 'lucide-react';
import type { Expense, Settings } from '../types';
import { api, formatMoney, parseMajorToCents } from '../api';

interface Props {
  settings: Settings;
  isAdmin: boolean;
  initialOpenAdd?: boolean;
}

const EXPENSE_CATEGORIES = [
  'Stock Purchase',
  'Rent',
  'Utilities',
  'Salary',
  'Maintenance',
  'Transport',
  'Other',
];

export function ExpensesView({ settings, isAdmin, initialOpenAdd = false }: Props) {
  const sym = settings.currencySymbol || '₹';
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [totalCents, setTotalCents] = useState(0);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const [showAdd, setShowAdd] = useState(initialOpenAdd);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Stock Purchase');
  const [amountMajor, setAmountMajor] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'BANK'>('CASH');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (initialOpenAdd) setShowAdd(true);
  }, [initialOpenAdd]);

  const loadExpenses = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (categoryFilter !== 'ALL') params.set('category', categoryFilter);
      const data = await api.get<{ expenses: Expense[]; totalCents: number }>(
        `/api/expenses?${params.toString()}`
      );
      setExpenses(data.expenses);
      setTotalCents(data.totalCents);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadExpenses();
  }, [categoryFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await api.post('/api/expenses', {
        title: title.trim(),
        category,
        amount_cents: parseMajorToCents(amountMajor),
        payment_method: paymentMethod,
        expense_date: expenseDate,
        notes: notes.trim(),
      });
      setTitle('');
      setAmountMajor('');
      setNotes('');
      setShowAdd(false);
      await loadExpenses();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleDelete = async (exp: Expense) => {
    if (!confirm(`Delete expense "${exp.title}"?`)) return;
    await api.delete(`/api/expenses/${exp.id}`);
    await loadExpenses();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadExpenses();
            }}
            className="flex flex-1 min-w-[220px] max-w-md gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search expense title or notes..."
                className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white"
            >
              Search
            </button>
          </form>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700">
            Total: {formatMoney(totalCents, sym)}
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMsg('');
              setShowAdd(true);
            }}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Add Expense
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Expense Title</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Payment Mode</th>
                <th className="px-4 py-3">Recorded By</th>
                <th className="px-4 py-3 text-right">Amount</th>
                {isAdmin && <th className="px-4 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    Loading expenses...
                  </td>
                </tr>
              ) : expenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    <Wallet className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    No expenses recorded yet.
                  </td>
                </tr>
              ) : (
                expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs text-slate-600">{exp.expense_date}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{exp.title}</div>
                      {exp.notes && <div className="text-xs text-slate-400">{exp.notes}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        {exp.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-600">
                      {exp.payment_method}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{exp.recorded_by}</td>
                    <td className="px-4 py-3 text-right font-bold text-rose-600">
                      {formatMoney(exp.amount_cents, sym)}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDelete(exp)}
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                          title="Delete Expense"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Expense Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="font-bold text-slate-900">Record Shop Expense</h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {errorMsg && (
              <div className="rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{errorMsg}</div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-600">Title *</label>
              <input
                type="text"
                required
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Shop Rent / Electricity / Wholesale Stock"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Amount ({sym}) *</label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  value={amountMajor}
                  onChange={(e) => setAmountMajor(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">Credit Card</option>
                  <option value="BANK">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600">Date</label>
                <input
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Notes</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              Save Expense
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
