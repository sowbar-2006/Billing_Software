import { useEffect, useState } from 'react';
import {
  Home,
  Users,
  ShoppingBag,
  ShoppingCart,
  Banknote,
  Receipt,
  BarChart2,
  Settings as SettingsIcon,
  ChevronRight,
  ChevronDown,
  Menu,
  X,
} from 'lucide-react';
import type { Customer, InvoiceDetail, Product, Settings } from './types';
import { api } from './api';
import { HomeView } from './components/HomeView';
import { PosView } from './components/PosView';
import { InvoicesView } from './components/InvoicesView';
import { InventoryView } from './components/InventoryView';
import { CustomersView } from './components/CustomersView';
import { PaymentsView } from './components/PaymentsView';
import { ExpensesView } from './components/ExpensesView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { ReceiptPreviewModal } from './components/ReceiptPreviewModal';

type ViewKey =
  | 'home'
  | 'customers'
  | 'catalog:all'
  | 'catalog:low'
  | 'sales:pos'
  | 'sales:invoices'
  | 'payments:history'
  | 'payments:dues'
  | 'expenses:list'
  | 'expenses:add'
  | 'reports'
  | 'settings';

export function App() {

  const [activeView, setActiveView] = useState<ViewKey>('home');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    sales: true,
    catalog: false,
    payments: false,
    expenses: false,
  });
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [settings, setSettings] = useState<Settings | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [activeReceipt, setActiveReceipt] = useState<InvoiceDetail | null>(null);
  const [loadError, setLoadError] = useState('');

  const loadCoreData = async () => {
    try {
      const [s, p, c] = await Promise.all([
        api.get<Settings>('/api/settings'),
        api.get<Product[]>('/api/products'),
        api.get<Customer[]>('/api/customers'),
      ]);
      setSettings(s);
      setProducts(p);
      setCustomers(c);
      setLoadError('');
    } catch (err) {
      setLoadError((err as Error).message);
    }
  };

  useEffect(() => {
    loadCoreData();
  }, []);

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <div className="max-w-md rounded-2xl bg-white p-6 text-center shadow-md space-y-3">
          <h1 className="text-lg font-bold text-rose-600">Cannot connect to POS Server</h1>
          <p className="text-sm text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={loadCoreData}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm font-medium text-slate-500">
        Loading Retail Billing POS...
      </div>
    );
  }

  const lowStockCount = products.filter((p) => p.stock_qty <= p.low_stock_threshold).length;

  const navigate = (view: string) => {
    const v = view as ViewKey;
    setActiveView(v);
    if (v.startsWith('catalog:')) setExpandedGroups((g) => ({ ...g, catalog: true }));
    if (v.startsWith('sales:')) setExpandedGroups((g) => ({ ...g, sales: true }));
    if (v.startsWith('payments:')) setExpandedGroups((g) => ({ ...g, payments: true }));
    if (v.startsWith('expenses:')) setExpandedGroups((g) => ({ ...g, expenses: true }));
    setSidebarOpen(false);
  };

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const navLinkClass = (active: boolean) =>
    `flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
      active
        ? 'bg-white/12 text-white font-semibold'
        : 'text-slate-300 hover:bg-white/6 hover:text-white'
    }`;

  const subLinkClass = (active: boolean) =>
    `flex w-full items-center justify-between rounded-lg py-2 pl-10 pr-3 text-xs font-medium transition ${
      active ? 'bg-emerald-500/20 text-emerald-300 font-semibold' : 'text-slate-400 hover:text-white'
    }`;

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 md:flex">
      {/* Mobile Header */}
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between bg-[#1b1e36] px-4 text-white md:hidden">
        <div className="flex items-center gap-2.5">
          <svg viewBox="0 0 24 24" className="h-6 w-6 text-white" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 3v18M3.6 9l16.8 6M20.4 9L3.6 15" />
          </svg>
          <span className="text-base font-bold">Billing</span>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen((v) => !v)}
          className="rounded-lg p-2 text-slate-200 hover:bg-white/10"
          aria-label="Toggle Menu"
        >
          {sidebarOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="no-print fixed inset-0 z-30 bg-slate-900/50 md:hidden"
        />
      )}

      {/* Dark Navy Left Sidebar (Matching Reference Menu) */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col bg-[#1b1e36] text-white transition-transform duration-200 md:sticky md:top-0 md:h-screen md:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 3v18M3.6 9l16.8 6M20.4 9L3.6 15" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="text-lg font-semibold leading-tight tracking-tight">Billing</div>
            <div className="truncate text-[11px] text-slate-400">{settings.shopName}</div>
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
          {/* Group 1: Home, Customers, Product Catalog */}
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => navigate('home')}
              className={navLinkClass(activeView === 'home')}
            >
              <span className="flex items-center gap-3">
                <Home className="h-4 w-4 text-slate-300" />
                <span>Home</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate('customers')}
              className={navLinkClass(activeView === 'customers')}
            >
              <span className="flex items-center gap-3">
                <Users className="h-4 w-4 text-slate-300" />
                <span>Customers</span>
              </span>
            </button>

            <div>
              <button
                type="button"
                onClick={() => toggleGroup('catalog')}
                className={navLinkClass(activeView.startsWith('catalog:'))}
              >
                <span className="flex items-center gap-3">
                  <ShoppingBag className="h-4 w-4 text-slate-300" />
                  <span>Product Catalog</span>
                </span>
                {expandedGroups.catalog ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                )}
              </button>
              {expandedGroups.catalog && (
                <div className="mt-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => navigate('catalog:all')}
                    className={subLinkClass(activeView === 'catalog:all')}
                  >
                    <span>All Products</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('catalog:low')}
                    className={subLinkClass(activeView === 'catalog:low')}
                  >
                    <span>Low Stock</span>
                    {lowStockCount > 0 && (
                      <span className="rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        {lowStockCount}
                      </span>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Group 2: Sales, Payments */}
          <div className="space-y-1 border-t border-white/8 pt-3">
            <div>
              <button
                type="button"
                onClick={() => toggleGroup('sales')}
                className={navLinkClass(activeView.startsWith('sales:'))}
              >
                <span className="flex items-center gap-3">
                  <ShoppingCart className="h-4 w-4 text-slate-300" />
                  <span>Sales</span>
                </span>
                {expandedGroups.sales ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                )}
              </button>
              {expandedGroups.sales && (
                <div className="mt-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => navigate('sales:pos')}
                    className={subLinkClass(activeView === 'sales:pos')}
                  >
                    <span>POS Billing Counter</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('sales:invoices')}
                    className={subLinkClass(activeView === 'sales:invoices')}
                  >
                    <span>Bills & Returns</span>
                  </button>
                </div>
              )}
            </div>

            <div>
              <button
                type="button"
                onClick={() => toggleGroup('payments')}
                className={navLinkClass(activeView.startsWith('payments:'))}
              >
                <span className="flex items-center gap-3">
                  <Banknote className="h-4 w-4 text-slate-300" />
                  <span>Payments</span>
                </span>
                {expandedGroups.payments ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                )}
              </button>
              {expandedGroups.payments && (
                <div className="mt-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => navigate('payments:history')}
                    className={subLinkClass(activeView === 'payments:history')}
                  >
                    <span>Payment History</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('payments:dues')}
                    className={subLinkClass(activeView === 'payments:dues')}
                  >
                    <span>Collect Dues</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Group 3: Expenses */}
          <div className="space-y-1 border-t border-white/8 pt-3">
            <div>
              <button
                type="button"
                onClick={() => toggleGroup('expenses')}
                className={navLinkClass(activeView.startsWith('expenses:'))}
              >
                <span className="flex items-center gap-3">
                  <Receipt className="h-4 w-4 text-slate-300" />
                  <span>Expenses</span>
                </span>
                {expandedGroups.expenses ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                )}
              </button>
              {expandedGroups.expenses && (
                <div className="mt-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => navigate('expenses:list')}
                    className={subLinkClass(activeView === 'expenses:list')}
                  >
                    <span>All Expenses</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('expenses:add')}
                    className={subLinkClass(activeView === 'expenses:add')}
                  >
                    <span>Add Expense</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Group 4: Reports & Admin Settings (Time Tracking & Events intentionally excluded) */}
          <div className="space-y-1 border-t border-white/8 pt-3">
            <button
              type="button"
              onClick={() => navigate('reports')}
              className={navLinkClass(activeView === 'reports')}
            >
              <span className="flex items-center gap-3">
                <BarChart2 className="h-4 w-4 text-slate-300" />
                <span>Reports</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate('settings')}
              className={navLinkClass(activeView === 'settings')}
            >
              <span className="flex items-center gap-3">
                <SettingsIcon className="h-4 w-4 text-slate-300" />
                <span>Settings</span>
              </span>
            </button>
          </div>
        </nav>

        {/* Sidebar Footer */}
        <div className="border-t border-white/10 p-3">
          <div className="rounded-xl bg-white/6 px-3 py-2.5">
            <div className="truncate text-xs font-bold text-white">Counter POS</div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="min-w-0 flex-1 p-3 sm:p-4">
        {activeView === 'home' && (
          <HomeView
            settings={settings}
            products={products}
            customers={customers}
            onNavigate={navigate}
          />
        )}
        {activeView === 'customers' && (
          <CustomersView
            settings={settings}
            customers={customers}
            onDataChanged={loadCoreData}
          />
        )}
        {(activeView === 'catalog:all' || activeView === 'catalog:low') && (
          <InventoryView
            settings={settings}
            products={products}
            isAdmin={true}
            initialLowStock={activeView === 'catalog:low'}
            onDataChanged={loadCoreData}
          />
        )}
        {activeView === 'sales:pos' && (
          <PosView
            settings={settings}
            products={products}
            customers={customers}
            onDataChanged={loadCoreData}
            onInvoiceCreated={(inv) => setActiveReceipt(inv)}
          />
        )}
        {activeView === 'sales:invoices' && (
          <InvoicesView
            settings={settings}
            onViewReceipt={(inv) => setActiveReceipt(inv)}
            onDataChanged={loadCoreData}
          />
        )}
        {(activeView === 'payments:history' || activeView === 'payments:dues') && (
          <PaymentsView
            settings={settings}
            customers={customers}
            initialSubTab={activeView === 'payments:dues' ? 'dues' : 'history'}
            onDataChanged={loadCoreData}
          />
        )}
        {(activeView === 'expenses:list' || activeView === 'expenses:add') && (
          <ExpensesView
            settings={settings}
            isAdmin={true}
            initialOpenAdd={activeView === 'expenses:add'}
          />
        )}
        {activeView === 'reports' && <ReportsView settings={settings} />}
        {activeView === 'settings' && (
          <SettingsView
            settings={settings}
            onSettingsSaved={(next) => setSettings(next)}
          />
        )}
      </main>

      {activeReceipt && (
        <ReceiptPreviewModal
          invoice={activeReceipt}
          settings={settings}
          onClose={() => setActiveReceipt(null)}
        />
      )}
    </div>
  );
}

export default App;
