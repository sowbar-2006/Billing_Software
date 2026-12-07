import { useState } from 'react';
import { Save, Download, Database, CheckCircle2 } from 'lucide-react';
import type { Settings } from '../types';
import { api } from '../api';

interface Props {
  settings: Settings;
  onSettingsSaved: (next: Settings) => void;
}

export function SettingsView({ settings, onSettingsSaved }: Props) {
  const [form, setForm] = useState<Settings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.put<Settings>('/api/settings', form);
      onSettingsSaved(updated);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Shop & Billing Configuration</h2>
            <p className="text-xs text-slate-500">
              Appears on printed thermal receipts and A4 tax invoices
            </p>
          </div>
          {savedBanner && (
            <span className="flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              Saved
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-600">Shop Name *</label>
            <input
              type="text"
              required
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Tagline</label>
            <input
              type="text"
              value={form.shopTagline}
              onChange={(e) => setForm({ ...form, shopTagline: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600">Shop Address</label>
            <input
              type="text"
              value={form.shopAddress}
              onChange={(e) => setForm({ ...form, shopAddress: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Phone</label>
            <input
              type="text"
              value={form.shopPhone}
              onChange={(e) => setForm({ ...form, shopPhone: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">GSTIN / Tax ID</label>
            <input
              type="text"
              value={form.taxId}
              onChange={(e) => setForm({ ...form, taxId: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Currency Symbol</label>
            <select
              value={form.currencySymbol}
              onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="₹">₹ (INR)</option>
              <option value="$">$ (USD)</option>
              <option value="€">€ (EUR)</option>
              <option value="£">£ (GBP)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Tax System</label>
            <select
              value={form.taxMode}
              onChange={(e) =>
                setForm({ ...form, taxMode: e.target.value as 'GST' | 'SINGLE' })
              }
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="GST">India GST (CGST + SGST split)</option>
              <option value="SINGLE">Single Tax / VAT / Sales Tax</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Invoice Prefix</label>
            <input
              type="text"
              value={form.invoicePrefix}
              onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600">Thermal Receipt Width</label>
            <select
              value={form.receiptWidth}
              onChange={(e) =>
                setForm({ ...form, receiptWidth: e.target.value as '80mm' | '58mm' })
              }
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="80mm">80mm Standard Thermal</option>
              <option value="58mm">58mm Compact Thermal</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600">Receipt Footer Message</label>
            <textarea
              rows={2}
              value={form.receiptFooter}
              onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="space-y-2 border-t border-slate-100 pt-4 text-sm">
          <label className="flex items-center gap-2.5 text-slate-700">
            <input
              type="checkbox"
              checked={form.taxInclusive !== 'false'}
              onChange={(e) =>
                setForm({ ...form, taxInclusive: e.target.checked ? 'true' : 'false' })
              }
              className="h-4 w-4 accent-emerald-600"
            />
            Default bills to Inclusive of GST (can still be switched per bill in POS)
          </label>
          <label className="flex items-center gap-2.5 text-slate-700">
            <input
              type="checkbox"
              checked={form.autoRoundOff === 'true'}
              onChange={(e) =>
                setForm({ ...form, autoRoundOff: e.target.checked ? 'true' : 'false' })
              }
              className="h-4 w-4 accent-emerald-600"
            />
            Auto round-off Grand Total to nearest whole unit
          </label>
          <label className="flex items-center gap-2.5 text-slate-700">
            <input
              type="checkbox"
              checked={form.allowNegativeStock === 'true'}
              onChange={(e) =>
                setForm({ ...form, allowNegativeStock: e.target.checked ? 'true' : 'false' })
              }
              className="h-4 w-4 accent-emerald-600"
            />
            Allow billing even if stock reaches zero (negative stock)
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>

      {/* Cashier Login Password */}
      {/* Supabase Cloud Backup Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-emerald-600" />
          <h3 className="text-base font-bold text-slate-900">Supabase Database & JSON Export</h3>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Your billing, inventory, customer dues, UPI screenshots, and expenses are stored in Supabase PostgreSQL. You can also export a full JSON snapshot anytime.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <a
            href="/api/backup/json"
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Download className="h-4 w-4" />
            Export Full JSON Backup
          </a>
        </div>
      </div>
    </div>
  );
}
