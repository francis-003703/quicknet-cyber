import React, { useMemo, useState } from 'react';
import { Trash2, ShoppingBag, Printer } from 'lucide-react';
import { BusinessSettings, InventoryItem, Receipt, ServiceItem, User } from '../../types';
import { apiFetch, formatKes } from '../../utils/api';

interface Props {
  services: ServiceItem[];
  inventory: InventoryItem[];
  customers: User[];
  token: string;
  settings: BusinessSettings;
  onRefresh: () => void;
  onOpenReceiptModal: (receipt: Receipt) => void;
}

interface CartLine {
  key: string;
  kind: 'service' | 'inventory';
  id: number;
  name: string;
  unit_price: number;
  quantity: number;
}

export const PosView: React.FC<Props> = ({
  services,
  inventory,
  customers,
  token,
  settings,
  onRefresh,
  onOpenReceiptModal,
}) => {
  const [tab, setTab] = useState<'services' | 'products'>('services');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState<string>('');
  const [walkInName, setWalkInName] = useState('Walk-in Customer');
  const [walkInPhone, setWalkInPhone] = useState('0700000000');
  const [discount, setDiscount] = useState('0');
  const [method, setMethod] = useState<'cash' | 'mpesa_paybill' | 'split'>('cash');
  const [mpesaCode, setMpesaCode] = useState('');
  const [cashSplit, setCashSplit] = useState('0');
  const [mpesaSplit, setMpesaSplit] = useState('0');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const quickServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services
      .filter((s) => !q || s.name.toLowerCase().includes(q) || s.category.toLowerCase().includes(q))
      .sort((a, b) => Number(b.is_pos_quick) - Number(a.is_pos_quick));
  }, [services, search]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter(
      (i) => i.selling_price > 0 && (!q || i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q))
    );
  }, [inventory, search]);

  function addToCart(kind: 'service' | 'inventory', id: number, name: string, unitPrice: number) {
    const key = `${kind}:${id}`;
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        return prev.map((c) => (c.key === key ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [...prev, { key, kind, id, name, unit_price: unitPrice, quantity: 1 }];
    });
  }

  const subtotal = cart.reduce((s, c) => s + c.quantity * c.unit_price, 0);
  const discNum = Math.min(subtotal, Math.max(0, Number(discount) || 0));
  const total = Math.max(0, subtotal - discNum);

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    setLoading(true);
    try {
      const selectedCust = customers.find((c) => String(c.id) === customerId);
      const res = await apiFetch<{ receipt: Receipt | null; payment: { status: string } }>(
        '/api/pos/checkout',
        {
          method: 'POST',
          body: JSON.stringify({
            customer_id: selectedCust ? selectedCust.id : null,
            customer_name: selectedCust ? selectedCust.full_name : walkInName,
            customer_phone: selectedCust ? selectedCust.phone : walkInPhone,
            items: cart,
            discount_amount: discNum,
            method,
            cash_amount: Number(cashSplit) || 0,
            mpesa_amount: Number(mpesaSplit) || 0,
            mpesa_code: mpesaCode,
          }),
        },
        token
      );
      setCart([]);
      setDiscount('0');
      setMpesaCode('');
      onRefresh();
      if (res.receipt) {
        onOpenReceiptModal(res.receipt);
      } else {
        setMsg(`POS order logged (${res.payment.status}). An Administrator must manually verify the M-PESA PayBill code in M-PESA & Payments to issue the receipt.`);
      }
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Cyber Café Point of Sale (POS)</h2>
        <p className="text-xs text-slate-500">
          Fast walk-in & account checkout for printing, photocopying, scanning, browsing time, binding, lamination, and stationery.
        </p>
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{msg}</div>}
      {err && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{err}</div>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Catalogue Picker */}
        <div className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTab('services')}
                className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium ${
                  tab === 'services' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Cyber & Digital Services
              </button>
              <button
                type="button"
                onClick={() => setTab('products')}
                className={`whitespace-nowrap rounded-md px-3.5 py-1.5 text-xs font-medium ${
                  tab === 'products' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Shop & Stationery Stock
              </button>
            </div>

            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Quick filter..."
              className="w-56 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
          </div>

          <div className="grid max-h-[540px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
            {tab === 'services'
              ? quickServices.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => addToCart('service', s.id, s.name, s.price_default)}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-emerald-600 transition-colors"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate text-xs font-bold text-slate-900">{s.name}</div>
                      <div className="text-[11px] text-slate-500">{s.category}</div>
                    </div>
                    <div className="shrink-0 font-mono text-xs font-bold text-emerald-700 tabular-nums">
                      {formatKes(s.price_default)}
                    </div>
                  </button>
                ))
              : filteredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addToCart('inventory', p.id, p.name, p.selling_price)}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-emerald-600 transition-colors"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="truncate text-xs font-bold text-slate-900">{p.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        Stock: {p.quantity} {p.unit}
                      </div>
                    </div>
                    <div className="shrink-0 font-mono text-xs font-bold text-emerald-700 tabular-nums">
                      {formatKes(p.selling_price)}
                    </div>
                  </button>
                ))}
          </div>
        </div>

        {/* Right Checkout Cart */}
        <div className="lg:col-span-5">
          <form onSubmit={handleCheckout} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ShoppingBag className="h-4 w-4 text-emerald-700" />
                Current Counter Ticket
              </div>
              {cart.length > 0 && (
                <button type="button" onClick={() => setCart([])} className="text-xs text-red-600 hover:underline">
                  Clear Cart
                </button>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-[11px] font-medium text-slate-600">Customer Account (Optional)</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              >
                <option value="">Walk-in Customer (No Account Required)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.phone})
                  </option>
                ))}
              </select>

              {!customerId && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={walkInName}
                    onChange={(e) => setWalkInName(e.target.value)}
                    placeholder="Walk-in Name"
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="tel"
                    value={walkInPhone}
                    onChange={(e) => setWalkInPhone(e.target.value)}
                    placeholder="Phone"
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              )}
            </div>

            {/* Cart Items */}
            <div className="max-h-52 space-y-2 overflow-y-auto border-y border-slate-200 py-3">
              {cart.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">Select items from the left to add to ticket.</div>
              ) : (
                cart.map((item) => (
                  <div key={item.key} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-slate-900">{item.name}</div>
                    </div>
                    <input
                      type="number"
                      min={1}
                      value={item.quantity}
                      onChange={(e) => {
                        const q = Math.max(1, Number(e.target.value) || 1);
                        setCart((prev) => prev.map((c) => (c.key === item.key ? { ...c, quantity: q } : c)));
                      }}
                      className="w-14 rounded border border-slate-300 px-1.5 py-1 text-center font-mono text-xs"
                    />
                    <input
                      type="number"
                      min={0}
                      value={item.unit_price}
                      onChange={(e) => {
                        const p = Math.max(0, Number(e.target.value) || 0);
                        setCart((prev) => prev.map((c) => (c.key === item.key ? { ...c, unit_price: p } : c)));
                      }}
                      className="w-20 rounded border border-slate-300 px-1.5 py-1 text-right font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setCart((prev) => prev.filter((c) => c.key !== item.key))}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-mono font-medium">{formatKes(subtotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Discount (KES)</span>
                <input
                  type="number"
                  min={0}
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  className="w-24 rounded border border-slate-300 px-2 py-1 text-right font-mono"
                />
              </div>
              <div className="flex items-center justify-between text-base font-bold text-slate-900">
                <span>Total Due</span>
                <span className="font-mono text-emerald-700">{formatKes(total)}</span>
              </div>
            </div>

            {/* Payment Method */}
            <div className="space-y-2.5 border-t border-slate-200 pt-3 text-xs">
              <div className="grid grid-cols-3 gap-1.5">
                {(['cash', 'mpesa_paybill', 'split'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`rounded-lg border py-2 font-medium ${
                      method === m
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {m === 'cash' ? 'Cash' : m === 'mpesa_paybill' ? 'M-PESA' : 'Split'}
                  </button>
                ))}
              </div>

              {(method === 'mpesa_paybill' || method === 'split') && (
                <div className="space-y-2">
                  <div className="text-[11px] text-slate-500">
                    PayBill {settings.paybill_number} · Acc {settings.account_number}
                  </div>
                  <input
                    type="text"
                    required
                    value={mpesaCode}
                    onChange={(e) => setMpesaCode(e.target.value.toUpperCase())}
                    placeholder="M-PESA Transaction Code (e.g. UAB9K7M2P1)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs uppercase"
                  />
                </div>
              )}

              {method === 'split' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-500">Cash Part (KES)</label>
                    <input type="number" value={cashSplit} onChange={(e) => setCashSplit(e.target.value)} className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono" />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500">M-PESA Part (KES)</label>
                    <input type="number" value={mpesaSplit} onChange={(e) => setMpesaSplit(e.target.value)} className="mt-0.5 w-full rounded border border-slate-300 px-2.5 py-1.5 font-mono" />
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || cart.length === 0}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              {loading ? 'Processing...' : 'Complete Sale & Issue Receipt'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
