import { jsPDF } from 'jspdf';
import { BusinessSettings, Receipt, Refund } from '../types';
import { formatDateTime, formatKes } from './api';

export function downloadReceiptPdf(receipt: Receipt, settings: BusinessSettings) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(settings.business_name, 16, 15);
  doc.setFontSize(10);
  doc.text(`${settings.tagline} · ${settings.location}`, 16, 22);
  doc.text(`Tel: ${settings.phone} · Email: ${settings.email}`, 16, 28);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(14);
  doc.text('OFFICIAL PAYMENT RECEIPT', 16, 46);
  doc.setFontSize(10);
  doc.text(`Receipt No: ${receipt.receipt_number}`, 140, 44);
  doc.text(`Issued: ${formatDateTime(receipt.created_at)}`, 140, 50);

  doc.setDrawColor(226, 232, 240);
  doc.line(16, 55, 194, 55);

  const rows: Array<[string, string]> = [
    ['Order Number', receipt.order_number],
    ['Task Number', receipt.task_number],
    ['Customer Name', receipt.customer_name],
    ['Customer Phone', receipt.customer_phone],
    ['Service Description', receipt.service_description],
    ['Quantity', String(receipt.quantity)],
    ['Unit Price', formatKes(receipt.unit_price)],
    ['Total Order Amount', formatKes(receipt.total_amount)],
    ['Amount Paid', formatKes(receipt.amount_paid)],
    ['Balance Due', formatKes(receipt.balance_due)],
    ['Payment Method', receipt.payment_method],
    ['M-PESA Transaction Code', receipt.mpesa_code || 'Cash Counter'],
    ['Payment Date & Time', formatDateTime(receipt.payment_date)],
    ['Payment Status', receipt.payment_status],
  ];

  let y = 64;
  for (const [label, val] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, 16, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(val).slice(0, 62), 75, y);
    y += 8;
  }

  doc.line(16, y + 4, 194, y + 4);
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`M-PESA PayBill: ${settings.paybill_number} · Account: ${settings.account_number}`, 16, y + 12);
  doc.text(settings.receipt_footer, 16, y + 18, { maxWidth: 178 });

  doc.save(`${receipt.receipt_number}.pdf`);
}

export function downloadThermalReceiptPdf(receipt: Receipt, settings: BusinessSettings) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 160] });
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(settings.business_name, 40, 10, { align: 'center', maxWidth: 72 });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Tel: ${settings.phone}`, 40, 18, { align: 'center' });
  doc.text(settings.email, 40, 22, { align: 'center' });
  doc.line(5, 25, 75, 25);

  const lines = [
    `Receipt: ${receipt.receipt_number}`,
    `Order: ${receipt.order_number}`,
    `Task: ${receipt.task_number}`,
    `Client: ${receipt.customer_name}`,
    `Phone: ${receipt.customer_phone}`,
    `------------------------------`,
    `${receipt.service_description.slice(0, 34)}`,
    `Qty: ${receipt.quantity} x ${formatKes(receipt.unit_price)}`,
    `Total: ${formatKes(receipt.total_amount)}`,
    `Paid: ${formatKes(receipt.amount_paid)}`,
    `Balance: ${formatKes(receipt.balance_due)}`,
    `Method: ${receipt.payment_method}`,
    `M-PESA: ${receipt.mpesa_code || 'Cash'}`,
    `Status: ${receipt.payment_status}`,
    `Date: ${formatDateTime(receipt.payment_date)}`,
  ];

  let y = 30;
  for (const l of lines) {
    doc.text(l, 5, y);
    y += 5.5;
  }
  doc.line(5, y + 1, 75, y + 1);
  doc.setFontSize(7);
  doc.text(`PayBill: ${settings.paybill_number} | Acc: ${settings.account_number}`, 40, y + 6, { align: 'center' });
  doc.save(`${receipt.receipt_number}-thermal.pdf`);
}

export function downloadRefundReceiptPdf(refund: Refund, settings: BusinessSettings) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(settings.business_name, 16, 15);
  doc.setFontSize(10);
  doc.text(`REFUND SETTLEMENT RECEIPT · Tel: ${settings.phone} · ${settings.email}`, 16, 24);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(14);
  doc.text('OFFICIAL REFUND RECEIPT', 16, 46);
  doc.setFontSize(10);
  doc.text(`Refund Ref: ${refund.refund_ref}`, 138, 46);

  doc.line(16, 52, 194, 52);

  const rows: Array<[string, string]> = [
    ['Original Receipt Number', refund.receipt_number],
    ['Refund Reference Number', refund.refund_ref],
    ['Customer Name', refund.customer_name],
    ['Customer M-PESA Phone', refund.customer_phone],
    ['Original Payment Amount', formatKes(refund.original_amount)],
    ['Approved Refund Amount', formatKes(refund.approved_amount)],
    ['Refund Processing Fee (10%)', formatKes(refund.processing_fee)],
    ['Net Refund Amount (90%)', formatKes(refund.net_refund_amount)],
    ['Refund Method', 'M-PESA PayBill Reversal / B2C'],
    ['Refund Transaction Ref', refund.refund_tx_ref || 'Pending'],
    ['Refund Processing Date', formatDateTime(refund.approved_at || refund.created_at)],
    ['Refund Completion Date', formatDateTime(refund.completed_at)],
    ['Refund Status', refund.status],
  ];

  let y = 62;
  for (const [k, v] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.text(k, 16, y);
    doc.setFont('helvetica', 'normal');
    doc.text(v, 80, y);
    y += 8;
  }

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(settings.refund_policy_text, 16, y + 10, { maxWidth: 178 });
  doc.save(`${refund.refund_ref}-refund-receipt.pdf`);
}

export function exportReportCsv(filename: string, rows: Record<string, any>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (val: any) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportReportExcel(filename: string, rows: Record<string, any>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escHtml = (v: any) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const table = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
    <head><meta charset="utf-8" /></head>
    <body><table>
      <thead><tr>${headers.map((h) => `<th>${escHtml(h)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${headers.map((h) => `<td>${escHtml(r[h])}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></body></html>`;
  const blob = new Blob([table], { type: 'application/vnd.ms-excel' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.xls`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportReportPdf(title: string, rows: Record<string, any>[], settings: BusinessSettings) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFontSize(15);
  doc.text(`${settings.business_name} — ${title}`, 14, 15);
  doc.setFontSize(9);
  doc.text(`Generated: ${new Date().toLocaleString('en-KE')} · Tel: ${settings.phone} · ${settings.email}`, 14, 21);

  if (!rows.length) {
    doc.text('No records available for this report.', 14, 32);
    doc.save(`${title.toLowerCase().replace(/\s+/g, '-')}.pdf`);
    return;
  }

  const headers = Object.keys(rows[0]).slice(0, 7);
  const colW = 268 / headers.length;
  let y = 30;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  headers.forEach((h, idx) => doc.text(h.slice(0, 20), 14 + idx * colW, y));
  doc.line(14, y + 2, 282, y + 2);
  y += 7;

  doc.setFont('helvetica', 'normal');
  for (const row of rows.slice(0, 35)) {
    if (y > 192) {
      doc.addPage();
      y = 20;
    }
    headers.forEach((h, idx) => {
      doc.text(String(row[h] ?? '').slice(0, 22), 14 + idx * colW, y);
    });
    y += 6;
  }

  doc.save(`${title.toLowerCase().replace(/\s+/g, '-')}.pdf`);
}
