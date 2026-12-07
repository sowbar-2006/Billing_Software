import { useState } from 'react';
import { Lock, User as UserIcon, ShoppingBag, Store } from 'lucide-react';
import type { User } from '../types';
import { api, setAuthToken } from '../api';

interface Props {
  onLoginSuccess: (user: User) => void;
}

export function LoginView({ onLoginSuccess }: Props) {
  const [username, setUsername] = useState('cashier');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const performLogin = async (u: string, p: string) => {
    setError('');
    setLoading(true);
    try {
      const data = await api.post<{ token: string; user: User }>('/api/auth/login', {
        username: u,
        password: p,
      });
      setAuthToken(data.token);
      onLoginSuccess(data.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLogin(username, password);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#14172b] p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="bg-[#1b1e36] px-6 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-md">
              <Store className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold tracking-tight">Billing POS</h1>
              <p className="text-xs text-slate-300">
                Cashier Counter Sign In
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600">Username</label>
            <div className="relative mt-1">
              <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="cashier"
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm font-medium focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600">Password</label>
            <div className="relative mt-1">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter cashier password"
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm font-medium focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>

          {/* Single Cashier Quick Login */}
          <div className="border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setUsername('cashier');
                setPassword('cashier123');
                performLogin('cashier', 'cashier123');
              }}
              className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-left transition hover:border-emerald-500 hover:bg-emerald-50/40"
            >
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="h-5 w-5 text-emerald-600" />
                <div>
                  <div className="text-xs font-bold text-slate-900">Quick Cashier Login</div>
                  <div className="text-[11px] text-slate-500">Username: cashier • Pass: cashier123</div>
                </div>
              </div>
              <span className="text-xs font-bold text-emerald-700">Enter →</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
