import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Smartphone,
  Search,
  Receipt as ReceiptIcon,
  MessageSquare,
} from 'lucide-react';
import { BusinessSettings, Payment, Receipt, Task, User } from '../../types';
import { apiFetch, formatDateTime, formatKes } from '../../utils/api';

interface Props {
  payments: Payment[];
  tasks: Task[];
  receipts?: Receipt[];
  user: User;
  token: string;
  settings: BusinessSettings;
  onRefresh: () => void;
  onPayTask: (task: Task) => void;
  onOpenReceiptModal?: (receipt: Receipt) => void;
}

type StatusTab = 'All' | 'Pending' | 'Approved' | 'Declined';

function getDisplayStatus(status: Payment['status']): 'Approved' | 'Pending' | 'Declined' {
  if (status === 'Confirmed') return 'Approved';
  if (status === 'Rejected') return 'Declined';
  return 'Pending';
}

function getFeedbackText(p: Payment): string {
  if (p.admin_feedback && p.admin_feedback.trim()) return p.admin_feedback.trim();
  if (p.rejection_reason && p.rejection_reason.trim()) return p.rejection_reason.trim();
  if (p.status === 'Confirmed') return 'Payment verified and approved on M-PESA PayBill.';
  if (p.status === 'Rejected') return 'Payment declined — could not verify transaction on PayBill.';
  return 'Submitted — pending Administrator confirmation.';
}

