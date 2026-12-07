import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  PauseCircle,
  PlayCircle,
  Plus,
  Minus,
  Trash2,
  UserPlus,
  CreditCard,
  Banknote,
  Smartphone,
  Landmark,
  Clock,
  ShoppingCart,
  Search,
  X,
  CheckCircle2,
  ImagePlus,
} from 'lucide-react';
import type {
  CartItem,
  Customer,
  HeldBill,
  InvoiceDetail,
  Product,
  Settings,
} from '../types';
import {
  api,
  formatMoney,
  formatTaxRate,
  parseMajorToCents,
  previewCartTotals,
  readImageAsDataUrl,
} from '../api';

interface Props {
  settings: Settings;
  products: Product[];
  customers: Customer[];
  onDataChanged: () => Promise<void>;
  onInvoiceCreated: (invoice: InvoiceDetail) => void;
}

export function PosView({
  settings,
  products,
  customers,
  onDataChanged,
  onInvoiceCreated,
}: Props) {
  const sym = settings.currencySymbol || '₹';
  const taxMode = settings.taxMode === 'SINGLE' ? 'SINGLE' : 'GST';
  const defaultTaxInclusive = settings.taxInclusive !== 'false';
  const autoRoundOff = settings.autoRoundOff === 'true';
  const allowNegativeStock = settings.allowNegativeStock === 'true';

  const [taxInclusive, setTaxInclusive] = useState(defaultTaxInclusive);
  useEffect(() => {
    setTaxInclusive(settings.taxInclusive !== 'false');
  }, [settings.taxInclusive]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const [discountType, setDiscountType] = useState<'NONE' | 'PERCENT' | 'FLAT'>('NONE');
  const [discountInput, setDiscountInput] = useState('');
  const [notes, setNotes] = useState('');
  const [activeHeldBillId, setActiveHeldBillId] = useState<number | null>(null);

  const [heldBills, setHeldBills] = useState<HeldBill[]>([]);
  const [showHeldModal, setShowHeldModal] = useState(false);
  const [showQuickCustomer, setShowQuickCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');

  const [showCheckout, setShowCheckout] = useState(false);
  const [paymentMode, setPaymentMode] = useState<
    'CASH' | 'UPI' | 'CARD' | 'BANK' | 'SPLIT' | 'CREDIT'
  >('CASH');
  const [cashInput, setCashInput] = useState('');
  const [upiInput, setUpiInput] = useState('');
  const [cardInput, setCardInput] = useState('');
  const [bankInput, setBankInput] = useState('');
  const [paymentRef, setPaymentRef] = useState('');
  const [upiScreenshot, setUpiScreenshot] = useState('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [walkInAddress, setWalkInAddress] = useState('');
  const [walkInEmail, setWalkInEmail] = useState('');
  const [walkInTaxId, setWalkInTaxId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [toast, setToast] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const barcodeInputRef = useRef<HTMLInputElement>(null);

  const showToast = (type: 'error' | 'info', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  const loadHeldBills = async () => {
    try {
      const list = await api.get<HeldBill[]>('/api/held-bills');
      setHeldBills(list);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadHeldBills();
    barcodeInputRef.current?.focus();
  }, []);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['ALL', ...Array.from(set).sort()];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q))
      );
    });
  }, [products, searchQuery, selectedCategory]);

  const discountValue = useMemo(() => {
    if (discountType === 'NONE') return 0;
    const num = Number(discountInput);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return discountType === 'PERCENT' ? Math.min(100, num) : parseMajorToCents(num);
  }, [discountType, discountInput]);

  const totals = useMemo(
    () =>
      previewCartTotals(
        cart,
        discountType,
        discountValue,
        taxInclusive,
        taxMode,
        autoRoundOff
      ),
    [cart, discountType, discountValue, taxInclusive, taxMode, autoRoundOff]
  );

  const addProductToCart = (product: Product) => {
    if (!allowNegativeStock && product.stock_qty <= 0) {
      showToast('error', `"${product.name}" is out of stock`);
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex((item) => item.productId === product.id);
      if (idx >= 0) {
        const current = prev[idx];
        if (!allowNegativeStock && current.qty + 1 > product.stock_qty) {
          showToast('error', `Only ${product.stock_qty} ${product.unit} available for "${product.name}"`);
          return prev;
        }
        const next = [...prev];
        next[idx] = { ...current, qty: Number((current.qty + 1).toFixed(3)) };
        return next;
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          barcode: product.barcode || '',
          unit: product.unit,
          qty: 1,
          unitPriceCents: product.price_cents,
          taxRateBps: product.tax_rate_bps,
          discountCents: 0,
          stockQty: product.stock_qty,
        },
      ];
    });
  };

  const handleBarcodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = searchQuery.trim();
    if (!code) return;

    // 1. Check local exact barcode/SKU match first for instant counter response
    const exactLocal = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === code.toLowerCase()) ||
        p.sku.toLowerCase() === code.toLowerCase()
    );
    if (exactLocal) {
      addProductToCart(exactLocal);
      setSearchQuery('');
      return;
    }

    // 2. If only 1 filtered result matches search, add it on Enter
    if (filteredProducts.length === 1) {
      addProductToCart(filteredProducts[0]);
      setSearchQuery('');
      return;
    }

    // 3. Fallback server barcode lookup
    try {
      const found = await api.get<Product>(
        `/api/products/barcode/${encodeURIComponent(code)}`
      );
      addProductToCart(found);
      setSearchQuery('');
    } catch {
      showToast('error', `No item found matching "${code}"`);
    }
  };

  const updateCartQty = (productId: number, newQty: number) => {
    if (!Number.isFinite(newQty) || newQty <= 0) {
      setCart((prev) => prev.filter((item) => item.productId !== productId));
      return;
    }
    const product = products.find((p) => p.id === productId);
    if (product && !allowNegativeStock && newQty > product.stock_qty) {
      showToast('error', `Max stock is ${product.stock_qty} ${product.unit}`);
      return;
    }
    setCart((prev) =>
      prev.map((item) =>
        item.productId === productId ? { ...item, qty: Number(newQty.toFixed(3)) } : item
      )
    );
  };

  const updateCartDiscount = (productId: number, majorAmount: string) => {
    const cents = parseMajorToCents(majorAmount);
    setCart((prev) =>
      prev.map((item) =>
        item.productId === productId ? { ...item, discountCents: cents } : item
      )
    );
  };

  const clearCart = () => {
    setCart([]);
    setSelectedCustomerId(null);
    setDiscountType('NONE');
    setDiscountInput('');
    setNotes('');
    setActiveHeldBillId(null);
    barcodeInputRef.current?.focus();
  };

  const handleHoldBill = async () => {
    if (cart.length === 0) {
      showToast('error', 'Cart is empty');
      return;
    }
    const cust = customers.find((c) => c.id === selectedCustomerId);
    const label = cust ? `${cust.name} (${cart.length} items)` : `Counter Bill (${cart.length} items)`;
    try {
      await api.post('/api/held-bills', {
        label,
        customerId: selectedCustomerId,
        items: cart,
        discountType,
        discountValue,
        notes,
      });
      await loadHeldBills();
      clearCart();
      showToast('info', 'Bill parked! You can resume it anytime.');
    } catch (err) {
      showToast('error', (err as Error).message);
    }
  };

  const resumeHeldBill = (bill: HeldBill) => {
    setCart(bill.items);
    setSelectedCustomerId(bill.customer_id);
    setDiscountType(bill.discount_type);
    if (bill.discount_type === 'PERCENT') {
      setDiscountInput(String(bill.discount_value || ''));
    } else if (bill.discount_type === 'FLAT') {
      setDiscountInput(bill.discount_value ? String(bill.discount_value / 100) : '');
    } else {
      setDiscountInput('');
    }
    setNotes(bill.notes || '');
    setActiveHeldBillId(bill.id);
    setShowHeldModal(false);
  };

  const deleteHeldBill = async (id: number) => {
    await api.delete(`/api/held-bills/${id}`);
    await loadHeldBills();
  };

  const openCheckout = () => {
    if (cart.length === 0) {
      showToast('error', 'Add at least one item before checkout');
      return;
    }
    const totalMajor = (totals.totalCents / 100).toFixed(2);
    setPaymentMode('CASH');
    setCashInput(totalMajor);
    setUpiInput('');
    setCardInput('');
    setBankInput('');
    setPaymentRef('');
    setUpiScreenshot('');
    setWalkInName('');
    setWalkInPhone('');
    setWalkInAddress('');
    setWalkInEmail('');
    setWalkInTaxId('');
    setCheckoutError('');
    setShowCheckout(true);
  };

  // Keyboard shortcuts for retail speed
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showCheckout || showHeldModal || showQuickCustomer) return;
      if (e.key === 'F1') {
        e.preventDefault();
        clearCart();
      } else if (e.key === 'F2') {
        e.preventDefault();
        handleHoldBill();
      } else if (e.key === 'F4') {
        e.preventDefault();
        barcodeInputRef.current?.focus();
      } else if (e.key === 'F9') {
        e.preventDefault();
        openCheckout();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    try {
      const created = await api.post<Customer>('/api/customers', {
        name: newCustName.trim(),
        phone: newCustPhone.trim() || null,
      });
      await onDataChanged();
      setSelectedCustomerId(created.id);
      setNewCustName('');
      setNewCustPhone('');
      setShowQuickCustomer(false);
      showToast('info', `Customer "${created.name}" selected`);
    } catch (err) {
      showToast('error', (err as Error).message);
    }
  };

  const checkoutPayments = useMemo(() => {
    if (paymentMode === 'CREDIT') return [];
    const ref = paymentRef.trim();
    if (paymentMode === 'CASH') {
      const amt = parseMajorToCents(cashInput);
      return amt > 0 ? [{ method: 'CASH', amountCents: amt, reference: '' }] : [];
    }
    if (paymentMode === 'UPI') {
      const amt = parseMajorToCents(upiInput || (totals.totalCents / 100).toFixed(2));
      return amt > 0
        ? [{ method: 'UPI', amountCents: amt, reference: ref, screenshotData: upiScreenshot }]
        : [];
    }
    if (paymentMode === 'CARD') {
      const amt = parseMajorToCents(cardInput || (totals.totalCents / 100).toFixed(2));
      return amt > 0 ? [{ method: 'CARD', amountCents: amt, reference: ref }] : [];
    }
    if (paymentMode === 'BANK') {
      const amt = parseMajorToCents(bankInput || (totals.totalCents / 100).toFixed(2));
      return amt > 0 ? [{ method: 'BANK', amountCents: amt, reference: ref }] : [];
    }
    const list: Array<{
      method: string;
      amountCents: number;
      reference: string;
      screenshotData?: string;
    }> = [];
    const c = parseMajorToCents(cashInput);
    const u = parseMajorToCents(upiInput);
    const k = parseMajorToCents(cardInput);
    const b = parseMajorToCents(bankInput);
    if (c > 0) list.push({ method: 'CASH', amountCents: c, reference: '' });
    if (u > 0) list.push({ method: 'UPI', amountCents: u, reference: ref, screenshotData: upiScreenshot });
    if (k > 0) list.push({ method: 'CARD', amountCents: k, reference: ref });
    if (b > 0) list.push({ method: 'BANK', amountCents: b, reference: ref });
    return list;
  }, [paymentMode, cashInput, upiInput, cardInput, bankInput, paymentRef, upiScreenshot, totals.totalCents]);

  const tenderedTotalCents = checkoutPayments.reduce((s, p) => s + p.amountCents, 0);
  const changeDueCents = Math.max(0, tenderedTotalCents - totals.totalCents);
  const creditDueCents = Math.max(0, totals.totalCents - tenderedTotalCents);

  const handleCompleteSale = async () => {
    setCheckoutError('');
    if (creditDueCents > 0 && !selectedCustomerId) {
      if (!walkInName.trim() || !walkInPhone.trim()) {
        const msg = 'Please enter the Walk-in customer full name and phone number for Pay Later';
        setCheckoutError(msg);
        showToast('error', msg);
        return;
      }
    }

    setSubmitting(true);
    try {
      const invoice = await api.post<InvoiceDetail>('/api/invoices', {
        customerId: selectedCustomerId,
        customerName: !selectedCustomerId && walkInName.trim() ? walkInName.trim() : undefined,
        customerPhone: !selectedCustomerId && walkInPhone.trim() ? walkInPhone.trim() : undefined,
        customerAddress:
          !selectedCustomerId && walkInAddress.trim() ? walkInAddress.trim() : undefined,
        customerEmail: !selectedCustomerId && walkInEmail.trim() ? walkInEmail.trim() : undefined,
        customerTaxId: !selectedCustomerId && walkInTaxId.trim() ? walkInTaxId.trim() : undefined,
        items: cart.map((c) => ({
          productId: c.productId,
          qty: c.qty,
          unitPriceCents: c.unitPriceCents,
          discountCents: c.discountCents,
        })),
        discountType,
        discountValue,
        taxInclusive,
        payments: checkoutPayments,
        notes,
        heldBillId: activeHeldBillId,
      });

      const wasHeld = activeHeldBillId !== null;
      setShowCheckout(false);
      clearCart();
      // Open receipt immediately without waiting for background catalog/customer refresh
      onInvoiceCreated(invoice);
      void onDataChanged();
      if (wasHeld) void loadHeldBills();
    } catch (err) {
      const msg = (err as Error).message;
      setCheckoutError(msg);
      showToast('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);

  return (
    <div className="flex flex-col gap-4 lg:h-[calc(100vh-2rem)] lg:flex-row">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[60] rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Left Pane: Barcode Search + Product Catalog */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        {/* Search & Barcode Input */}
        <div className="border-b border-slate-200 p-4">
          <form onSubmit={handleBarcodeSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Barcode className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-emerald-600" />
              <input
                ref={barcodeInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Scan barcode or search item name / SKU... (F4)"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-11 pr-10 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Search className="h-4 w-4" />
              Add
            </button>
          </form>

          {/* Category Pills */}
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  selectedCategory === cat
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          {filteredProducts.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-slate-400">
              <Search className="mb-2 h-10 w-10 opacity-40" />
              <p className="text-sm font-medium">No matching products found</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {filteredProducts.map((p) => {
                const isLow = p.stock_qty <= p.low_stock_threshold;
                const isOut = p.stock_qty <= 0;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addProductToCart(p)}
                    disabled={!allowNegativeStock && isOut}
                    className={`group flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                      !allowNegativeStock && isOut
                        ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-55'
                        : 'border-slate-200 bg-white hover:border-emerald-500 hover:shadow-md active:scale-[0.98]'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-1">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {p.category}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            isOut
                              ? 'bg-rose-100 text-rose-700'
                              : isLow
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {p.stock_qty} {p.unit}
                        </span>
                      </div>
                      <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-slate-900 group-hover:text-emerald-700">
                        {p.name}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {p.barcode || p.sku} • {formatTaxRate(p.tax_rate_bps)} tax
                      </p>
                    </div>
                    <div className="mt-3 flex items-baseline justify-between border-t border-slate-100 pt-2">
                      <span className="text-base font-bold text-slate-900">
                        {formatMoney(p.price_cents, sym)}
                      </span>
                      <span className="text-[11px] font-medium text-slate-500">/{p.unit}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Shortcut Footer */}
        <div className="border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 flex flex-wrap gap-4">
          <span><kbd className="rounded bg-white px-1.5 py-0.5 font-mono border border-slate-200">F4</kbd> Scan/Search</span>
          <span><kbd className="rounded bg-white px-1.5 py-0.5 font-mono border border-slate-200">F2</kbd> Park Bill</span>
          <span><kbd className="rounded bg-white px-1.5 py-0.5 font-mono border border-slate-200">F9</kbd> Checkout</span>
          <span><kbd className="rounded bg-white px-1.5 py-0.5 font-mono border border-slate-200">F1</kbd> Clear Cart</span>
        </div>
      </div>

      {/* Right Pane: Current Bill / Cart */}
      <div className="flex w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:w-[430px] xl:w-[460px]">
        {/* Customer & Held Bills Toolbar */}
        <div className="border-b border-slate-200 bg-slate-50/70 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-1 items-center gap-1.5">
              <select
                value={selectedCustomerId ?? ''}
                onChange={(e) =>
                  setSelectedCustomerId(e.target.value ? Number(e.target.value) : null)
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
              >
                <option value="">Walk-in Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                    {c.credit_balance_cents > 0
                      ? ` • Due ${formatMoney(c.credit_balance_cents, sym)}`
                      : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowQuickCustomer(true)}
                className="shrink-0 rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
                title="Quick Add Customer"
              >
                <UserPlus className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleHoldBill}
                className="flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                title="Park current bill (F2)"
              >
                <PauseCircle className="h-3.5 w-3.5" />
                Hold
              </button>
              <button
                type="button"
                onClick={() => setShowHeldModal(true)}
                className="relative flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                title="View parked bills"
              >
                <PlayCircle className="h-3.5 w-3.5" />
                Parked
                {heldBills.length > 0 && (
                  <span className="ml-0.5 rounded-full bg-emerald-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                    {heldBills.length}
                  </span>
                )}
              </button>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                  title="Clear Cart (F1)"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {selectedCustomer && selectedCustomer.credit_balance_cents > 0 && (
            <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
              Existing Pay-Later Due: {formatMoney(selectedCustomer.credit_balance_cents, sym)}
            </div>
          )}
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-3">
          {cart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
              <ShoppingCart className="mb-2 h-12 w-12 opacity-30" />
              <p className="text-sm font-semibold text-slate-500">Cart is empty</p>
              <p className="mt-1 text-xs">Scan a barcode or tap any product to start billing</p>
            </div>
          ) : (
            cart.map((item) => {
              const lineGross = Math.round(item.qty * item.unitPriceCents);
              const lineNet = Math.max(0, lineGross - item.discountCents);
              return (
                <div key={item.productId} className="py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {item.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {formatMoney(item.unitPriceCents, sym)}/{item.unit} • Tax{' '}
                        {formatTaxRate(item.taxRateBps)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-slate-900">
                        {formatMoney(lineNet, sym)}
                      </div>
                      {item.discountCents > 0 && (
                        <div className="text-[11px] text-emerald-600">
                          -{formatMoney(item.discountCents, sym)}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, item.qty - 1)}
                        className="p-1.5 text-slate-600 hover:bg-slate-200 rounded-l-lg"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        value={item.qty}
                        onChange={(e) =>
                          updateCartQty(item.productId, parseFloat(e.target.value) || 0)
                        }
                        className="w-14 bg-transparent text-center text-xs font-bold text-slate-900 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, item.qty + 1)}
                        className="p-1.5 text-slate-600 hover:bg-slate-200 rounded-r-lg"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1 text-xs text-slate-500">
                        <span>Disc ({sym}):</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          placeholder="0"
                          value={item.discountCents ? item.discountCents / 100 : ''}
                          onChange={(e) => updateCartDiscount(item.productId, e.target.value)}
                          className="w-14 rounded border border-slate-200 px-1.5 py-0.5 text-right text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, 0)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Totals & Checkout Trigger */}
        <div className="border-t border-slate-200 bg-slate-50 p-4 space-y-3">
          {/* GST Basis & Bill-level Discount */}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-600">GST Basis:</span>
            <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setTaxInclusive(true)}
                className={`rounded-md px-2.5 py-1 transition ${
                  taxInclusive ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Inclusive GST
              </button>
              <button
                type="button"
                onClick={() => setTaxInclusive(false)}
                className={`rounded-md px-2.5 py-1 transition ${
                  !taxInclusive ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Exclusive GST
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-600">Bill Discount:</span>
            <div className="flex items-center gap-1.5">
              <select
                value={discountType}
                onChange={(e) => {
                  setDiscountType(e.target.value as 'NONE' | 'PERCENT' | 'FLAT');
                  setDiscountInput('');
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium"
              >
                <option value="NONE">None</option>
                <option value="PERCENT">% Off</option>
                <option value="FLAT">Flat ({sym})</option>
              </select>
              {discountType !== 'NONE' && (
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  placeholder="0"
                  className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right text-xs font-semibold"
                />
              )}
            </div>
          </div>

          {/* Breakdown */}
          <div className="space-y-1 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>Taxable Subtotal ({taxInclusive ? 'Inclusive GST' : 'Exclusive GST'})</span>
              <span className="font-medium text-slate-900">
                {formatMoney(totals.subtotalCents, sym)}
              </span>
            </div>
            {totals.discountCents > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Total Savings / Discount</span>
                <span className="font-semibold">-{formatMoney(totals.discountCents, sym)}</span>
              </div>
            )}
            {taxMode === 'GST' ? (
              <div className="flex justify-between">
                <span>GST (CGST + SGST)</span>
                <span className="font-medium text-slate-900">
                  {formatMoney(totals.cgstCents, sym)} + {formatMoney(totals.sgstCents, sym)}
                </span>
              </div>
            ) : (
              <div className="flex justify-between">
                <span>Tax</span>
                <span className="font-medium text-slate-900">
                  {formatMoney(totals.taxCents, sym)}
                </span>
              </div>
            )}
            {totals.roundOffCents !== 0 && (
              <div className="flex justify-between">
                <span>Round Off</span>
                <span>{formatMoney(totals.roundOffCents, sym)}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={openCheckout}
            disabled={cart.length === 0}
            className="flex w-full items-center justify-between rounded-xl bg-emerald-600 px-5 py-3.5 text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <span className="text-sm font-bold uppercase tracking-wide">
              Checkout (F9) • {cart.reduce((s, i) => s + i.qty, 0)} items
            </span>
            <span className="text-xl font-extrabold">
              {formatMoney(totals.totalCents, sym)}
            </span>
          </button>
        </div>
      </div>

      {/* Checkout Payment Modal */}
      {showCheckout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Complete Payment</h2>
                <p className="text-xs text-slate-500">
                  Customer: {selectedCustomer ? selectedCustomer.name : 'Walk-in Customer'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCheckout(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="rounded-xl bg-slate-900 p-4 text-white flex items-center justify-between">
                <span className="text-sm font-medium text-slate-300">Payable Total</span>
                <span className="text-3xl font-extrabold">{formatMoney(totals.totalCents, sym)}</span>
              </div>

              {/* Payment Mode Tabs */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'CASH', label: 'Cash', icon: Banknote },
                  { id: 'UPI', label: 'UPI', icon: Smartphone },
                  { id: 'CARD', label: 'Credit Card', icon: CreditCard },
                  { id: 'BANK', label: 'Bank Transfer', icon: Landmark },
                  { id: 'SPLIT', label: 'Split Payment', icon: Plus },
                  { id: 'CREDIT', label: 'Pay Later', icon: Clock },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setPaymentMode(m.id as typeof paymentMode);
                        const exact = (totals.totalCents / 100).toFixed(2);
                        if (m.id === 'CASH') setCashInput(exact);
                        if (m.id === 'UPI') setUpiInput(exact);
                        if (m.id === 'CARD') setCardInput(exact);
                        if (m.id === 'BANK') setBankInput(exact);
                        if (m.id === 'SPLIT') {
                          setCashInput('');
                          setUpiInput('');
                          setCardInput('');
                          setBankInput('');
                        }
                      }}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                        paymentMode === m.id
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-700 shadow-2xs'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Mode Inputs */}
              {paymentMode === 'CASH' && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    Cash Tendered ({sym})
                  </label>
                  <input
                    type="number"
                    step="any"
                    autoFocus
                    value={cashInput}
                    onChange={(e) => setCashInput(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-lg font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setCashInput((totals.totalCents / 100).toFixed(2))}
                      className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      Exact
                    </button>
                    {[100, 200, 500, 1000, 2000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCashInput(String(amt))}
                        className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                      >
                        {sym}
                        {amt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {paymentMode === 'UPI' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        UPI Amount ({sym})
                      </label>
                      <input
                        type="number"
                        step="any"
                        autoFocus
                        value={upiInput}
                        onChange={(e) => setUpiInput(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-lg font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">
                        UPI Ref / UTR (Optional)
                      </label>
                      <input
                        type="text"
                        value={paymentRef}
                        onChange={(e) => setPaymentRef(e.target.value)}
                        placeholder="e.g., UTR / Txn ID"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs"
                      />
                    </div>
                  </div>
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        UPI Payment Screenshot (Optional)
                      </span>
                      {upiScreenshot ? (
                        <button
                          type="button"
                          onClick={() => setUpiScreenshot('')}
                          className="text-xs font-semibold text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      ) : (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-100">
                          <ImagePlus className="h-3.5 w-3.5 text-emerald-600" />
                          Upload Screenshot
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const url = await readImageAsDataUrl(file);
                                setUpiScreenshot(url);
                              } catch (err) {
                                showToast('error', (err as Error).message);
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>
                    {upiScreenshot && (
                      <img
                        src={upiScreenshot}
                        alt="UPI Payment Screenshot"
                        className="mt-2 max-h-36 rounded-lg border border-slate-200 object-contain"
                      />
                    )}
                  </div>
                </div>
              )}

              {paymentMode === 'CARD' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Credit Card Amount ({sym})
                    </label>
                    <input
                      type="number"
                      step="any"
                      autoFocus
                      value={cardInput}
                      onChange={(e) => setCardInput(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-lg font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Approval / Last 4 Digits (Optional)
                    </label>
                    <input
                      type="text"
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      placeholder="e.g., Auth code / ****1234"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs"
                    />
                  </div>
                </div>
              )}

              {paymentMode === 'BANK' && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Bank Transfer Amount ({sym})
                    </label>
                    <input
                      type="number"
                      step="any"
                      autoFocus
                      value={bankInput}
                      onChange={(e) => setBankInput(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-lg font-bold text-slate-900 focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      NEFT / IMPS / Reference (Optional)
                    </label>
                    <input
                      type="text"
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      placeholder="e.g., Bank Ref #"
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-xs"
                    />
                  </div>
                </div>
              )}

              {paymentMode === 'SPLIT' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Cash ({sym})</label>
                      <input
                        type="number"
                        step="any"
                        value={cashInput}
                        onChange={(e) => setCashInput(e.target.value)}
                        placeholder="0"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">UPI ({sym})</label>
                      <input
                        type="number"
                        step="any"
                        value={upiInput}
                        onChange={(e) => setUpiInput(e.target.value)}
                        placeholder="0"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Credit Card ({sym})</label>
                      <input
                        type="number"
                        step="any"
                        value={cardInput}
                        onChange={(e) => setCardInput(e.target.value)}
                        placeholder="0"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600">Bank ({sym})</label>
                      <input
                        type="number"
                        step="any"
                        value={bankInput}
                        onChange={(e) => setBankInput(e.target.value)}
                        placeholder="0"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"
                      />
                    </div>
                  </div>
                  {parseMajorToCents(upiInput) > 0 && (
                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">
                          UPI Screenshot (Optional)
                        </span>
                        {upiScreenshot ? (
                          <button
                            type="button"
                            onClick={() => setUpiScreenshot('')}
                            className="text-xs font-semibold text-rose-600 hover:underline"
                          >
                            Remove
                          </button>
                        ) : (
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-100">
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
                                  const url = await readImageAsDataUrl(file);
                                  setUpiScreenshot(url);
                                } catch (err) {
                                  showToast('error', (err as Error).message);
                                }
                              }}
                            />
                          </label>
                        )}
                      </div>
                      {upiScreenshot && (
                        <img
                          src={upiScreenshot}
                          alt="UPI Payment Screenshot"
                          className="mt-2 max-h-28 rounded-lg border border-slate-200 object-contain"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

              {paymentMode === 'CREDIT' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Full bill amount (<strong>{formatMoney(totals.totalCents, sym)}</strong>) will be
                  recorded as <strong>Pending Amount (Pay Later)</strong>.
                </div>
              )}

              {/* Customer Full Details / Walk-in Pay-Later Details */}
              {selectedCustomer ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold uppercase tracking-wide text-slate-500">
                      Customer Details
                    </span>
                    <span className="font-semibold text-slate-700">
                      Previous Pending: {formatMoney(selectedCustomer.credit_balance_cents, sym)}
                    </span>
                  </div>
                  <div className="font-bold text-slate-900 text-sm">{selectedCustomer.name}</div>
                  <div className="text-slate-600">
                    Phone: {selectedCustomer.phone || '-'}
                    {selectedCustomer.email ? ` • ${selectedCustomer.email}` : ''}
                  </div>
                  {selectedCustomer.address && (
                    <div className="text-slate-600">Address: {selectedCustomer.address}</div>
                  )}
                  {selectedCustomer.tax_id && (
                    <div className="text-slate-600">Tax ID / GSTIN: {selectedCustomer.tax_id}</div>
                  )}
                  {creditDueCents > 0 && (
                    <div className="mt-1 border-t border-slate-200 pt-1.5 font-bold text-rose-700">
                      New Total Pending After Bill:{' '}
                      {formatMoney(selectedCustomer.credit_balance_cents + creditDueCents, sym)}
                    </div>
                  )}
                </div>
              ) : (
                creditDueCents > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-900">
                        Walk-in Customer Full Details (Required for Pay Later)
                      </span>
                      <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        Pending: {formatMoney(creditDueCents, sym)}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Full Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={walkInName}
                          onChange={(e) => setWalkInName(e.target.value)}
                          placeholder="Customer full name"
                          className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Phone Number *
                        </label>
                        <input
                          type="text"
                          required
                          value={walkInPhone}
                          onChange={(e) => setWalkInPhone(e.target.value)}
                          placeholder="10-digit mobile number"
                          className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Address
                        </label>
                        <input
                          type="text"
                          value={walkInAddress}
                          onChange={(e) => setWalkInAddress(e.target.value)}
                          placeholder="House / Street / Area"
                          className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Email (Optional)
                        </label>
                        <input
                          type="email"
                          value={walkInEmail}
                          onChange={(e) => setWalkInEmail(e.target.value)}
                          placeholder="email@example.com"
                          className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">
                          GSTIN / Tax ID (Optional)
                        </label>
                        <input
                          type="text"
                          value={walkInTaxId}
                          onChange={(e) => setWalkInTaxId(e.target.value)}
                          placeholder="Optional"
                          className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>
                )
              )}

              {/* Change / Balance Status */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
                {changeDueCents > 0 ? (
                  <div className="flex justify-between font-bold text-emerald-700">
                    <span>Change to Return:</span>
                    <span>{formatMoney(changeDueCents, sym)}</span>
                  </div>
                ) : creditDueCents > 0 ? (
                  <div className="flex justify-between font-bold text-rose-700">
                    <span>Pending Amount (Pay Later):</span>
                    <span>{formatMoney(creditDueCents, sym)}</span>
                  </div>
                ) : (
                  <div className="flex justify-between font-bold text-emerald-700">
                    <span>Status:</span>
                    <span>Fully Paid</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600">Bill Notes (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., Home delivery / Bag count"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              {checkoutError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {checkoutError}
                </div>
              )}

              <button
                type="button"
                onClick={handleCompleteSale}
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-5 w-5" />
                {submitting ? 'Processing...' : 'Complete Sale & Print Receipt'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Parked / Held Bills Modal */}
      {showHeldModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <h3 className="font-bold text-slate-900">Parked / Held Bills</h3>
              <button
                type="button"
                onClick={() => setShowHeldModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 p-4">
              {heldBills.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">No parked bills right now.</p>
              ) : (
                heldBills.map((b) => (
                  <div key={b.id} className="flex items-center justify-between py-3 gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{b.label}</div>
                      <div className="text-xs text-slate-500">{b.created_at}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => resumeHeldBill(b)}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Resume
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteHeldBill(b.id)}
                        className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick Add Customer Modal */}
      {showQuickCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleQuickCreateCustomer}
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Quick Add Customer</h3>
              <button
                type="button"
                onClick={() => setShowQuickCustomer(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Name *</label>
              <input
                type="text"
                required
                autoFocus
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600">Phone</label>
              <input
                type="text"
                value={newCustPhone}
                onChange={(e) => setNewCustPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
            >
              Save & Select
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
