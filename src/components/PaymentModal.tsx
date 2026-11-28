import React, { useState } from 'react';
import { X, Smartphone, CheckCircle2, AlertCircle } from 'lucide-react';
import { BusinessSettings, Receipt, Task } from '../types';
import { apiFetch, formatKes } from '../utils/api';

interface Props {
  task: Task;
  settings: BusinessSettings;
  token: string | null;
  onClose: () => void;
  onPaymentSuccess: (receipt: Receipt | null, message: string) => void;
}

export const PaymentModal: React.FC<Props> = ({
  task,
  settings,
  token,
  onClose,
  onPaymentSuccess,
}) => {
  const totalAmount = Math.max(0, Number(task.total_amount || 0));
  const depositRequired = Number(
    task.deposit_required || Math.round(totalAmount * 0.5 * 100) / 100
  );
  const amountPaid = Math.max(0, Number(task.amount_paid || 0));
  const remainingDeposit = Math.max(0, depositRequired - amountPaid);
  const balance = Math.max(0, Number(task.balance_due ?? totalAmount - amountPaid));
  const minPayable = remainingDeposit > 0 ? Math.min(balance, remainingDeposit) : 1;
  const whatsappUrl = settings.whatsapp_url || 'https://wa.me/254106128242';

  const [paymentType, setPaymentType] = useState<'full' | 'deposit' | 'partial' | 'balance'>(
    remainingDeposit > 0 ? 'deposit' : amountPaid > 0 ? 'balance' : 'full'
  );
  const [amount, setAmount] = useState(
    remainingDeposit > 0 ? String(minPayable) : String(balance)
  );
  const [smsRaw, setSmsRaw] = useState('');
  const [mpesaCode, setMpesaCode] = useState('');
  const [phone, setPhone] = useState(task.customer_phone || '');
  const [extracted, setExtracted] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleParseSms(text: string) {
    setSmsRaw(text);
    if (text.trim().length < 10) return;
    try {
      const res = await apiFetch<{ parsed: any }>('/api/mpesa/parse-sms', {
        method: 'POST',
        body: JSON.stringify({ sms_text: text }),
      });
      setExtracted(res.parsed);
      if (res.parsed.transactionCode) setMpesaCode(res.parsed.transactionCode);
      if (res.parsed.amount) setAmount(String(res.parsed.amount));
      if (res.parsed.senderPhone) setPhone(res.parsed.senderPhone);
    } catch {
      // silent parse error
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (remainingDeposit > 0 && Number(amount) < remainingDeposit) {
      setError(
        `Mandatory 50% deposit required: enter at least ${formatKes(remainingDeposit)} (half of the final price ${formatKes(totalAmount)}).`
      );
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ receipt: Receipt | null; message: string }>(
        '/api/payments/submit',
        {
          method: 'POST',
          body: JSON.stringify({
            order_number: task.order_number,
            mpesa_code: mpesaCode,
            mpesa_sms_raw: smsRaw,
            amount: Number(amount),
            customer_phone: phone,
            customer_name: task.customer_name,
            payment_type: paymentType,
          }),
        },
        token
      );
      onPaymentSuccess(res.receipt, res.message);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <Smartphone className="h-5 w-5 text-emerald-700" />
            <div>
              <h3 className="text-base font-bold text-slate-900">M-PESA PayBill Payment Confirmation</h3>
              <p className="font-mono text-xs text-slate-500">
                {task.task_number} · Order {task.order_number} · Final Price {formatKes(totalAmount)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-4">
            <div>
              <div className="text-slate-500">Final Price</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">{formatKes(totalAmount)}</div>
            </div>
            <div>
              <div className="text-slate-500">Mandatory 50% Deposit</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-amber-700 tabular-nums">{formatKes(depositRequired)}</div>
            </div>
            <div>
              <div className="text-slate-500">Confirmed Paid</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-emerald-700 tabular-nums">{formatKes(amountPaid)}</div>
            </div>
            <div>
              <div className="text-slate-500">Remaining Balance</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">{formatKes(balance)}</div>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <div className="text-xs text-emerald-800">PayBill Number</div>
                <div className="font-mono text-xl font-bold text-slate-900">{settings.paybill_number}</div>
              </div>
              <div>
                <div className="text-xs text-emerald-800">Account Number</div>
                <div className="font-mono text-xl font-bold text-slate-900">{settings.account_number}</div>
              </div>
              <div>
                <div className="text-xs text-emerald-800">
                  {remainingDeposit > 0 ? 'Mandatory Deposit Due' : 'Balance Due'}
                </div>
                <div className="font-mono text-xl font-bold text-emerald-800">
                  {formatKes(remainingDeposit > 0 ? remainingDeposit : balance)}
                </div>
              </div>
            </div>
            <ol className="mt-3 list-inside list-decimal space-y-1 text-xs text-slate-700">
              <li>Open M-PESA on your phone and select <strong>Lipa na M-PESA</strong> → <strong>PayBill</strong>.</li>
              <li>Enter Business Number <strong className="font-mono">{settings.paybill_number}</strong> and Account Number <strong className="font-mono">{settings.account_number}</strong>.</li>
              <li>
                Send at least{' '}
                <strong className="font-mono">
                  {formatKes(remainingDeposit > 0 ? remainingDeposit : balance)}
                </strong>{' '}
                {remainingDeposit > 0 ? '(mandatory 50% deposit to start work)' : '(remaining balance)'}, then paste your SMS confirmation below.
              </li>
            </ol>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Paste Full M-PESA Confirmation SMS (Optional Auto-Extract)
              </label>
              <textarea
                rows={3}
                value={smsRaw}
                onChange={(e) => handleParseSms(e.target.value)}
                placeholder="e.g. UAB9K7M2P1 Confirmed. Ksh950.00 sent to QuickNet Cyber for account 440200196866 on 28/11/26 at 10:15 AM."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-mono focus:border-emerald-600 focus:outline-hidden"
              />
              {extracted?.transactionCode && (
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Extracted Code: <strong className="font-mono">{extracted.transactionCode}</strong></span>
                  {extracted.amount && <span>Amount: <strong className="font-mono">{formatKes(extracted.amount)}</strong></span>}
                  {extracted.paybill && <span>PayBill: <strong className="font-mono">{extracted.paybill}</strong></span>}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Payment Type</label>
                <select
                  value={paymentType}
                  onChange={(e) => {
                    const v = e.target.value as 'full' | 'deposit' | 'partial' | 'balance';
                    setPaymentType(v);
                    if (v === 'full' || v === 'balance') setAmount(String(balance));
                    if (v === 'deposit') setAmount(String(remainingDeposit > 0 ? remainingDeposit : depositRequired));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="deposit">Mandatory 50% Deposit ({formatKes(remainingDeposit > 0 ? remainingDeposit : depositRequired)})</option>
                  <option value="full">Full Final Price ({formatKes(balance)})</option>
                  {remainingDeposit === 0 && (
                    <option value="balance">Remaining Balance ({formatKes(balance)})</option>
                  )}
                  {remainingDeposit === 0 && <option value="partial">Custom Partial Amount</option>}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">M-PESA Transaction Code</label>
                <input
                  type="text"
                  required
                  value={mpesaCode}
                  onChange={(e) => setMpesaCode(e.target.value.toUpperCase())}
                  placeholder="UAB9K7M2P1"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Amount Paid (Min {formatKes(minPayable)})
                </label>
                <input
                  type="number"
                  required
                  min={minPayable}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Sender M-PESA Phone Number</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0712345678"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm"
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
              <div className="font-semibold text-slate-800">Manual Verification & Refund Policy Notice</div>
              <p className="mt-1">{settings.refund_policy_text}</p>
              <p className="mt-1 text-slate-500">
                All M-PESA PayBill ({settings.paybill_number}) payments are manually verified by a QuickNet Administrator before your official receipt is issued. QuickNet never asks for or stores your M-PESA PIN.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                Need payment help? Message Admin on WhatsApp
              </a>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-emerald-700 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {loading ? 'Submitting...' : 'Submit Payment Confirmation'}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
