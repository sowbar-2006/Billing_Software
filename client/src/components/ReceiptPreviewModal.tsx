import { useState } from 'react';
import { Printer, X, FileText, Receipt } from 'lucide-react';
import type { InvoiceDetail, Settings } from '../types';
import { formatDateTime, formatMoney, formatTaxRate } from '../api';

interface Props {
  invoice: InvoiceDetail;
  settings: Settings;
  onClose: () => void;
}

export function ReceiptPreviewModal({ invoice, settings, onClose }: Props) {
  const [layout, setLayout] = useState<'THERMAL' | 'A4'>('THERMAL');
  const sym = settings.currencySymbol || '₹';
  const thermalClass = settings.receiptWidth === '58mm' ? 'receipt-58mm' : 'receipt-80mm';
  const dueCents = Math.max(0, invoice.total_cents - invoice.paid_cents);
  const gstBasisLabel = invoice.tax_inclusive ? 'Inclusive of GST' : 'Exclusive of GST';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Top Control Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-700">
              Receipt Preview — {invoice.invoice_number}
            </span>
            <div className="ml-3 flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setLayout('THERMAL')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                  layout === 'THERMAL'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Receipt className="h-3.5 w-3.5" />
                Thermal ({settings.receiptWidth || '80mm'})
              </button>
              <button
                type="button"
                onClick={() => setLayout('A4')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                  layout === 'A4'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                A4 Tax Invoice
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-emerald-700"
            >
              <Printer className="h-4 w-4" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-200"
              title="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Preview Area */}
        <div className="flex-1 overflow-y-auto bg-slate-200/70 p-6">
          <div
            id="printable-receipt"
            className={`mx-auto bg-white text-slate-900 shadow-md ${
              layout === 'THERMAL'
                ? `${thermalClass} w-full max-w-[320px] p-4 font-mono text-[12px] leading-snug`
                : 'receipt-a4 w-full max-w-[740px] rounded-lg p-8 text-sm'
            }`}
          >
            {layout === 'THERMAL' ? (
              <div>
                {/* Shop Header */}
                <div className="border-b border-dashed border-slate-400 pb-2 text-center">
                  <div className="text-base font-bold uppercase tracking-wide">
                    {settings.shopName}
                  </div>
                  {settings.shopTagline && (
                    <div className="text-[11px] text-slate-600">{settings.shopTagline}</div>
                  )}
                  <div className="mt-1 text-[11px]">{settings.shopAddress}</div>
                  <div className="text-[11px]">Tel: {settings.shopPhone}</div>
                  {settings.taxId && (
                    <div className="text-[11px] font-semibold">
                      {settings.taxMode === 'GST' ? 'GSTIN' : 'Tax ID'}: {settings.taxId}
                    </div>
                  )}
                </div>

                {/* Bill Meta */}
                <div className="border-b border-dashed border-slate-400 py-2 text-[11px]">
                  <div className="flex justify-between">
                    <span>Bill No:</span>
                    <span className="font-bold">{invoice.invoice_number}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Date:</span>
                    <span>{formatDateTime(invoice.created_at)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Customer:</span>
                    <span className="truncate max-w-[170px]">{invoice.customer_name}</span>
                  </div>
                  {invoice.customer_phone && (
                    <div className="flex justify-between">
                      <span>Phone:</span>
                      <span>{invoice.customer_phone}</span>
                    </div>
                  )}
                  {invoice.customer_address && (
                    <div className="flex justify-between gap-2">
                      <span>Address:</span>
                      <span className="text-right max-w-[170px] truncate">{invoice.customer_address}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold">
                    <span>GST Basis:</span>
                    <span>{gstBasisLabel}</span>
                  </div>
                  {invoice.billed_by && (
                    <div className="flex justify-between">
                      <span>Billed By:</span>
                      <span>{invoice.billed_by}</span>
                    </div>
                  )}
                </div>

                {/* Line Items */}
                <table className="w-full border-b border-dashed border-slate-400 py-1 text-[11px]">
                  <thead>
                    <tr className="border-b border-dashed border-slate-300 text-left">
                      <th className="py-1">Item</th>
                      <th className="py-1 text-right">Qty</th>
                      <th className="py-1 text-right">Rate</th>
                      <th className="py-1 text-right">Amt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.items.map((item) => (
                      <tr key={item.id} className="align-top">
                        <td className="py-1 pr-1">
                          <div className="font-medium">{item.product_name}</div>
                          <div className="text-[10px] text-slate-500">
                            Tax {formatTaxRate(item.tax_rate_bps)}
                            {item.discount_cents > 0
                              ? ` • Disc -${formatMoney(item.discount_cents, sym)}`
                              : ''}
                          </div>
                        </td>
                        <td className="py-1 text-right whitespace-nowrap">
                          {item.qty}
                        </td>
                        <td className="py-1 text-right whitespace-nowrap">
                          {(item.unit_price_cents / 100).toFixed(2)}
                        </td>
                        <td className="py-1 text-right font-semibold whitespace-nowrap">
                          {(item.line_total_cents / 100).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Totals */}
                <div className="space-y-0.5 border-b border-dashed border-slate-400 py-2 text-[11px]">
                  <div className="flex justify-between">
                    <span>Taxable Subtotal:</span>
                    <span>{formatMoney(invoice.subtotal_cents, sym)}</span>
                  </div>
                  {invoice.discount_cents > 0 && (
                    <div className="flex justify-between">
                      <span>Discount:</span>
                      <span>-{formatMoney(invoice.discount_cents, sym)}</span>
                    </div>
                  )}
                  {invoice.tax_mode === 'GST' ? (
                    <>
                      <div className="flex justify-between">
                        <span>CGST:</span>
                        <span>{formatMoney(invoice.cgst_cents, sym)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>SGST:</span>
                        <span>{formatMoney(invoice.sgst_cents, sym)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between">
                      <span>Tax:</span>
                      <span>{formatMoney(invoice.tax_cents, sym)}</span>
                    </div>
                  )}
                  {invoice.round_off_cents !== 0 && (
                    <div className="flex justify-between">
                      <span>Round Off:</span>
                      <span>{formatMoney(invoice.round_off_cents, sym)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-dashed border-slate-300 pt-1 text-sm font-bold">
                    <span>GRAND TOTAL:</span>
                    <span>{formatMoney(invoice.total_cents, sym)}</span>
                  </div>
                </div>

                {/* Payments */}
                <div className="space-y-0.5 border-b border-dashed border-slate-400 py-2 text-[11px]">
                  {invoice.payments.map((p) => (
                    <div key={p.id} className="flex justify-between">
                      <span>Paid ({p.method}):</span>
                      <span>{formatMoney(p.amount_cents, sym)}</span>
                    </div>
                  ))}
                  {invoice.changeCents !== undefined && invoice.changeCents > 0 && (
                    <div className="flex justify-between font-semibold">
                      <span>Cash Change:</span>
                      <span>{formatMoney(invoice.changeCents, sym)}</span>
                    </div>
                  )}
                  {dueCents > 0 && (
                    <div className="flex justify-between font-bold">
                      <span>Pending Amount (Pay Later):</span>
                      <span>{formatMoney(dueCents, sym)}</span>
                    </div>
                  )}
                  {invoice.customerTotalPendingCents !== undefined &&
                    invoice.customerTotalPendingCents > dueCents && (
                      <div className="flex justify-between font-semibold">
                        <span>Total Customer Pending:</span>
                        <span>{formatMoney(invoice.customerTotalPendingCents, sym)}</span>
                      </div>
                    )}
                </div>

                {/* Footer */}
                <div className="pt-2 text-center text-[10px] text-slate-600">
                  <div>{settings.receiptFooter}</div>
                </div>
              </div>
            ) : (
              <div>
                {/* A4 Tax Invoice Layout */}
                <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
                  <div>
                    <h1 className="text-2xl font-bold text-slate-900">{settings.shopName}</h1>
                    {settings.shopTagline && (
                      <p className="text-xs text-slate-500">{settings.shopTagline}</p>
                    )}
                    <p className="mt-1 text-xs text-slate-700">{settings.shopAddress}</p>
                    <p className="text-xs text-slate-700">
                      Phone: {settings.shopPhone}
                      {settings.shopEmail ? ` • ${settings.shopEmail}` : ''}
                    </p>
                    {settings.taxId && (
                      <p className="mt-1 text-xs font-semibold text-slate-900">
                        {settings.taxMode === 'GST' ? 'GSTIN' : 'Tax ID'}: {settings.taxId}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold uppercase tracking-wider text-emerald-700">
                      Tax Invoice
                    </div>
                    <div className="mt-1 text-sm font-bold">{invoice.invoice_number}</div>
                    <div className="text-xs text-slate-600">
                      Date: {formatDateTime(invoice.created_at)}
                    </div>
                    {invoice.billed_by && (
                      <div className="text-xs text-slate-600">Billed By: {invoice.billed_by}</div>
                    )}
                    <div className="mt-1.5 flex justify-end gap-1.5">
                      <span className="inline-block rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                        {gstBasisLabel}
                      </span>
                      <span className="inline-block rounded border border-slate-300 px-2 py-0.5 text-xs font-semibold">
                        Status: {invoice.status}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Billed To */}
                <div className="my-4 rounded-lg bg-slate-50 p-3 text-xs">
                  <div className="font-semibold uppercase text-slate-500">Billed To</div>
                  <div className="mt-0.5 text-sm font-bold text-slate-900">
                    {invoice.customer_name}
                  </div>
                  {invoice.customer_phone && <div>Phone: {invoice.customer_phone}</div>}
                  {invoice.customer_address && <div>Address: {invoice.customer_address}</div>}
                  {invoice.customer_tax_id && <div>Tax ID: {invoice.customer_tax_id}</div>}
                </div>

                {/* Items Table */}
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-y border-slate-300 bg-slate-100 text-left">
                      <th className="px-2 py-2">#</th>
                      <th className="px-2 py-2">Item Description</th>
                      <th className="px-2 py-2">HSN</th>
                      <th className="px-2 py-2 text-right">Qty</th>
                      <th className="px-2 py-2 text-right">Rate</th>
                      <th className="px-2 py-2 text-right">Tax</th>
                      <th className="px-2 py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.items.map((item, idx) => (
                      <tr key={item.id} className="border-b border-slate-200">
                        <td className="px-2 py-2">{idx + 1}</td>
                        <td className="px-2 py-2">
                          <div className="font-medium">{item.product_name}</div>
                          <div className="text-[11px] text-slate-500">SKU: {item.sku}</div>
                        </td>
                        <td className="px-2 py-2 text-slate-600">{item.hsn_code || '-'}</td>
                        <td className="px-2 py-2 text-right">
                          {item.qty} {item.unit}
                        </td>
                        <td className="px-2 py-2 text-right">
                          {formatMoney(item.unit_price_cents, sym)}
                        </td>
                        <td className="px-2 py-2 text-right">
                          {formatMoney(item.line_tax_cents, sym)} ({formatTaxRate(item.tax_rate_bps)})
                        </td>
                        <td className="px-2 py-2 text-right font-semibold">
                          {formatMoney(item.line_total_cents, sym)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Summary Grid */}
                <div className="mt-5 flex justify-between gap-6">
                  <div className="flex-1 text-xs text-slate-600">
                    <div className="font-semibold text-slate-800">Payment History</div>
                    {invoice.payments.length === 0 ? (
                      <p className="mt-1">No payments recorded yet (Credit Bill).</p>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {invoice.payments.map((p) => (
                          <li key={p.id}>
                            {p.method}: {formatMoney(p.amount_cents, sym)} (
                            {formatDateTime(p.created_at)})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="w-64 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Taxable Value</span>
                      <span>{formatMoney(invoice.subtotal_cents, sym)}</span>
                    </div>
                    {invoice.discount_cents > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Total Discount</span>
                        <span>-{formatMoney(invoice.discount_cents, sym)}</span>
                      </div>
                    )}
                    {invoice.tax_mode === 'GST' ? (
                      <>
                        <div className="flex justify-between">
                          <span className="text-slate-600">CGST</span>
                          <span>{formatMoney(invoice.cgst_cents, sym)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">SGST</span>
                          <span>{formatMoney(invoice.sgst_cents, sym)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between">
                        <span className="text-slate-600">Tax</span>
                        <span>{formatMoney(invoice.tax_cents, sym)}</span>
                      </div>
                    )}
                    {invoice.round_off_cents !== 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-600">Round Off</span>
                        <span>{formatMoney(invoice.round_off_cents, sym)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-slate-300 pt-2 text-base font-bold">
                      <span>Grand Total</span>
                      <span>{formatMoney(invoice.total_cents, sym)}</span>
                    </div>
                    <div className="flex justify-between text-slate-700">
                      <span>Paid</span>
                      <span>{formatMoney(invoice.paid_cents, sym)}</span>
                    </div>
                    {dueCents > 0 && (
                      <div className="flex justify-between font-bold text-rose-600">
                        <span>Pending Amount (Pay Later)</span>
                        <span>{formatMoney(dueCents, sym)}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-8 border-t border-slate-200 pt-3 text-center text-xs text-slate-500">
                  {settings.receiptFooter}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
