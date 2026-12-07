import type { CartItem } from './types';

const TOKEN_KEY = 'retail_pos_auth_token';
let unauthorizedHandler: (() => void) | null = null;

export function getAuthToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setAuthToken(token: string) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/api/auth/login') {
    setAuthToken('');
    if (unauthorizedHandler) unauthorizedHandler();
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  get: <T>(url: string) => request<T>(url),
  post: <T>(url: string, body: unknown) =>
    request<T>(url, { method: 'POST', body: JSON.stringify(body) }),
  put: <T>(url: string, body: unknown) =>
    request<T>(url, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(url: string, body: unknown) =>
    request<T>(url, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(url: string) => request<T>(url, { method: 'DELETE' }),
};

export function formatMoney(cents: number, symbol = '₹'): string {
  const neg = cents < 0;
  const abs = Math.abs(cents) / 100;
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${neg ? '-' : ''}${symbol}${formatted}`;
}

export function formatTaxRate(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2)}%`;
}

export function formatDateTime(value?: string | null): string {
  if (!value) return '-';
  const normalized =
    value.includes(' ') && !value.includes('T') ? value.replace(' ', 'T') : value;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

export function parseMajorToCents(val: string | number): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

/**
 * Reads an uploaded UPI screenshot file and downscales oversized photos
 * so receipts stay fast and compact inside SQLite.
 */
export function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, WEBP)'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (rawDataUrl.length <= 450_000) {
        resolve(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        const maxWidth = 1000;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Mirrors server/billingMath.js for live cart preview before checkout.
 */
export function previewCartTotals(
  items: CartItem[],
  discountType: 'NONE' | 'PERCENT' | 'FLAT',
  discountValue: number,
  taxInclusive: boolean,
  taxMode: 'GST' | 'SINGLE',
  autoRoundOff: boolean
) {
  if (items.length === 0) {
    return {
      subtotalCents: 0,
      discountCents: 0,
      taxCents: 0,
      cgstCents: 0,
      sgstCents: 0,
      roundOffCents: 0,
      totalCents: 0,
    };
  }

  const baseLines = items.map((item) => {
    const grossCents = Math.round(item.qty * item.unitPriceCents);
    const itemDiscount = Math.min(Math.max(0, Math.round(item.discountCents || 0)), grossCents);
    return {
      ...item,
      grossCents,
      itemDiscount,
      afterItemDiscount: grossCents - itemDiscount,
    };
  });

  const preSum = baseLines.reduce((s, l) => s + l.afterItemDiscount, 0);
  let invDiscount = 0;
  if (discountType === 'PERCENT' && discountValue > 0) {
    invDiscount = Math.round((preSum * Math.min(100, discountValue)) / 100);
  } else if (discountType === 'FLAT' && discountValue > 0) {
    invDiscount = Math.min(preSum, Math.round(discountValue));
  }

  const allocated = new Array(baseLines.length).fill(0);
  if (invDiscount > 0 && preSum > 0) {
    let assigned = 0;
    let maxIdx = 0;
    for (let i = 0; i < baseLines.length; i++) {
      if (baseLines[i].afterItemDiscount > baseLines[maxIdx].afterItemDiscount) maxIdx = i;
      const share = Math.floor((invDiscount * baseLines[i].afterItemDiscount) / preSum);
      allocated[i] = share;
      assigned += share;
    }
    allocated[maxIdx] += invDiscount - assigned;
  }

  let subtotalCents = 0;
  let discountCents = 0;
  let taxCents = 0;
  let rawTotalCents = 0;

  baseLines.forEach((line, i) => {
    const combinedDisc = Math.min(line.grossCents, line.itemDiscount + allocated[i]);
    const net = line.grossCents - combinedDisc;
    let taxable = net;
    let tax = 0;
    let total = net;
    if (taxInclusive) {
      taxable = Math.round((net * 10000) / (10000 + line.taxRateBps));
      tax = net - taxable;
      total = net;
    } else {
      taxable = net;
      tax = Math.round((net * line.taxRateBps) / 10000);
      total = taxable + tax;
    }
    subtotalCents += taxable;
    discountCents += combinedDisc;
    taxCents += tax;
    rawTotalCents += total;
  });

  const cgstCents = taxMode === 'GST' ? Math.floor(taxCents / 2) : 0;
  const sgstCents = taxMode === 'GST' ? taxCents - cgstCents : 0;
  let roundOffCents = 0;
  let totalCents = rawTotalCents;
  if (autoRoundOff) {
    const rounded = Math.round(rawTotalCents / 100) * 100;
    roundOffCents = rounded - rawTotalCents;
    totalCents = rounded;
  }

  return { subtotalCents, discountCents, taxCents, cgstCents, sgstCents, roundOffCents, totalCents };
}
