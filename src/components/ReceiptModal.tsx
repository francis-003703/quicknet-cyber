import React, { useState } from 'react';
import { Printer, Download, X, FileText } from 'lucide-react';
import { BusinessSettings, Receipt } from '../types';
import { formatDateTime, formatKes } from '../utils/api';
import { downloadReceiptPdf, downloadThermalReceiptPdf } from '../utils/pdf';

interface Props {
  receipt: Receipt;
  settings: BusinessSettings;
  onClose: () => void;
}

export const ReceiptModal: React.FC<Props> = ({ receipt, settings, onClose }) => {
  const [format, setFormat] = useState<'a4' | 'thermal'>('a4');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <FileText className="h-5 w-5 text-emerald-700" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">Verified Payment Receipt</h3>
              <p className="font-mono text-xs text-slate-500">{receipt.receipt_number}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setFormat('a4')}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  format === 'a4' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                A4 Format
              </button>
              <button
                type="button"
                onClick={() => setFormat('thermal')}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  format === 'thermal' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                80mm Thermal
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                format === 'a4'
                  ? downloadReceiptPdf(receipt, settings)
                  : downloadThermalReceiptPdf(receipt, settings)
              }
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto bg-slate-50 p-6">
          {format === 'a4' ? (
            <div className="mx-auto max-w-xl rounded-lg border border-slate-200 bg-white p-8">
              <div className="flex items-start justify-between border-b border-slate-200 pb-5">
                <div>
                  <div className="text-lg font-bold tracking-tight text-slate-900">{settings.business_name}</div>
                  <div className="text-xs text-slate-500">
                    {settings.tagline} · {settings.location}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    Tel: {settings.phone} · Email: {settings.email}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">Official Receipt</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-slate-900">{receipt.receipt_number}</div>
                  <div className="text-xs text-slate-500">{formatDateTime(receipt.created_at)}</div>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-slate-500">Customer Name</div>
                  <div className="font-medium text-slate-900">{receipt.customer_name}</div>
                </div>
                <div>
                  <div className="text-slate-500">Customer Phone</div>
                  <div className="font-mono font-medium text-slate-900">{receipt.customer_phone}</div>
                </div>
                <div>
                  <div className="text-slate-500">Order / Task Number</div>
                  <div className="font-mono font-medium text-slate-900">
                    {receipt.order_number} / {receipt.task_number}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Payment Method</div>
                  <div className="font-medium text-slate-900">{receipt.payment_method}</div>
                </div>
              </div>

              <div className="mt-6 border-t border-b border-slate-200 py-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Service Description</span>
                  <span>Amount</span>
                </div>
                <div className="mt-2 flex items-start justify-between gap-4 text-sm">
                  <div>
                    <div className="font-medium text-slate-900">{receipt.service_description}</div>
                    <div className="font-mono text-xs text-slate-500">
                      Qty: {receipt.quantity} × {formatKes(receipt.unit_price)}
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-slate-900">{formatKes(receipt.total_amount)}</div>
                </div>
              </div>

              <div className="mt-5 space-y-2 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>M-PESA Transaction Code</span>
                  <span className="font-mono font-medium text-slate-900">{receipt.mpesa_code || 'Cash Counter'}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Amount Paid</span>
                  <span className="font-mono font-semibold text-emerald-700">{formatKes(receipt.amount_paid)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Balance Due</span>
                  <span className="font-mono font-medium text-slate-900">{formatKes(receipt.balance_due)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-100 pt-2 text-xs">
                  <span className="text-slate-500">Payment Status</span>
                  <span className="font-semibold text-emerald-700">{receipt.payment_status}</span>
                </div>
              </div>

              <div className="mt-6 border-t border-slate-200 pt-4 text-xs text-slate-500">
                <div>PayBill: {settings.paybill_number} · Account: {settings.account_number}</div>
                <div className="mt-1">{settings.receipt_footer}</div>
              </div>
            </div>
          ) : (
            <div className="mx-auto w-[310px] rounded-md border border-slate-300 bg-white p-5 font-mono text-xs text-slate-900">
              <div className="text-center">
                <div className="font-bold">{settings.business_name}</div>
                <div>Tel: {settings.phone}</div>
                <div>{settings.email}</div>
                <div className="my-2 border-t border-dashed border-slate-400" />
                <div className="font-bold">RECEIPT: {receipt.receipt_number}</div>
              </div>
              <div className="mt-2 space-y-1">
                <div>Order: {receipt.order_number}</div>
                <div>Task: {receipt.task_number}</div>
                <div>Client: {receipt.customer_name}</div>
                <div>Phone: {receipt.customer_phone}</div>
                <div className="my-2 border-t border-dashed border-slate-400" />
                <div className="font-semibold">{receipt.service_description}</div>
                <div className="flex justify-between">
                  <span>Qty {receipt.quantity} x {formatKes(receipt.unit_price)}</span>
                  <span>{formatKes(receipt.total_amount)}</span>
                </div>
                <div className="my-2 border-t border-dashed border-slate-400" />
                <div className="flex justify-between font-bold">
                  <span>PAID:</span>
                  <span>{formatKes(receipt.amount_paid)}</span>
                </div>
                <div className="flex justify-between">
                  <span>BALANCE:</span>
                  <span>{formatKes(receipt.balance_due)}</span>
                </div>
                <div>Method: {receipt.payment_method}</div>
                <div>Code: {receipt.mpesa_code || 'CASH'}</div>
                <div>Status: {receipt.payment_status}</div>
                <div>Date: {formatDateTime(receipt.payment_date)}</div>
              </div>
              <div className="my-2 border-t border-dashed border-slate-400" />
              <div className="text-center text-[11px]">
                PayBill {settings.paybill_number} · Acc {settings.account_number}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
