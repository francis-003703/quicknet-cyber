import React, { useMemo, useState } from 'react';
import { Download, Eye, RotateCcw, AlertTriangle } from 'lucide-react';
import { BusinessSettings, Receipt, Refund, User } from '../../types';
import { apiFetch, formatDateTime, formatKes } from '../../utils/api';
import { downloadReceiptPdf, downloadRefundReceiptPdf } from '../../utils/pdf';

interface Props {
  receipts: Receipt[];
  refunds: Refund[];
  user: User;
  token: string;
  settings: BusinessSettings;
  onRefresh: () => void;
  onOpenReceiptModal: (receipt: Receipt) => void;
}

const REFUND_STATUSES = [
  'Refund Requested',
  'Under Review',
  'Approved',
  'Rejected',
  'Processing',
  'Refund Initiated',
  'Awaiting Deposit',
  'Refund Completed',
  'Refund Failed',
];

export const ReceiptsAndRefundsView: React.FC<Props> = ({
  receipts,
  refunds,
  user,
  token,
  settings,
  onRefresh,
  onOpenReceiptModal,
}) => {
  const isAdmin = ['super_admin', 'admin'].includes(user.role);
  const [search, setSearch] = useState('');
  const [showRefundModal, setShowRefundModal] = useState(false);

  // Refund Request form
  const [selectedReceiptNo, setSelectedReceiptNo] = useState(receipts[0]?.receipt_number || '');
  const [reqAmount, setReqAmount] = useState(String(receipts[0]?.amount_paid || ''));
  const [eligibility, setEligibility] = useState('Service cancellation before work begins');
  const [reason, setReason] = useState('');
  const [phone, setPhone] = useState(user.phone);
  const [ackTerms, setAckTerms] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  // Admin Refund Edit Modal
  const [editingRefund, setEditingRefund] = useState<Refund | null>(null);
  const [editStatus, setEditStatus] = useState('');
  const [editApprovedAmt, setEditApprovedAmt] = useState('');
  const [editFeeWaived, setEditFeeWaived] = useState(false);
  const [editTxRef, setEditTxRef] = useState('');
  const [editNotes, setEditNotes] = useState('');

  const filteredReceipts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return receipts;
    return receipts.filter(
      (r) =>
        r.receipt_number.toLowerCase().includes(q) ||
        r.mpesa_code.toLowerCase().includes(q) ||
        r.customer_name.toLowerCase().includes(q) ||
        r.order_number.toLowerCase().includes(q)
    );
  }, [receipts, search]);

  const previewAmt = Math.max(0, Number(reqAmount) || 0);
  const previewFee = Math.round(previewAmt * 0.1 * 100) / 100;
  const previewNet = Math.round((previewAmt - previewFee) * 100) / 100;

  async function handleSubmitRefund(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setMsg('');
    const rcp = receipts.find((r) => r.receipt_number === selectedReceiptNo);
    try {
      await apiFetch(
        '/api/refunds',
        {
          method: 'POST',
          body: JSON.stringify({
            receipt_number: selectedReceiptNo,
            order_number: rcp?.order_number || '',
            mpesa_code: rcp?.mpesa_code || 'CASH',
            requested_amount: Number(reqAmount),
            eligibility_type: eligibility,
            reason,
            customer_phone: phone,
            terms_acknowledged: ackTerms,
          }),
        },
        token
      );
      setShowRefundModal(false);
      setReason('');
      setAckTerms(false);
      setMsg('Refund request submitted. Processing begins subject to QuickNet refund policy.');
      onRefresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function handleAdminUpdateRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRefund) return;
    setErr('');
    try {
      await apiFetch(
        `/api/refunds/${editingRefund.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: editStatus,
            approved_amount: Number(editApprovedAmt),
            fee_waived: editFeeWaived,
            refund_tx_ref: editTxRef,
            admin_notes: editNotes,
          }),
        },
        token
      );
      setEditingRefund(null);
      setMsg('Refund status and audit trail updated.');
      onRefresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Receipts & Refund Management</h2>
          <p className="text-xs text-slate-500">
            Search verified receipts, download A4/thermal PDFs, and track 10%-fee refunds (24h processing + 12h deposit).
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const first = receipts[0];
            if (first) {
              setSelectedReceiptNo(first.receipt_number);
              setReqAmount(String(first.amount_paid));
            }
            setShowRefundModal(true);
          }}
          disabled={receipts.length === 0}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Request Refund
        </button>
      </div>

      {/* Mandatory Policy Display */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-700">
        <span className="font-bold text-slate-900">QuickNet Refund Policy: </span>
        {settings.refund_policy_text}
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{msg}</div>}
      {err && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{err}</div>}

      {/* Receipts History */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-bold text-slate-900">Verified Receipts ({filteredReceipts.length})</h3>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search RCP-2026... or M-PESA code..."
            className="w-64 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Receipt No</th>
                <th className="px-4 py-3 font-medium">Customer & Order</th>
                <th className="px-4 py-3 font-medium">Service</th>
                <th className="px-4 py-3 font-medium">M-PESA Code</th>
                <th className="px-4 py-3 text-right font-medium">Paid</th>
                <th className="px-4 py-3 text-right font-medium">Balance</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReceipts.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-mono font-bold text-slate-900">{r.receipt_number}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{r.customer_name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{r.order_number} · {r.task_number}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{r.service_description}</td>
                  <td className="px-4 py-3 font-mono text-slate-700">{r.mpesa_code || 'Cash'}</td>
                  <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                    {formatKes(r.amount_paid)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-slate-600 tabular-nums">
                    {formatKes(r.balance_due)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenReceiptModal(r)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3 w-3" />
                        View / Print
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadReceiptPdf(r, settings)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                      >
                        <Download className="h-3 w-3" />
                        PDF
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Refunds Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-bold text-slate-900">Refund Requests & Timeline Tracking ({refunds.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Refund Ref</th>
                <th className="px-4 py-3 font-medium">Receipt & Client</th>
                <th className="px-4 py-3 text-right font-medium">Approved</th>
                <th className="px-4 py-3 text-right font-medium">10% Fee</th>
                <th className="px-4 py-3 text-right font-medium">Net Refund</th>
                <th className="px-4 py-3 font-medium">24h + 12h Deadlines</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {refunds.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-slate-500">No refund requests recorded.</td>
                </tr>
              ) : (
                refunds.map((rf) => (
                  <tr key={rf.id}>
                    <td className="px-4 py-3 font-mono font-bold text-slate-900">{rf.refund_ref}</td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-slate-900">{rf.receipt_number}</div>
                      <div className="text-slate-500">{rf.customer_name} · {rf.customer_phone}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatKes(rf.approved_amount)}</td>
                    <td className="px-4 py-3 text-right font-mono text-amber-700 tabular-nums">{formatKes(rf.processing_fee)}</td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700 tabular-nums">{formatKes(rf.net_refund_amount)}</td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      <div>Process (24h): {formatDateTime(rf.processing_deadline_at)}</div>
                      <div>Deposit (+12h): {formatDateTime(rf.deposit_deadline_at)}</div>
                      {rf.isOverdue && (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-600">
                          <AlertTriangle className="h-3 w-3" /> Overdue
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800">{rf.status}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => downloadRefundReceiptPdf(rf, settings)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50"
                        >
                          <Download className="h-3 w-3" />
                          Refund PDF
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingRefund(rf);
                              setEditStatus(rf.status);
                              setEditApprovedAmt(String(rf.approved_amount));
                              setEditFeeWaived(Boolean(rf.fee_waived));
                              setEditTxRef(rf.refund_tx_ref || '');
                              setEditNotes(rf.admin_notes || '');
                            }}
                            className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                          >
                            Manage
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Refund Request Modal */}
      {showRefundModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Submit Refund Request</h3>
            <form onSubmit={handleSubmitRefund} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700">Select Verified Receipt</label>
                <select
                  value={selectedReceiptNo}
                  onChange={(e) => {
                    setSelectedReceiptNo(e.target.value);
                    const found = receipts.find((x) => x.receipt_number === e.target.value);
                    if (found) setReqAmount(String(found.amount_paid));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                >
                  {receipts.map((r) => (
                    <option key={r.id} value={r.receipt_number}>
                      {r.receipt_number} — {formatKes(r.amount_paid)} ({r.service_description})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Refund Amount Requested (KES)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={reqAmount}
                    onChange={(e) => setReqAmount(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Customer M-PESA Phone</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700">Eligibility Category</label>
                <select
                  value={eligibility}
                  onChange={(e) => setEligibility(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option>Duplicate payment</option>
                  <option>Incorrect payment</option>
                  <option>Service cancellation before work begins</option>
                  <option>Service not delivered</option>
                  <option>Approved service delivery failure</option>
                  <option>Incorrect service charges</option>
                  <option>Other administrator-approved case</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-slate-700">Reason & Supporting Details</label>
                <textarea
                  rows={2}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                <div className="flex justify-between"><span>Requested Refund Amount:</span><strong className="font-mono">{formatKes(previewAmt)}</strong></div>
                <div className="flex justify-between text-amber-700"><span>10% Processing Fee:</span><strong className="font-mono">-{formatKes(previewFee)}</strong></div>
                <div className="flex justify-between text-emerald-700 text-sm font-bold"><span>Expected Net Refund (90%):</span><span className="font-mono">{formatKes(previewNet)}</span></div>
                <div className="pt-1 text-[11px] text-slate-500">
                  Timeline: Up to 24h processing + up to 12h M-PESA deposit (36h total after approval).
                </div>
              </div>

              <label className="flex items-start gap-2 text-xs text-slate-700">
                <input type="checkbox" required checked={ackTerms} onChange={(e) => setAckTerms(e.target.checked)} className="mt-0.5" />
                <span>I acknowledge the QuickNet Refund Policy (10% processing fee and up to 36-hour total timeline after approval).</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowRefundModal(false)} className="rounded-lg border border-slate-200 px-4 py-2 font-medium">Cancel</button>
                <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800">Submit Refund Request</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Refund Review Modal */}
      {editingRefund && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Manage Refund {editingRefund.refund_ref}</h3>
            <form onSubmit={handleAdminUpdateRefund} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700">Refund Status</label>
                  <select value={editStatus} onChange={(e) => setEditStatus(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs">
                    {REFUND_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700">Approved Amount (KES)</label>
                  <input type="number" required value={editApprovedAmt} onChange={(e) => setEditApprovedAmt(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm" />
                </div>
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={editFeeWaived} onChange={(e) => setEditFeeWaived(e.target.checked)} />
                Waive 10% processing fee (Admin Exception)
              </label>
              <div>
                <label className="block font-medium text-slate-700">M-PESA Refund Transaction Reference (Required to Complete)</label>
                <input type="text" value={editTxRef} onChange={(e) => setEditTxRef(e.target.value.toUpperCase())} placeholder="e.g. RFN8K2L9M0" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase" />
              </div>
              <div>
                <label className="block font-medium text-slate-700">Administrator Notes</label>
                <textarea rows={2} value={editNotes} onChange={(e) => setEditNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingRefund(null)} className="rounded-lg border border-slate-200 px-4 py-2 font-medium">Cancel</button>
                <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800">Update Refund</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
