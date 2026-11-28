import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Upload,
  Download,
  CheckCircle2,
  Clock,
  Smartphone,
  MessageSquare,
  Send,
  AlertTriangle,
  Receipt as ReceiptIcon,
  XCircle,
} from 'lucide-react';
import { BusinessSettings, Receipt, ServiceItem, SupportMessage, Task, TaskMilestone, User } from '../../types';
import { apiFetch, formatDateTime, formatDurationMinutes, formatKes } from '../../utils/api';

interface Props {
  tasks: Task[];
  services: ServiceItem[];
  staffUsers: User[];
  customerUsers?: User[];
  receipts?: Receipt[];
  user: User;
  token: string;
  settings: BusinessSettings;
  onRefresh: () => void;
  onPayTask: (task: Task) => void;
  onOpenReceiptModal?: (receipt: Receipt) => void;
}

const ALL_STATUSES = [
  'New Request',
  'Awaiting Quotation',
  'Quotation Sent',
  'Awaiting Payment',
  'Payment Verification',
  'Paid',
  'In Progress',
  'Awaiting Customer Information',
  'Under Review',
  'Ready for Collection',
  'Completed',
  'Cancelled',
  'Refund Requested',
  'Refunded',
];

export const TasksAndProjectsView: React.FC<Props> = ({
  tasks,
  services,
  staffUsers,
  customerUsers = [],
  receipts = [],
  user,
  token,
  settings,
  onRefresh,
  onPayTask,
  onOpenReceiptModal,
}) => {
  const isStaff = ['super_admin', 'admin', 'manager', 'staff'].includes(user.role);
  const isManager = ['super_admin', 'admin', 'manager'].includes(user.role);
  const whatsappUrl = settings.whatsapp_url || 'https://wa.me/254106128242';
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(tasks[0]?.id || null);
  const [showNewModal, setShowNewModal] = useState(false);

  // New Task Form
  const [newSvcId, setNewSvcId] = useState<number>(services[0]?.id || 1);
  const [newTitle, setNewTitle] = useState('');
  const [newQty, setNewQty] = useState(1);
  const [newUrgent, setNewUrgent] = useState(false);
  const [newQuoteMode, setNewQuoteMode] = useState(false);
  const [newInstructions, setNewInstructions] = useState('');
  const [newClientId, setNewClientId] = useState<number | ''>('');
  const [newClientName, setNewClientName] = useState(user.full_name);
  const [newClientPhone, setNewClientPhone] = useState(user.phone);
  const [newClientEmail, setNewClientEmail] = useState('');
  const [newCustomPrice, setNewCustomPrice] = useState('');
  const [newDiscount, setNewDiscount] = useState('0');
  const [newGovtFee, setNewGovtFee] = useState('0');

  // Staff Edit state
  const [quoteInput, setQuoteInput] = useState('');
  const [discountInput, setDiscountInput] = useState('0');
  const [urgentFeeInput, setUrgentFeeInput] = useState('0');
  const [govtInput, setGovtInput] = useState('0');
  const [titleInput, setTitleInput] = useState('');
  const [qtyInput, setQtyInput] = useState('1');
  const [priorityInput, setPriorityInput] = useState<'Normal' | 'High' | 'Urgent'>('Normal');
  const [deadlineInput, setDeadlineInput] = useState('');
  const [staffNoteInput, setStaffNoteInput] = useState('');
  const [newMilestone, setNewMilestone] = useState('');
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [msgText, setMsgText] = useState('');
  const [msgInternal, setMsgInternal] = useState(false);
  const [busyMsg, setBusyMsg] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [payFeedbackDrafts, setPayFeedbackDrafts] = useState<Record<number, string>>({});

  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      const sOk = statusFilter === 'All' || t.status === statusFilter;
      const q = search.trim().toLowerCase();
      const qOk =
        !q ||
        t.task_number.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.customer_name.toLowerCase().includes(q) ||
        t.service_name.toLowerCase().includes(q);
      return sOk && qOk;
    });
  }, [tasks, statusFilter, search]);

  const activeTask = useMemo(
    () => tasks.find((t) => t.id === selectedId) || filtered[0] || null,
    [tasks, filtered, selectedId]
  );

  async function loadTaskMessages(taskId: number) {
    try {
      const res = await apiFetch<{ messages: SupportMessage[] }>(`/api/messages?task_id=${taskId}`, {}, token);
      setMessages(res.messages);
    } catch {
      setMessages([]);
    }
  }

  function syncStaffInputs(t: Task) {
    setQuoteInput(String(t.quoted_price ?? 0));
    setDiscountInput(String(t.discount_amount ?? 0));
    setUrgentFeeInput(String(t.urgent_fee ?? 0));
    setGovtInput(String(t.govt_charge ?? 0));
    setTitleInput(t.title || '');
    setQtyInput(String(t.quantity || 1));
    setPriorityInput(t.priority || 'Normal');
    setDeadlineInput(t.deadline_at ? String(t.deadline_at).slice(0, 16) : '');
    setStaffNoteInput(t.staff_notes || '');
  }

  useEffect(() => {
    if (activeTask) {
      syncStaffInputs(activeTask);
      loadTaskMessages(activeTask.id);
    }
  }, [activeTask?.id]);

  function selectTask(t: Task) {
    setSelectedId(t.id);
    setSavedNotice('');
    syncStaffInputs(t);
    loadTaskMessages(t.id);
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    setBusyMsg('');
    try {
      const res = await apiFetch<{ task: Task }>(
        '/api/public/walkin-request',
        {
          method: 'POST',
          body: JSON.stringify({
            customer_id: isStaff && newClientId ? Number(newClientId) : undefined,
            customer_name: isStaff ? newClientName : user.full_name,
            customer_phone: isStaff ? newClientPhone : user.phone,
            customer_email: isStaff ? newClientEmail : user.email,
            service_id: newSvcId,
            title: newTitle,
            quantity: newQty,
            is_urgent: newUrgent,
            request_quote: newQuoteMode,
            customer_instructions: newInstructions,
            custom_price: isStaff && newCustomPrice !== '' ? Number(newCustomPrice) : undefined,
            discount_amount: isStaff ? Number(newDiscount) || 0 : undefined,
            govt_charge: isStaff ? Number(newGovtFee) || 0 : undefined,
          }),
        },
        token
      );
      setShowNewModal(false);
      setNewTitle('');
      setNewInstructions('');
      setNewClientId('');
      setNewCustomPrice('');
      setNewDiscount('0');
      setNewGovtFee('0');
      setSelectedId(res.task.id);
      onRefresh();
    } catch (err: any) {
      setBusyMsg(err.message);
    }
  }

  async function patchTask(taskId: number, body: Record<string, any>, notice?: string) {
    setBusyMsg('');
    setSavedNotice('');
    try {
      await apiFetch(`/api/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(body) }, token);
      if (notice) setSavedNotice(notice);
      onRefresh();
    } catch (err: any) {
      setBusyMsg(err.message);
    }
  }

  async function handleTaskPaymentDecision(
    paymentId: number,
    action: 'approve' | 'pending' | 'reject'
  ) {
    setBusyMsg('');
    setSavedNotice('');
    const rawDraft = (payFeedbackDrafts[paymentId] || '').trim();
    const defaultFeedback =
      action === 'approve'
        ? `Payment verified and approved on M-PESA PayBill ${settings.paybill_number}.`
        : action === 'pending'
        ? `Payment is pending verification against PayBill ${settings.paybill_number}.`
        : `Payment declined — transaction could not be verified on PayBill ${settings.paybill_number}.`;
    const feedback = rawDraft || defaultFeedback;
    try {
      await apiFetch(
        `/api/payments/${paymentId}/verify`,
        {
          method: 'POST',
          body: JSON.stringify({
            action,
            admin_feedback: feedback,
            rejection_reason: action === 'reject' ? feedback : '',
          }),
        },
        token
      );
      setPayFeedbackDrafts((prev) => {
        const next = { ...prev };
        delete next[paymentId];
        return next;
      });
      setSavedNotice(
        action === 'approve'
          ? 'Payment Approved & receipt issued to customer.'
          : action === 'pending'
          ? 'Payment marked Pending & feedback displayed to customer.'
          : 'Payment Declined & feedback displayed to customer.'
      );
      onRefresh();
    } catch (err: any) {
      setBusyMsg(err.message);
    }
  }

  async function handleFileUpload(taskId: number, file: File, fileRole: 'customer_upload' | 'staff_delivery') {
    setBusyMsg('');
    const form = new FormData();
    form.append('file', file);
    form.append('file_role', fileRole);
    try {
      await apiFetch(`/api/tasks/${taskId}/files`, { method: 'POST', body: form }, token);
      onRefresh();
    } catch (err: any) {
      setBusyMsg(err.message);
    }
  }

  async function handleFileDownload(fileId: number, originalName: string) {
    try {
      const resp = await fetch(`/api/files/${fileId}/download`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!resp.ok) throw new Error('Download failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = originalName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setBusyMsg(err.message);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTask || !msgText.trim()) return;
    await apiFetch(
      '/api/messages',
      {
        method: 'POST',
        body: JSON.stringify({
          task_id: activeTask.id,
          subject: `Task ${activeTask.task_number}`,
          message: msgText,
          is_internal: msgInternal ? 1 : 0,
        }),
      },
      token
    );
    setMsgText('');
    loadTaskMessages(activeTask.id);
  }

  const milestones: TaskMilestone[] = useMemo(() => {
    if (!activeTask?.milestones_json) return [];
    try {
      return JSON.parse(activeTask.milestones_json);
    } catch {
      return [];
    }
  }, [activeTask]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            {isStaff ? 'Tasks & Client Project Management' : 'My Service Tasks & Projects'}
          </h2>
          <p className="text-xs text-slate-500">
            Track milestones, working-hours deadlines, quotations, deliverables, and M-PESA settlement.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
        >
          <Plus className="h-3.5 w-3.5" />
          New Service Request
        </button>
      </div>

      {busyMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {busyMsg}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search QN-2026..., client, service..."
          className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
        >
          <option value="All">All Statuses ({tasks.length})</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Task List */}
        <div className="space-y-2.5 lg:col-span-5">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              No tasks match your filter. Click <strong>New Service Request</strong> to start.
            </div>
          ) : (
            filtered.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTask(t)}
                className={`w-full rounded-xl border p-4 text-left transition-colors ${
                  activeTask?.id === t.id
                    ? 'border-emerald-600 bg-emerald-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-bold text-slate-900">{t.task_number}</span>
                  <span
                    className={`font-semibold ${
                      t.status === 'Completed'
                        ? 'text-emerald-700'
                        : t.isOverdue
                        ? 'text-red-600'
                        : 'text-slate-700'
                    }`}
                  >
                    {t.status}
                  </span>
                </div>
                <div className="mt-1 truncate text-sm font-semibold text-slate-900">{t.title}</div>
                <div className="mt-1 text-xs text-slate-500">
                  {t.customer_name} · {t.service_name}
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs">
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {t.total_amount > 0
                      ? `${formatKes(t.total_amount)} (50% Dep: ${formatKes(t.deposit_required || Math.round(t.total_amount * 0.5))})`
                      : 'Awaiting Final Price'}
                  </span>
                  <span className="font-mono text-slate-500">
                    {t.progress_pct}% · {t.payment_status}
                  </span>
                </div>
                {Number(t.pending_amount || 0) > 0 && (
                  <div className="mt-1 font-mono text-[11px] font-semibold text-amber-700">
                    Pending Confirmation: {formatKes(Number(t.pending_amount))}
                  </div>
                )}
              </button>
            ))
          )}
        </div>

        {/* Selected Task Detail */}
        <div className="lg:col-span-7">
          {activeTask ? (
            <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-bold text-slate-900">{activeTask.task_number}</span>
                    <span>·</span>
                    <span className="font-mono">{activeTask.order_number}</span>
                    <span>·</span>
                    <span>{activeTask.priority} Priority</span>
                  </div>
                  <h3 className="mt-1 text-lg font-bold text-slate-900">{activeTask.title}</h3>
                  <div className="mt-1 text-xs text-slate-600">
                    Client: <strong>{activeTask.customer_name}</strong> ({activeTask.customer_phone}) · {activeTask.service_name}
                  </div>
                </div>

                <div className="text-right">
                  <div className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                    {activeTask.total_amount > 0 ? formatKes(activeTask.total_amount) : 'Pending Final Price'}
                  </div>
                  <div className="font-mono text-xs text-slate-500">
                    50% Deposit: {formatKes(activeTask.deposit_required || Math.round(activeTask.total_amount * 0.5))} · Paid: {formatKes(activeTask.amount_paid)} · Bal: {formatKes(activeTask.balance_due)}
                  </div>
                </div>
              </div>

              {/* Working-Hours Schedule & Overdue Check */}
              <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <div className="text-slate-500">Est. Completion</div>
                  <div className="mt-0.5 font-medium text-slate-900">
                    {formatDateTime(activeTask.estimated_completion_at)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Remaining Working Time</div>
                  <div className="mt-0.5 flex items-center gap-1 font-medium text-slate-900">
                    {activeTask.isOverdue ? (
                      <span className="inline-flex items-center gap-1 text-red-600">
                        <AlertTriangle className="h-3.5 w-3.5" /> Overdue
                      </span>
                    ) : (
                      <span>
                        <Clock className="mr-1 inline h-3.5 w-3.5 text-emerald-700" />
                        {formatDurationMinutes(activeTask.remainingWorkingMinutes || 0)}
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Assigned Staff</div>
                  <div className="mt-0.5 font-medium text-slate-900">
                    {activeTask.assigned_staff_name || 'Unassigned'}
                  </div>
                </div>
              </div>

              {/* Customer Quotation Approval or M-PESA Mandatory Deposit / Balance CTA */}
              {!isStaff && activeTask.status === 'Quotation Sent' && !activeTask.quotation_approved && activeTask.total_amount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs">
                  <div>
                    <div className="font-bold text-amber-900">
                      Admin Decided Final Price: {formatKes(activeTask.total_amount)} · Mandatory 50% Deposit: {formatKes(activeTask.deposit_required || Math.round(activeTask.total_amount * 0.5))}
                    </div>
                    <div className="text-amber-800">
                      Approve the final price and submit your mandatory 50% deposit via M-PESA PayBill {settings.paybill_number} to begin work.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => patchTask(activeTask.id, { action: 'approve_quote' })}
                      className="rounded-lg bg-slate-900 px-3.5 py-2 font-semibold text-white hover:bg-slate-800"
                    >
                      Approve Price
                    </button>
                    <button
                      type="button"
                      onClick={() => onPayTask(activeTask)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white hover:bg-emerald-800"
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      Pay 50% Deposit
                    </button>
                  </div>
                </div>
              )}

              {activeTask.balance_due > 0 && activeTask.status !== 'Cancelled' && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs">
                  <div>
                    <div className="font-bold text-emerald-900">
                      {Number(activeTask.deposit_remaining ?? Math.max(0, (activeTask.deposit_required || Math.round(activeTask.total_amount * 0.5)) - activeTask.amount_paid)) > 0
                        ? `Mandatory 50% Deposit Due: ${formatKes(activeTask.deposit_remaining ?? Math.max(0, (activeTask.deposit_required || Math.round(activeTask.total_amount * 0.5)) - activeTask.amount_paid))}`
                        : `50% Deposit Settled · Remaining Balance Due: ${formatKes(activeTask.balance_due)}`}
                    </div>
                    <div className="text-emerald-800">
                      PayBill {settings.paybill_number} · Account {settings.account_number} · Total {formatKes(activeTask.total_amount)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-emerald-300 bg-white px-3 py-2 font-semibold text-emerald-800 hover:bg-emerald-100"
                    >
                      WhatsApp Admin
                    </a>
                    <button
                      type="button"
                      onClick={() => onPayTask(activeTask)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800"
                    >
                      <Smartphone className="h-3.5 w-3.5" />
                      {Number(activeTask.deposit_remaining ?? Math.max(0, (activeTask.deposit_required || Math.round(activeTask.total_amount * 0.5)) - activeTask.amount_paid)) > 0
                        ? 'Pay 50% Deposit via M-PESA'
                        : 'Pay Balance via M-PESA'}
                    </button>
                  </div>
                </div>
              )}

              {!isStaff && activeTask.balance_due <= 0 && activeTask.total_amount > 0 && (
                <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
                  <span className="font-medium text-emerald-800">Paid in full ({formatKes(activeTask.amount_paid)}).</span>
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-emerald-700 hover:underline"
                  >
                    Message Admin on WhatsApp
                  </a>
                </div>
              )}

              {/* Payment Reflection for User Confirmation & Price Breakdown */}
              {(activeTask.total_amount > 0 || (activeTask.payments || []).length > 0) && (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">Payment Reflection & Confirmation Status</span>
                    <span className="font-mono text-[11px] font-semibold text-slate-600">
                      Status: {activeTask.payment_status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 border-y border-slate-200 py-2.5 sm:grid-cols-4">
                    <div>
                      <div className="text-[11px] text-slate-500">Base / Govt / Fees</div>
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatKes(activeTask.quoted_price)}
                        {activeTask.govt_charge > 0 ? ` + ${formatKes(activeTask.govt_charge)}` : ''}
                        {activeTask.urgent_fee > 0 ? ` + ${formatKes(activeTask.urgent_fee)}` : ''}
                        {activeTask.discount_amount > 0 ? ` - ${formatKes(activeTask.discount_amount)}` : ''}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Final Total & 50% Dep</div>
                      <div className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatKes(activeTask.total_amount)} ({formatKes(activeTask.deposit_required || Math.round(activeTask.total_amount * 0.5))})
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Pending Confirmation</div>
                      <div className={`font-mono font-semibold tabular-nums ${Number(activeTask.pending_amount || 0) > 0 ? 'text-amber-700' : 'text-slate-700'}`}>
                        {formatKes(Number(activeTask.pending_amount || 0))}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500">Confirmed Paid / Balance</div>
                      <div className="font-mono font-semibold tabular-nums text-emerald-700">
                        {formatKes(activeTask.amount_paid)} / <span className="text-slate-900">{formatKes(activeTask.balance_due)}</span>
                      </div>
                    </div>
                  </div>

                  {(activeTask.payments || []).length === 0 ? (
                    <div className="text-[11px] text-slate-500">
                      No M-PESA confirmation submitted for this task yet. Use Pay 50% Deposit or Pay Balance above to submit your PayBill code.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {(activeTask.payments || []).map((p) => {
                        const matchedReceipt = p.receipt_number
                          ? receipts.find((r) => r.receipt_number === p.receipt_number)
                          : undefined;
                        const displayLabel =
                          p.status === 'Confirmed'
                            ? 'Approved'
                            : p.status === 'Rejected'
                            ? 'Declined'
                            : 'Pending';
                        const feedbackText =
                          (p.admin_feedback && p.admin_feedback.trim()) ||
                          (p.rejection_reason && p.rejection_reason.trim()) ||
                          (p.status === 'Confirmed'
                            ? 'Payment verified and approved on M-PESA PayBill.'
                            : p.status === 'Rejected'
                            ? 'Payment declined — could not verify transaction on PayBill.'
                            : 'Submitted — pending Administrator confirmation.');
                        return (
                          <div
                            key={p.id}
                            className={`space-y-1.5 rounded-lg border px-3 py-2.5 ${
                              displayLabel === 'Approved'
                                ? 'border-emerald-200 bg-emerald-50/50'
                                : displayLabel === 'Declined'
                                ? 'border-red-200 bg-red-50/50'
                                : 'border-amber-200 bg-amber-50/50'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="font-mono font-semibold text-slate-900">
                                  {p.mpesa_code || p.method.toUpperCase()} · {formatKes(p.amount)} · {p.payment_type}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Submitted {formatDateTime(p.created_at)}
                                  {p.verified_at ? ` · Updated ${formatDateTime(p.verified_at)}` : ''}
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`font-mono text-[11px] font-bold ${
                                    displayLabel === 'Approved'
                                      ? 'text-emerald-700'
                                      : displayLabel === 'Declined'
                                      ? 'text-red-600'
                                      : 'text-amber-700'
                                  }`}
                                >
                                  Payment {displayLabel}
                                </span>
                                {p.status === 'Confirmed' && p.receipt_number && (
                                  matchedReceipt && onOpenReceiptModal ? (
                                    <button
                                      type="button"
                                      onClick={() => onOpenReceiptModal(matchedReceipt)}
                                      className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50"
                                    >
                                      <ReceiptIcon className="h-3 w-3" />
                                      {p.receipt_number}
                                    </button>
                                  ) : (
                                    <span className="font-mono text-[11px] font-semibold text-emerald-700">
                                      {p.receipt_number}
                                    </span>
                                  )
                                )}
                              </div>
                            </div>
                            <div className="rounded border border-slate-200/80 bg-white px-2.5 py-1.5 text-[11px] text-slate-700">
                              <strong className="text-slate-800">Admin Feedback:</strong> {feedbackText}
                            </div>
                            {isManager && p.status !== 'Confirmed' && (
                              <div className="space-y-1.5 border-t border-slate-200/70 pt-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {[
                                    `Verified on PayBill ${settings.paybill_number}`,
                                    'Checking M-PESA statement',
                                    `Code not found on PayBill ${settings.paybill_number}`,
                                  ].map((preset) => (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() =>
                                        setPayFeedbackDrafts((prev) => ({ ...prev, [p.id]: preset }))
                                      }
                                      className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600 hover:bg-slate-100"
                                    >
                                      {preset}
                                    </button>
                                  ))}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <input
                                    type="text"
                                    value={payFeedbackDrafts[p.id] ?? p.admin_feedback ?? ''}
                                    onChange={(e) =>
                                      setPayFeedbackDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                                    }
                                    placeholder="Admin feedback for user..."
                                    className="min-w-44 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleTaskPaymentDecision(p.id, 'approve')}
                                    className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleTaskPaymentDecision(p.id, 'pending')}
                                    className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                                  >
                                    <Clock className="h-3 w-3" />
                                    Pending
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleTaskPaymentDecision(p.id, 'reject')}
                                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                                  >
                                    <XCircle className="h-3 w-3" />
                                    Decline
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Project Milestones */}
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Project Milestones & Progress ({activeTask.progress_pct}%)</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${activeTask.progress_pct}%` }}
                  />
                </div>
                <div className="mt-3 space-y-1.5">
                  {milestones.map((m, idx) => (
                    <label
                      key={idx}
                      className="flex items-center gap-2 text-xs text-slate-700"
                    >
                      <input
                        type="checkbox"
                        disabled={!isStaff}
                        checked={m.done}
                        onChange={() => {
                          const next = milestones.map((item, i) =>
                            i === idx ? { ...item, done: !item.done } : item
                          );
                          const pct = Math.round((next.filter((x) => x.done).length / next.length) * 100);
                          patchTask(activeTask.id, { milestones_json: next, progress_pct: pct });
                        }}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                      <span className={m.done ? 'line-through text-slate-400' : ''}>{m.label}</span>
                    </label>
                  ))}
                  {isStaff && (
                    <div className="mt-2 flex gap-2">
                      <input
                        type="text"
                        value={newMilestone}
                        onChange={(e) => setNewMilestone(e.target.value)}
                        placeholder="Add milestone step..."
                        className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newMilestone.trim()) return;
                          const next = [...milestones, { label: newMilestone.trim(), done: false }];
                          setNewMilestone('');
                          patchTask(activeTask.id, { milestones_json: next });
                        }}
                        className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium hover:bg-slate-50"
                      >
                        Add Step
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Staff / Admin Controls */}
              {isStaff && (
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700">Staff & Admin Task Controls</span>
                    {savedNotice && (
                      <span className="text-[11px] font-semibold text-emerald-700">{savedNotice}</span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div>
                      <label className="block text-[11px] text-slate-500">Status</label>
                      <select
                        value={activeTask.status}
                        onChange={(e) => patchTask(activeTask.id, { status: e.target.value }, 'Status updated on customer account.')}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      >
                        {ALL_STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Assign Staff</label>
                      <select
                        value={activeTask.assigned_staff_id || ''}
                        onChange={(e) => patchTask(activeTask.id, { assigned_staff_id: e.target.value ? Number(e.target.value) : null }, 'Assigned staff updated.')}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      >
                        <option value="">Unassigned</option>
                        {staffUsers.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.full_name} ({st.role})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Progress (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={activeTask.progress_pct}
                        onChange={(e) => patchTask(activeTask.id, { progress_pct: Number(e.target.value) }, 'Progress updated.')}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Priority</label>
                      <select
                        value={priorityInput}
                        onChange={(e) => setPriorityInput(e.target.value as 'Normal' | 'High' | 'Urgent')}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      >
                        <option value="Normal">Normal</option>
                        <option value="High">High</option>
                        <option value="Urgent">Urgent</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-slate-500">Task / Project Title</label>
                      <input
                        type="text"
                        value={titleInput}
                        onChange={(e) => setTitleInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Quantity / Pages</label>
                      <input
                        type="number"
                        min={1}
                        value={qtyInput}
                        onChange={(e) => setQtyInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Deadline</label>
                      <input
                        type="datetime-local"
                        value={deadlineInput}
                        onChange={(e) => setDeadlineInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                  </div>

                  {customerUsers.length > 0 && (
                    <div>
                      <label className="block text-[11px] text-slate-500">Linked Customer Account</label>
                      <select
                        value={activeTask.customer_id || ''}
                        onChange={(e) => {
                          const cid = e.target.value ? Number(e.target.value) : null;
                          const c = customerUsers.find((u) => u.id === cid);
                          if (c) {
                            patchTask(
                              activeTask.id,
                              {
                                customer_id: c.id,
                                customer_name: c.full_name,
                                customer_phone: c.phone,
                                customer_email: c.email,
                              },
                              `Linked to ${c.full_name}'s account.`
                            );
                          }
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      >
                        <option value="">-- Unlinked / Walk-in ({activeTask.customer_name}) --</option>
                        {customerUsers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.full_name} ({c.phone} · {c.email})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <label className="block text-[11px] text-slate-500">Base Price (KES)</label>
                      <input
                        type="number"
                        min={0}
                        value={quoteInput}
                        onChange={(e) => setQuoteInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Discount (KES)</label>
                      <input
                        type="number"
                        min={0}
                        value={discountInput}
                        onChange={(e) => setDiscountInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Urgent Fee (KES)</label>
                      <input
                        type="number"
                        min={0}
                        value={urgentFeeInput}
                        onChange={(e) => setUrgentFeeInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Separate Govt Fee (KES)</label>
                      <input
                        type="number"
                        min={0}
                        value={govtInput}
                        onChange={(e) => setGovtInput(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                    <div>
                      Final Total:{' '}
                      <strong className="font-mono text-slate-900">
                        {formatKes(
                          Math.max(
                            0,
                            (Number(quoteInput) || 0) -
                              (Number(discountInput) || 0) +
                              (Number(urgentFeeInput) || 0) +
                              (Number(govtInput) || 0)
                          )
                        )}
                      </strong>{' '}
                      · Mandatory 50% Deposit:{' '}
                      <strong className="font-mono text-emerald-700">
                        {formatKes(
                          Math.round(
                            Math.max(
                              0,
                              (Number(quoteInput) || 0) -
                                (Number(discountInput) || 0) +
                                (Number(urgentFeeInput) || 0) +
                                (Number(govtInput) || 0)
                            ) * 0.5
                          )
                        )}
                      </strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const computedTotal = Math.max(
                          0,
                          (Number(quoteInput) || 0) -
                            (Number(discountInput) || 0) +
                            (Number(urgentFeeInput) || 0) +
                            (Number(govtInput) || 0)
                        );
                        patchTask(
                          activeTask.id,
                          {
                            title: titleInput.trim() || activeTask.title,
                            quantity: Math.max(1, Number(qtyInput) || 1),
                            priority: priorityInput,
                            deadline_at: deadlineInput ? new Date(deadlineInput).toISOString() : activeTask.deadline_at,
                            quoted_price: Math.max(0, Number(quoteInput) || 0),
                            discount_amount: Math.max(0, Number(discountInput) || 0),
                            urgent_fee: Math.max(0, Number(urgentFeeInput) || 0),
                            govt_charge: Math.max(0, Number(govtInput) || 0),
                            status:
                              computedTotal > 0 && ['New Request', 'Awaiting Quotation'].includes(activeTask.status)
                                ? 'Quotation Sent'
                                : activeTask.status,
                          },
                          'Price & task details saved and reflected on customer account.'
                        );
                      }}
                      className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Save Price & Details
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={staffNoteInput}
                      onChange={(e) => setStaffNoteInput(e.target.value)}
                      placeholder="Internal staff work notes..."
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => patchTask(activeTask.id, { staff_notes: staffNoteInput }, 'Staff note saved.')}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
                    >
                      Save Note
                    </button>
                  </div>
                </div>
              )}

              {/* Files Vault (Customer Uploads & Completed Staff Deliverables) */}
              <div className="border-t border-slate-200 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">Task Files & Deliverables</span>
                  <div className="flex gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                      <Upload className="h-3.5 w-3.5" />
                      Upload Source Doc
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleFileUpload(activeTask.id, f, 'customer_upload');
                        }}
                      />
                    </label>
                    {isStaff && (
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Upload Completed File
                        <input
                          type="file"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleFileUpload(activeTask.id, f, 'staff_delivery');
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>

                <div className="mt-3 space-y-1.5">
                  {(activeTask.files || []).length === 0 ? (
                    <div className="text-xs text-slate-500">No files uploaded yet.</div>
                  ) : (
                    (activeTask.files || []).map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-medium text-slate-900">{f.original_name}</span>
                          <span className="ml-2 text-slate-500">
                            · {f.file_role === 'staff_delivery' ? 'Completed Deliverable' : 'Client Upload'} · {(f.size_bytes / 1024).toFixed(1)} KB
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleFileDownload(f.id, f.original_name)}
                          className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Task Communication Thread */}
              <div className="border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <MessageSquare className="h-3.5 w-3.5" />
                    Task Communication History
                  </span>
                  <button
                    type="button"
                    onClick={() => loadTaskMessages(activeTask.id)}
                    className="text-xs text-emerald-700 hover:underline"
                  >
                    Refresh Thread
                  </button>
                </div>

                <div className="mt-2 max-h-40 space-y-2 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3">
                  {messages.length === 0 ? (
                    <div className="text-xs text-slate-500">No messages on this task yet.</div>
                  ) : (
                    messages.map((m) => (
                      <div key={m.id} className="text-xs">
                        <span className="font-semibold text-slate-900">{m.sender_name}</span>{' '}
                        <span className="text-slate-400">({m.sender_role}) · {formatDateTime(m.created_at)}</span>
                        <div className="text-slate-700">{m.message}</div>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendMessage} className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    placeholder="Write an update or question..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  {isStaff && (
                    <label className="flex items-center gap-1 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={msgInternal}
                        onChange={(e) => setMsgInternal(e.target.checked)}
                      />
                      Internal
                    </label>
                  )}
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    <Send className="h-3 w-3" />
                    Send
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              Select a task from the list to inspect details.
            </div>
          )}
        </div>
      </div>

      {/* New Task Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Create New Service Request / Project</h3>
            <form onSubmit={handleCreateTask} className="mt-4 space-y-3.5">
              {isStaff && (
                <div className="space-y-3">
                  {customerUsers.length > 0 && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Link Registered Customer Account (Optional)</label>
                      <select
                        value={newClientId}
                        onChange={(e) => {
                          const val = e.target.value ? Number(e.target.value) : '';
                          setNewClientId(val);
                          const c = customerUsers.find((u) => u.id === val);
                          if (c) {
                            setNewClientName(c.full_name);
                            setNewClientPhone(c.phone);
                            setNewClientEmail(c.email);
                          }
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="">-- Walk-in / Manual Customer --</option>
                        {customerUsers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.full_name} ({c.phone} · {c.email})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Client Name</label>
                      <input
                        type="text"
                        required
                        value={newClientName}
                        onChange={(e) => setNewClientName(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Client Phone</label>
                      <input
                        type="tel"
                        required
                        value={newClientPhone}
                        onChange={(e) => setNewClientPhone(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Client Email</label>
                      <input
                        type="email"
                        value={newClientEmail}
                        onChange={(e) => setNewClientEmail(e.target.value)}
                        placeholder="user@example.com"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700">Service</label>
                <select
                  value={newSvcId}
                  onChange={(e) => setNewSvcId(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatKes(s.price_min)}–{formatKes(s.price_max)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Task / Project Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Executive CV Revamp"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Quantity / Pages</label>
                  <input
                    type="number"
                    min={1}
                    value={newQty}
                    onChange={(e) => setNewQty(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div className="flex flex-col justify-end gap-1.5 text-xs">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={newUrgent} onChange={(e) => setNewUrgent(e.target.checked)} />
                    Urgent Delivery
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={newQuoteMode} onChange={(e) => setNewQuoteMode(e.target.checked)} />
                    Request Custom Quotation
                  </label>
                </div>
              </div>

              {isStaff && (
                <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Custom Price (KES)</label>
                    <input
                      type="number"
                      min={0}
                      value={newCustomPrice}
                      onChange={(e) => setNewCustomPrice(e.target.value)}
                      placeholder="Default"
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Discount (KES)</label>
                    <input
                      type="number"
                      min={0}
                      value={newDiscount}
                      onChange={(e) => setNewDiscount(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700">Govt Fee (KES)</label>
                    <input
                      type="number"
                      min={0}
                      value={newGovtFee}
                      onChange={(e) => setNewGovtFee(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700">Instructions</label>
                <textarea
                  rows={3}
                  value={newInstructions}
                  onChange={(e) => setNewInstructions(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Create Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
