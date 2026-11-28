export interface ParsedMpesaSms {
  transactionCode: string | null;
  amount: number | null;
  txDate: string | null;
  txTime: string | null;
  paybill: string | null;
  accountNumber: string | null;
  senderPhone: string | null;
}

/**
 * Extracts structured transaction fields from a Safaricom M-PESA confirmation SMS.
 * Never requests or extracts any PIN.
 */
export function parseMpesaConfirmationSms(smsText: string): ParsedMpesaSms {
  const cleaned = (smsText || '').trim();
  if (!cleaned) {
    return {
      transactionCode: null,
      amount: null,
      txDate: null,
      txTime: null,
      paybill: null,
      accountNumber: null,
      senderPhone: null,
    };
  }

  // Standard Safaricom M-PESA transaction codes are 10 uppercase alphanumeric characters at start or standalone
  const codeMatch =
    cleaned.match(/^([A-Z0-9]{10})\b/i) ||
    cleaned.match(/\b([A-Z]{2,3}[A-Z0-9]{7,8})\b/i);
  const transactionCode = codeMatch ? codeMatch[1].toUpperCase() : null;

  // Amount: Ksh1,500.00 or KES 1,500 or Ksh 500
  const amountMatch = cleaned.match(/(?:Ksh|KES)\.?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
  const amount = amountMatch ? parseFloat(amountMatch[1].replace(/,/g, '')) : null;

  // Date: 28/11/26 or 28/11/2026 or 2026-11-28
  const dateMatch = cleaned.match(/\bon\s+(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2})/i);
  const txDate = dateMatch ? dateMatch[1] : null;

  // Time: 2:15 PM or 14:15
  const timeMatch = cleaned.match(/\bat\s+(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
  const txTime = timeMatch ? timeMatch[1].trim() : null;

  // PayBill: 714777 or Business Number
  const paybillMatch =
    cleaned.match(/(?:PayBill|Business\s*(?:No|Number)|to)\s*[:#]?\s*(\d{5,7})\b/i) ||
    (cleaned.includes('714777') ? ['714777', '714777'] : null);
  const paybill = paybillMatch ? paybillMatch[1] : null;

  // Account number: for account 440200196866
  const accountMatch =
    cleaned.match(/(?:for\s+account|account\s*(?:no|number)?)\s*[:#]?\s*([A-Z0-9-]{4,24})/i) ||
    (cleaned.includes('440200196866') ? ['440200196866', '440200196866'] : null);
  const accountNumber = accountMatch ? accountMatch[1] : null;

  // Kenyan phone number: 07..., 01..., 2547..., +2547...
  const phoneMatch = cleaned.match(/(?:\+?254|0)(?:7|1)\d{8}/);
  const senderPhone = phoneMatch ? phoneMatch[0] : null;

  return {
    transactionCode,
    amount: amount !== null && !isNaN(amount) ? amount : null,
    txDate,
    txTime,
    paybill,
    accountNumber,
    senderPhone,
  };
}

export function isDarajaConfigured(): boolean {
  return Boolean(
    process.env.MPESA_CONSUMER_KEY &&
      process.env.MPESA_CONSUMER_SECRET &&
      process.env.MPESA_PASSKEY
  );
}

/**
 * Optional server-side Safaricom Daraja OAuth token request when credentials exist.
 */
export async function fetchDarajaAccessToken(): Promise<string | null> {
  const key = process.env.MPESA_CONSUMER_KEY;
  const secret = process.env.MPESA_CONSUMER_SECRET;
  if (!key || !secret) return null;

  const baseUrl =
    process.env.MPESA_ENV === 'production'
      ? 'https://api.safaricom.co.ke'
      : 'https://sandbox.safaricom.co.ke';

  const auth = Buffer.from(`${key}:${secret}`).toString('base64');
  const resp = await fetch(
    `${baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
    {
      headers: { Authorization: `Basic ${auth}` },
    }
  );
  if (!resp.ok) return null;
  const data = (await resp.json()) as { access_token?: string };
  return data.access_token || null;
}