export const PaymentsAndMpesaView: React.FC<Props> = ({
  payments,
  tasks,
  receipts = [],
  user,
  token,
  settings,
  onRefresh,
  onPayTask,
  onOpenReceiptModal,
}) => {
  const isManager = ['super_admin', 'admin', 'manager'].includes(user.role);
  const [statusFilter, setStatusFilter] = useState<StatusTab>('All');
  const [search, setSearch] = useState('');
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<number, string>>({});
  const [tableEditingId, setTableEditingId] = useState<number | null>(null);
  const [tableFeedback, setTableFeedback] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      const display = getDisplayStatus(p.status);
      const sOk = statusFilter === 'All' || display === statusFilter;
      const q = search.trim().toLowerCase();
      const qOk =
        !q ||
        p.order_number.toLowerCase().includes(q) ||
        (p.task_number || '').toLowerCase().includes(q) ||
        (p.mpesa_code || '').toLowerCase().includes(q) ||
        p.customer_name.toLowerCase().includes(q) ||
        p.customer_phone.toLowerCase().includes(q);
      return sOk && qOk;
    });
  }, [payments, statusFilter, search]);

  const pendingPayments = useMemo(
    () => payments.filter((p) => p.status === 'Pending Verification'),
    [payments]
  );
  const approvedPayments = useMemo(
    () => payments.filter((p) => p.status === 'Confirmed'),
    [payments]
  );
  const declinedPayments = useMemo(
    () => payments.filter((p) => p.status === 'Rejected'),
    [payments]
  );

  async function handleConfirmDecision(
    paymentId: number,
    action: 'approve' | 'pending' | 'reject',
    customFeedback?: string
  ) {
    setErr('');
    setMsg('');
    const rawDraft = (customFeedback !== undefined ? customFeedback : feedbackDrafts[paymentId] || '').trim();
    const defaultFeedback =
      action === 'approve'
        ? `Payment verified and approved on M-PESA PayBill ${settings.paybill_number}.`
        : action === 'pending'
        ? `Payment is pending verification against PayBill ${settings.paybill_number}.`
        : `Payment declined — transaction could not be verified on PayBill ${settings.paybill_number}.`;
    const draft = rawDraft || defaultFeedback;
    try {
      await apiFetch(
        `/api/payments/${paymentId}/verify`,
        {
          method: 'POST',
          body: JSON.stringify({
            action,
            admin_feedback: draft,
            rejection_reason: action === 'reject' ? draft : '',
          }),
        },
        token
      );
      setFeedbackDrafts((prev) => {
        const next = { ...prev };
        delete next[paymentId];
        return next;
      });
      setTableEditingId(null);
      setTableFeedback('');
      setMsg(
        action === 'approve'
          ? 'Payment marked Approved, official receipt issued, and feedback displayed to customer.'
          : action === 'pending'
          ? 'Payment kept Pending and admin feedback sent to customer.'
          : 'Payment marked Declined and reason displayed to customer.'
      );
      onRefresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  const unpaidTasks = tasks.filter((t) => t.balance_due > 0 && t.status !== 'Cancelled');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {isManager ? 'Admin Payment Confirmation & M-PESA Ledger' : 'M-PESA Payments & Admin Confirmation Status'}
          </h2>
          <p className="text-xs text-slate-500">
            PayBill {settings.paybill_number} · Account {settings.account_number} · Track Approved, Pending, and Declined confirmations with Administrator feedback.
          </p>
        </div>
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
          {err}
        </div>
      )}

      {/* Payment Status Summary Strip */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-xl border border-emerald-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Payment Approved</div>
          <div className="mt-1 font-mono text-lg font-bold text-emerald-700 tabular-nums">
            {approvedPayments.length} ({formatKes(approvedPayments.reduce((s, p) => s + Number(p.amount || 0), 0))})
          </div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Payment Pending</div>
          <div className="mt-1 font-mono text-lg font-bold text-amber-700 tabular-nums">
            {pendingPayments.length} ({formatKes(pendingPayments.reduce((s, p) => s + Number(p.amount || 0), 0))})
          </div>
        </div>
        <div className="rounded-xl border border-red-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Payment Declined</div>
          <div className="mt-1 font-mono text-lg font-bold text-red-700 tabular-nums">
            {declinedPayments.length} ({formatKes(declinedPayments.reduce((s, p) => s + Number(p.amount || 0), 0))})
          </div>
        </div>
      </div>

      {/* Customer Payment Confirmation Feedback Feed */}
      {!isManager && payments.length > 0 && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Administrator Confirmation & Feedback</h3>
            <p className="text-xs text-slate-500">
              Latest status and feedback from the Administrator on your submitted M-PESA payments.
            </p>
          </div>
          <div className="space-y-2.5">
            {payments.slice(0, 6).map((p) => {
              const display = getDisplayStatus(p.status);
              const matchedReceipt = p.receipt_number
                ? receipts.find((r) => r.receipt_number === p.receipt_number)
                : undefined;
              const linkedTask = tasks.find((t) => t.id === p.task_id || t.order_number === p.order_number);

              return (
                <div
                  key={p.id}
                  className={`rounded-lg border p-3.5 text-xs ${
                    display === 'Approved'
                      ? 'border-emerald-200 bg-emerald-50/60'
                      : display === 'Declined'
                      ? 'border-red-200 bg-red-50/60'
                      : 'border-amber-200 bg-amber-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-bold ${
                          display === 'Approved'
                            ? 'text-emerald-800'
                            : display === 'Declined'
                            ? 'text-red-700'
                            : 'text-amber-800'
                        }`}
                      >
                        {display === 'Approved' && <CheckCircle2 className="h-3.5 w-3.5" />}
                        {display === 'Pending' && <Clock className="h-3.5 w-3.5" />}
                        {display === 'Declined' && <XCircle className="h-3.5 w-3.5" />}
                        Payment {display}
                      </span>
                      <span className="font-mono font-semibold text-slate-900">
                        · {p.mpesa_code || 'Cash'} · {formatKes(p.amount)}
                      </span>
                      <span className="text-slate-600">
                        · {p.task_number || p.order_number}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-500">
                      {p.verified_at ? `Updated ${formatDateTime(p.verified_at)}` : `Submitted ${formatDateTime(p.created_at)}`}
                    </span>
                  </div>

                  <div className="mt-2 flex items-start gap-2 rounded-md border border-slate-200/80 bg-white/90 px-3 py-2 text-slate-800">
                    <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <div>
                      <span className="font-semibold text-slate-700">Admin Feedback: </span>
                      <span>{getFeedbackText(p)}</span>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {display === 'Approved' && matchedReceipt && onOpenReceiptModal && (
                      <button
                        type="button"
                        onClick={() => onOpenReceiptModal(matchedReceipt)}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50"
                      >
                        <ReceiptIcon className="h-3 w-3" />
                        View Receipt ({matchedReceipt.receipt_number})
                      </button>
                    )}
                    {display === 'Declined' && linkedTask && linkedTask.balance_due > 0 && (
                      <button
                        type="button"
                        onClick={() => onPayTask(linkedTask)}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                      >
                        <Smartphone className="h-3 w-3" />
                        Resubmit M-PESA Code
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Admin Payment Confirmation Queue for Managers/Admins */}
      {isManager && pendingPayments.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-5">
          <div>
            <h3 className="text-sm font-bold text-amber-950">
              Admin Payment Confirmation Queue ({pendingPayments.length} Pending)
            </h3>
            <p className="text-xs text-amber-800">
              Verify each M-PESA submission against PayBill {settings.paybill_number}, enter feedback for the customer, and select Approved, Pending, or Declined.
            </p>
          </div>

          <div className="mt-4 space-y-3">
            {pendingPayments.map((p) => (
              <div key={p.id} className="space-y-3 rounded-xl border border-amber-200 bg-white p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">{p.mpesa_code || 'NO CODE'}</span>
                      <span className="font-mono font-bold text-emerald-700">{formatKes(p.amount)}</span>
                      <span className="text-slate-500">
                        · {p.task_number || p.order_number} {p.task_title ? `(${p.task_title})` : ''}
                      </span>
                    </div>
                    <div className="text-slate-700">
                      Customer: <strong>{p.customer_name}</strong> · Sender Phone:{' '}
                      <span className="font-mono">{p.sender_phone || p.customer_phone}</span> · PayBill{' '}
                      <span className="font-mono">{p.paybill_used || settings.paybill_number}</span> / Acc{' '}
                      <span className="font-mono">{p.account_used || settings.account_number}</span>
                    </div>
                    {p.admin_feedback && (
                      <div className="text-[11px] font-medium text-amber-800">
                        Current Pending Feedback: {p.admin_feedback}
                      </div>
                    )}
                    {p.mpesa_sms_raw && (
                      <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-700">
                        {p.mpesa_sms_raw}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2.5 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-500">Quick Feedback:</span>
                    {[
                      `Verified on PayBill ${settings.paybill_number}`,
                      'Checking M-PESA statement — hold on',
                      `Code not found on PayBill ${settings.paybill_number}`,
                      'Amount sent is below required deposit',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() =>
                          setFeedbackDrafts((prev) => ({ ...prev, [p.id]: preset }))
                        }
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={feedbackDrafts[p.id] ?? p.admin_feedback ?? ''}
                      onChange={(e) =>
                        setFeedbackDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      placeholder="Optional custom admin feedback to customer..."
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleConfirmDecision(p.id, 'approve')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve Payment
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmDecision(p.id, 'pending')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        Keep Pending
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmDecision(p.id, 'reject')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-700 hover:bg-red-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Decline Payment
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Outstanding Tasks Quick Pay */}
      {unpaidTasks.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-semibold text-slate-700">Orders with Outstanding Balance</div>
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {unpaidTasks.slice(0, 6).map((t) => {
              const depReq = Number(t.deposit_required || Math.round(t.total_amount * 0.5));
              const depRem = Number(t.deposit_remaining ?? Math.max(0, depReq - t.amount_paid));
              return (
                <div key={t.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="min-w-0 pr-2">
                    <div className="font-mono font-bold text-slate-900">{t.task_number}</div>
                    <div className="truncate text-slate-600">{t.title}</div>
                    <div className="font-mono font-semibold text-amber-700">
                      {depRem > 0 ? `50% Dep Due: ${formatKes(depRem)} · ` : ''}Bal: {formatKes(t.balance_due)}
                    </div>
                    {Number(t.pending_amount || 0) > 0 && (
                      <div className="font-mono text-[11px] font-semibold text-amber-600">
                        Pending Conf: {formatKes(Number(t.pending_amount))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onPayTask(t)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    {depRem > 0 ? 'Pay 50% Deposit' : 'Submit M-PESA'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Payments Ledger with Filter & Search */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100 p-1">
            {(['All', 'Pending', 'Approved', 'Declined'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`whitespace-nowrap rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <div className="relative w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, order, phone..."
              className="w-full rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs"
            />
          </div>
        </div>

        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Order / Task</th>
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">Method & Code</th>
              <th className="px-4 py-3 text-right font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Payment Status</th>
              <th className="px-4 py-3 font-medium">Admin Feedback</th>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 text-right font-medium">{isManager ? 'Admin Confirmation' : 'Receipt'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredPayments.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                  No payments match the selected filter.
                </td>
              </tr>
            ) : (
              filteredPayments.map((p) => {
                const display = getDisplayStatus(p.status);
                const matchedReceipt = p.receipt_number
                  ? receipts.find((r) => r.receipt_number === p.receipt_number)
                  : undefined;

                return (
                  <React.Fragment key={p.id}>
                    <tr>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-900">
                        <div>{p.order_number}</div>
                        {p.task_number && <div className="text-[11px] font-normal text-slate-500">{p.task_number}</div>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{p.customer_name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{p.customer_phone}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-900">{p.mpesa_code || 'Cash Counter'}</div>
                        <div className="text-[11px] text-slate-500">
                          {p.method === 'mpesa_paybill' ? `PayBill ${p.paybill_used || settings.paybill_number}` : p.method}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {formatKes(p.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            display === 'Approved'
                              ? 'text-emerald-700'
                              : display === 'Declined'
                              ? 'text-red-600'
                              : 'text-amber-700'
                          }`}
                        >
                          {display === 'Approved' && <CheckCircle2 className="h-3.5 w-3.5" />}
                          {display === 'Pending' && <Clock className="h-3.5 w-3.5" />}
                          {display === 'Declined' && <XCircle className="h-3.5 w-3.5" />}
                          {display}
                        </span>
                        {p.verified_at && (
                          <div className="text-[11px] text-slate-500">{formatDateTime(p.verified_at)}</div>
                        )}
                      </td>
                      <td className="max-w-xs px-4 py-3 text-slate-700">
                        {getFeedbackText(p)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                        {formatDateTime(p.created_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isManager ? (
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            {p.status !== 'Confirmed' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmDecision(p.id, 'approve', p.admin_feedback || undefined)}
                                  className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmDecision(p.id, 'pending', p.admin_feedback || undefined)}
                                  className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                                >
                                  <Clock className="h-3 w-3" />
                                  Pending
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleConfirmDecision(p.id, 'reject', p.admin_feedback || p.rejection_reason || undefined)}
                                  className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                                >
                                  <XCircle className="h-3 w-3" />
                                  Decline
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTableEditingId(tableEditingId === p.id ? null : p.id);
                                    setTableFeedback(p.admin_feedback || p.rejection_reason || '');
                                  }}
                                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                  {tableEditingId === p.id ? 'Close' : 'Feedback'}
                                </button>
                              </>
                            )}
                            {p.status === 'Confirmed' && matchedReceipt && onOpenReceiptModal && (
                              <button
                                type="button"
                                onClick={() => onOpenReceiptModal(matchedReceipt)}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                <ReceiptIcon className="h-3 w-3" />
                                {matchedReceipt.receipt_number}
                              </button>
                            )}
                            {p.status === 'Confirmed' && !matchedReceipt && (
                              <span className="font-mono text-[11px] text-emerald-700">Approved</span>
                            )}
                          </div>
                        ) : matchedReceipt && onOpenReceiptModal ? (
                          <button
                            type="button"
                            onClick={() => onOpenReceiptModal(matchedReceipt)}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <ReceiptIcon className="h-3 w-3" />
                            {matchedReceipt.receipt_number}
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                    {isManager && tableEditingId === p.id && p.status !== 'Confirmed' && (
                      <tr className="bg-slate-50/80">
                        <td colSpan={8} className="space-y-2 px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-medium text-slate-500">Quick Feedback:</span>
                            {[
                              `Verified on PayBill ${settings.paybill_number}`,
                              'Checking M-PESA statement — hold on',
                              `Code not found on PayBill ${settings.paybill_number}`,
                              'Amount sent is below required deposit',
                            ].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setTableFeedback(preset)}
                                className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100"
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={tableFeedback}
                              onChange={(e) => setTableFeedback(e.target.value)}
                              placeholder="Enter feedback to display to the customer..."
                              className="min-w-64 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => handleConfirmDecision(p.id, 'approve', tableFeedback)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConfirmDecision(p.id, 'pending', tableFeedback)}
                              className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                            >
                              <Clock className="h-3 w-3" />
                              Pending
                            </button>
                            <button
                              type="button"
                              onClick={() => handleConfirmDecision(p.id, 'reject', tableFeedback)}
                              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                            >
                              <XCircle className="h-3 w-3" />
                              Decline
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
