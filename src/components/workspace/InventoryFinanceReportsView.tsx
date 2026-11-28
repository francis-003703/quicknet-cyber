import React, { useEffect, useState } from 'react';
import { Download, Plus, AlertTriangle } from 'lucide-react';
import { BusinessSettings, Expense, InventoryItem, StockMovement, Supplier, User } from '../../types';
import { apiFetch, formatDateTime, formatKes } from '../../utils/api';
import { exportReportCsv, exportReportExcel, exportReportPdf } from '../../utils/pdf';

interface Props {
  mode: 'inventory' | 'finance' | 'reports';
  user: User;
  token: string;
  settings: BusinessSettings;
  onRefresh: () => void;
}

export const InventoryFinanceReportsView: React.FC<Props> = ({
  mode,
  token,
  settings,
  onRefresh,
}) => {
  // Inventory state
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newCat, setNewCat] = useState('Stationery');
  const [newUnit, setNewUnit] = useState('pcs');
  const [newQty, setNewQty] = useState('10');
  const [newCost, setNewCost] = useState('100');
  const [newPrice, setNewPrice] = useState('200');
  const [adjDelta, setAdjDelta] = useState<Record<number, string>>({});

  // Finance state
  const [summary, setSummary] = useState<any>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [expCat, setExpCat] = useState('Electricity');
  const [expDesc, setExpDesc] = useState('');
  const [expAmt, setExpAmt] = useState('');
  const [expVendor, setExpVendor] = useState('');

  // Reports state
  const [reportType, setReportType] = useState('sales');
  const [reportRows, setReportRows] = useState<any[]>([]);
  const [err, setErr] = useState('');

  async function loadAll() {
    setErr('');
    try {
      if (mode === 'inventory') {
        const res = await apiFetch<{ items: InventoryItem[]; movements: StockMovement[]; suppliers: Supplier[] }>(
          '/api/inventory',
          {},
          token
        );
        setItems(res.items);
        setMovements(res.movements);
        setSuppliers(res.suppliers);
      } else if (mode === 'finance') {
        const [sum, exp] = await Promise.all([
          apiFetch('/api/finance/summary', {}, token),
          apiFetch<{ expenses: Expense[] }>('/api/expenses', {}, token),
        ]);
        setSummary(sum);
        setExpenses(exp.expenses);
      } else if (mode === 'reports') {
        const res = await apiFetch<{ rows: any[] }>(`/api/reports/data?type=${reportType}`, {}, token);
        setReportRows(res.rows);
      }
    } catch (e: any) {
      setErr(e.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, [mode, reportType]);

  async function handleAddInventory(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch(
        '/api/inventory',
        {
          method: 'POST',
          body: JSON.stringify({
            sku: newSku,
            name: newName,
            category: newCat,
            unit: newUnit,
            quantity: Number(newQty),
            unit_cost: Number(newCost),
            selling_price: Number(newPrice),
          }),
        },
        token
      );
      setNewSku('');
      setNewName('');
      loadAll();
      onRefresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleAdjustStock(itemId: number, delta: number, type: string) {
    if (!delta) return;
    await apiFetch(
      `/api/inventory/${itemId}/adjust`,
      {
        method: 'POST',
        body: JSON.stringify({
          movement_type: type,
          quantity_delta: delta,
          note: type === 'purchase' ? 'Supplier Restock' : 'Manual Stock Adjustment',
        }),
      },
      token
    );
    setAdjDelta((prev) => ({ ...prev, [itemId]: '' }));
    loadAll();
    onRefresh();
  }

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch(
      '/api/expenses',
      {
        method: 'POST',
        body: JSON.stringify({
          category: expCat,
          description: expDesc,
          amount: Number(expAmt),
          vendor: expVendor,
        }),
      },
      token
    );
    setExpDesc('');
    setExpAmt('');
    setExpVendor('');
    loadAll();
  }

  if (mode === 'inventory') {
    const lowStock = items.filter((i) => i.quantity <= i.reorder_level);
    const totalValuation = items.reduce((s, i) => s + i.quantity * i.unit_cost, 0);

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Stock & Inventory Management</h2>
            <p className="text-xs text-slate-500">
              Printing paper, toners, inks, binding coils, laminating pouches, USB drives, and stationery.
            </p>
          </div>
          <div className="font-mono text-sm font-bold text-slate-900">
            Total Stock Valuation: <span className="text-emerald-700">{formatKes(totalValuation)}</span>
          </div>
        </div>

        {err && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{err}</div>}

        {lowStock.length > 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <strong>Low-Stock Alerts ({lowStock.length}):</strong>{' '}
              {lowStock.map((l) => `${l.name} (${l.quantity} ${l.unit} left)`).join(' · ')}
            </div>
          </div>
        )}

        {/* Add Stock Item */}
        <form onSubmit={handleAddInventory} className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-7">
          <input type="text" required value={newSku} onChange={(e) => setNewSku(e.target.value)} placeholder="SKU" className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono uppercase" />
          <input type="text" required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Product Name" className="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5" />
          <input type="text" required value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="Category" className="rounded-lg border border-slate-300 px-2.5 py-1.5" />
          <input type="number" required value={newQty} onChange={(e) => setNewQty(e.target.value)} placeholder="Qty" className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono" />
          <input type="number" required value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="Sell KES" className="rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono" />
          <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800">
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </form>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">SKU & Item</th>
                <th className="px-4 py-3 font-medium">Supplier</th>
                <th className="px-4 py-3 text-right font-medium">On Hand</th>
                <th className="px-4 py-3 text-right font-medium">Cost</th>
                <th className="px-4 py-3 text-right font-medium">Sell Price</th>
                <th className="px-4 py-3 text-right font-medium">Valuation</th>
                <th className="px-4 py-3 text-right font-medium">Adjust / Restock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{item.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{item.sku} · {item.category}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{item.supplier_name || '—'}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold tabular-nums">
                    <span className={item.quantity <= item.reorder_level ? 'text-red-600' : 'text-slate-900'}>
                      {item.quantity} {item.unit}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatKes(item.unit_cost)}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{formatKes(item.selling_price)}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                    {formatKes(item.quantity * item.unit_cost)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <input
                        type="number"
                        value={adjDelta[item.id] || ''}
                        onChange={(e) => setAdjDelta((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        placeholder="+/-"
                        className="w-16 rounded border border-slate-300 px-2 py-1 text-right font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleAdjustStock(item.id, Number(adjDelta[item.id] || 0), 'purchase')}
                        className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        Apply
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Stock Movements & Suppliers */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Recent Stock Movement History</h3>
            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto text-xs">
              {movements.map((m) => (
                <div key={m.id} className="flex justify-between border-b border-slate-100 pb-2">
                  <div>
                    <div className="font-medium text-slate-900">{m.item_name}</div>
                    <div className="text-slate-500">{m.movement_type} · {m.note || m.reference} · {m.actor_name}</div>
                  </div>
                  <div className={`font-mono font-bold ${m.quantity_delta >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                    {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta} {m.unit}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-bold text-slate-900">Registered Suppliers</h3>
            <div className="mt-3 space-y-2 text-xs">
              {suppliers.map((s) => (
                <div key={s.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="font-semibold text-slate-900">{s.name}</div>
                  <div className="font-mono text-slate-600">{s.phone} · {s.email}</div>
                  <div className="text-slate-500">{s.items_supplied}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'finance') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Financial Management & Profit / Loss</h2>
          <p className="text-xs text-slate-500">
            Confirmed sales only (pending payments excluded) · Refund processing fees tracked separately from net refunds paid.
          </p>
        </div>

        {summary && (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Confirmed Total Revenue</div>
              <div className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
                {formatKes(summary.totalConfirmedRevenue)}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-500">
                M-PESA: {formatKes(summary.mpesaRevenue)} · Cash: {formatKes(summary.cashRevenue)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Gross Profit</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {formatKes(summary.grossProfit)}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-500">
                Direct Costs: {formatKes(summary.directCosts)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Total Expenses</div>
              <div className="mt-1 font-mono text-xl font-bold text-red-600 tabular-nums">
                {formatKes(summary.totalExpenses)}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-500">
                Today: {formatKes(summary.todayExpenses)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Net Profit</div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {formatKes(summary.netProfit)}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-500">
                10% Refund Fees Retained: {formatKes(summary.refundProcessingFeesRetained)}
              </div>
            </div>
          </div>
        )}

        {/* Record Business Expense */}
        <form onSubmit={handleAddExpense} className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-bold text-slate-900">Record Business Expense</h3>
          <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-5">
            <select value={expCat} onChange={(e) => setExpCat(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
              <option>Electricity</option>
              <option>Internet</option>
              <option>Rent</option>
              <option>Printing Materials</option>
              <option>Repairs</option>
              <option>Staff Salaries</option>
              <option>Transport</option>
              <option>Supplier Payment</option>
              <option>Other</option>
            </select>
            <input type="text" required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Description" className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" required value={expAmt} onChange={(e) => setExpAmt(e.target.value)} placeholder="Amount (KES)" className="rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800">
              Record Expense
            </button>
          </div>
        </form>

        {/* Expenses Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Description</th>
                <th className="px-4 py-3 font-medium">Recorded By</th>
                <th className="px-4 py-3 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.map((ex) => (
                <tr key={ex.id}>
                  <td className="px-4 py-3 font-mono">{ex.expense_date}</td>
                  <td className="px-4 py-3 font-medium text-slate-900">{ex.category}</td>
                  <td className="px-4 py-3 text-slate-600">{ex.description}</td>
                  <td className="px-4 py-3 text-slate-500">{ex.recorded_by}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-red-600 tabular-nums">{formatKes(ex.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Reports & Exports
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Business Reports & Exports</h2>
          <p className="text-xs text-slate-500">
            Generate and export Sales, M-PESA Reconciliation, Tasks, Leads, Stock, Expenses, and Refund reports as PDF, Excel, or CSV.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportReportPdf(`QuickNet-${reportType}-report`, reportRows, settings)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" /> Export PDF
          </button>
          <button
            type="button"
            onClick={() => exportReportExcel(`quicknet-${reportType}-report`, reportRows)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
          >
            <Download className="h-3.5 w-3.5" /> Export Excel
          </button>
          <button
            type="button"
            onClick={() => exportReportCsv(`quicknet-${reportType}-report`, reportRows)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-lg bg-slate-100 p-1.5">
        {[
          { id: 'sales', label: 'Sales & M-PESA Reconciliation' },
          { id: 'tasks', label: 'Task Completion & Balances' },
          { id: 'leads', label: 'Leads & Project Pipeline' },
          { id: 'refunds', label: 'Refunds & 10% Fees' },
          { id: 'expenses', label: 'Business Expenses' },
          { id: 'stock', label: 'Stock Valuation' },
        ].map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setReportType(r.id)}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
              reportType === r.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {reportRows.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">No records found for this report.</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                {Object.keys(reportRows[0]).map((k) => (
                  <th key={k} className="px-4 py-3 font-medium whitespace-nowrap">{k}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reportRows.map((row, idx) => (
                <tr key={idx}>
                  {Object.keys(reportRows[0]).map((k) => (
                    <td key={k} className="px-4 py-2.5 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {k.includes('created_at') || k.includes('verified_at') ? formatDateTime(row[k]) : String(row[k] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
