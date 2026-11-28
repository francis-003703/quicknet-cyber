import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { db, initDatabase } from './server/db.ts';
import {
  calculateWorkingSchedule,
  calculateRemainingWorkingMinutes,
  isBusinessOpenAt,
  WorkingDayRule,
  HolidayRule,
} from './server/workingHours.ts';
import { parseMpesaConfirmationSms, isDarajaConfigured } from './server/mpesa.ts';

dotenv.config();

initDatabase();

const app = express();
const PORT = 3000;

// Ephemeral fallback JWT secret if not configured in env (never hardcoded)
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

// Secure upload directory outside public/dist
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
    const unique = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'image/jpeg',
      'image/png',
      'image/webp',
      'text/plain',
      'text/csv',
      'application/zip',
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed: PDF, Office docs, images, CSV, TXT, ZIP.'));
    }
  },
});

app.use(express.json({ limit: '4mb' }));

// Security headers (iframe-friendly for AI Studio)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

// Simple sliding-window rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxHits: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxHits) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    bucket.count += 1;
    return next();
  };
}

interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  phone: string;
  role: 'super_admin' | 'admin' | 'manager' | 'staff' | 'customer';
}

interface AuthedRequest extends Request {
  user?: AuthUser;
}

function getWorkingRules(): { hours: WorkingDayRule[]; holidays: HolidayRule[] } {
  const hours = db.prepare('SELECT * FROM working_hours ORDER BY day_of_week ASC').all() as WorkingDayRule[];
  const holidays = db.prepare('SELECT * FROM holidays ORDER BY date ASC').all() as HolidayRule[];
  return { hours, holidays };
}

function logAudit(actorId: number | null, actorEmail: string, action: string, entityType: string, entityId: string, details = '') {
  db.prepare(
    'INSERT INTO audit_logs (actor_id, actor_email, action, entity_type, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(actorId, actorEmail, action, entityType, entityId, details, new Date().toISOString());
}

function createNotification(
  userId: number | null,
  targetRole: string,
  eventType: string,
  title: string,
  body: string
) {
  db.prepare(
    'INSERT INTO notifications (user_id, target_role, event_type, title, body, channel, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(userId, targetRole, eventType, title, body, 'in_app', new Date().toISOString());
}

function nextSequenceCode(prefix: string, table: string, column: string, pad = 5): string {
  const year = new Date().getFullYear();
  const row = db
    .prepare(`SELECT COUNT(*) as c FROM ${table}`)
    .get() as { c: number };
  let n = row.c + 1;
  while (true) {
    const candidate = `${prefix}-${year}-${String(n).padStart(pad, '0')}`;
    const exists = db.prepare(`SELECT 1 FROM ${table} WHERE ${column} = ?`).get(candidate);
    if (!exists) return candidate;
    n += 1;
  }
}

function computeMandatoryDeposit(totalAmount: number): number {
  return Math.round(Math.max(0, Number(totalAmount) || 0) * 0.5 * 100) / 100;
}

function phoneKey(phone?: string): string {
  const digits = String(phone || '').replace(/\D+/g, '');
  if (!digits) return '';
  return digits.length >= 9 ? digits.slice(-9) : digits;
}

function phonesMatch(a?: string, b?: string): boolean {
  const ka = phoneKey(a);
  const kb = phoneKey(b);
  return Boolean(ka && kb && ka === kb);
}

function resolveCustomerId(email?: string, phone?: string): number | null {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (cleanEmail) {
    const byEmail = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail) as { id: number } | undefined;
    if (byEmail) return byEmail.id;
  }
  const targetPhoneKey = phoneKey(phone);
  if (targetPhoneKey) {
    const users = db.prepare('SELECT id, phone FROM users').all() as Array<{ id: number; phone: string }>;
    const match = users.find((u) => phoneKey(u.phone) === targetPhoneKey);
    if (match) return match.id;
  }
  return null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const token = auth.slice(7);
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as AuthUser;
    const dbUser = db
      .prepare('SELECT id, email, full_name, phone, role, status FROM users WHERE id = ?')
      .get(decoded.id) as (AuthUser & { status: string }) | undefined;
    if (!dbUser || dbUser.status !== 'active') {
      return res.status(401).json({ error: 'Account inactive or not found' });
    }
    req.user = dbUser;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(auth.slice(7), JWT_SECRET) as AuthUser;
      const dbUser = db
        .prepare('SELECT id, email, full_name, phone, role, status FROM users WHERE id = ?')
        .get(decoded.id) as (AuthUser & { status: string }) | undefined;
      if (dbUser && dbUser.status === 'active') {
        req.user = dbUser;
      }
    } catch {
      // ignore invalid optional token
    }
  }
  next();
}

function requireRole(roles: AuthUser['role'][]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action' });
    }
    return next();
  };
}

const STAFF_ROLES: AuthUser['role'][] = ['super_admin', 'admin', 'manager', 'staff'];
const MANAGER_ROLES: AuthUser['role'][] = ['super_admin', 'admin', 'manager'];
const ADMIN_ROLES: AuthUser['role'][] = ['super_admin', 'admin'];

function generateReceiptForPayment(paymentId: number): any {
  const existing = db.prepare('SELECT * FROM receipts WHERE payment_id = ?').get(paymentId);
  if (existing) return existing;

  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId) as any;
  if (!payment || payment.status !== 'Confirmed') return null;

  const task = payment.task_id
    ? (db.prepare('SELECT * FROM tasks WHERE id = ?').get(payment.task_id) as any)
    : null;

  const receiptNumber = nextSequenceCode('RCP', 'receipts', 'receipt_number', 5);
  const serviceDesc = task ? `${task.service_name} — ${task.title}` : `POS / Walk-In Order (${payment.order_number})`;
  const qty = task ? Number(task.quantity || 1) : 1;
  const totalAmount = task ? Number(task.total_amount) : Number(payment.amount);
  const unitPrice = qty > 0 ? Math.round((totalAmount / qty) * 100) / 100 : totalAmount;
  const balanceDue = task ? Math.max(0, Number(task.balance_due)) : 0;
  const payStatus = balanceDue <= 0 ? 'Paid in Full' : 'Partial Payment';
  const methodLabel =
    payment.method === 'mpesa_paybill'
      ? 'M-PESA PayBill (714777)'
      : payment.method === 'split'
      ? 'Split (Cash + M-PESA)'
      : 'Cash';

  const now = new Date().toISOString();
  const res = db
    .prepare(`
      INSERT INTO receipts (
        receipt_number, payment_id, task_id, order_number, task_number,
        customer_name, customer_phone, service_description, quantity, unit_price,
        total_amount, amount_paid, balance_due, mpesa_code, payment_method,
        payment_date, payment_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      receiptNumber,
      payment.id,
      payment.task_id || null,
      payment.order_number,
      task ? task.task_number : payment.order_number,
      payment.customer_name,
      payment.customer_phone,
      serviceDesc,
      qty,
      unitPrice,
      totalAmount,
      payment.amount,
      balanceDue,
      payment.mpesa_code || '',
      methodLabel,
      payment.verified_at || payment.created_at,
      payStatus,
      now
    );

  createNotification(
    payment.customer_id || null,
    'admin',
    'receipt_generated',
    `Receipt ${receiptNumber} Issued`,
    `Receipt ${receiptNumber} for KES ${Number(payment.amount).toLocaleString()} is ready for download.`
  );

  return db.prepare('SELECT * FROM receipts WHERE id = ?').get(res.lastInsertRowid);
}

// ==================== AUTH & BOOTSTRAP ROUTES ====================

const DEFAULT_ADMIN_EMAIL = 'francismuteginduku@gmail.com';

app.get('/api/auth/bootstrap-status', (_req, res) => {
  const adminRow = db
    .prepare("SELECT id FROM users WHERE role = 'super_admin' LIMIT 1")
    .get();
  const hasEnvPasscode = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE && process.env.ADMIN_BOOTSTRAP_PASSCODE.trim().length > 0);
  res.json({
    needsAdminSetup: !adminRow,
    hasEnvPasscode,
  });
});

app.post('/api/auth/claim-admin', rateLimit(10, 60000), (req, res) => {
  const existingAdmin = db
    .prepare("SELECT id FROM users WHERE role = 'super_admin' LIMIT 1")
    .get();
  const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim();

  if (existingAdmin) {
    return res.status(403).json({ error: 'Super Administrator account has already been claimed.' });
  }

  const { full_name, email = DEFAULT_ADMIN_EMAIL, phone, password, passcode } = req.body || {};
  if (envPasscode && passcode !== envPasscode) {
    return res.status(403).json({ error: 'Invalid server bootstrap passcode.' });
  }
  if (!full_name || !email || !phone || !password || String(password).length < 8) {
    return res.status(400).json({ error: 'Provide full name, email, phone, and a password of at least 8 characters.' });
  }

  const cleanEmail = String(email || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  const dup = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (dup) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const hash = bcrypt.hashSync(String(password), 10);
  const now = new Date().toISOString();
  const result = db
    .prepare(
      'INSERT INTO users (full_name, phone, email, password_hash, role, is_verified, status, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
    )
    .run(String(full_name).trim(), String(phone).trim(), cleanEmail, hash, 'super_admin', 'active', now);

  const user: AuthUser = {
    id: Number(result.lastInsertRowid),
    email: cleanEmail,
    full_name: String(full_name).trim(),
    phone: String(phone).trim(),
    role: 'super_admin',
  };

  const token = jwt.sign(user, JWT_SECRET, { expiresIn: '12h' });
  logAudit(user.id, user.email, 'CLAIM_SUPER_ADMIN', 'user', String(user.id), 'Initial Super Administrator claimed');
  res.json({ token, user });
});

app.post('/api/auth/register', rateLimit(15, 60000), (req, res) => {
  const { full_name, phone, email, password } = req.body || {};
  if (!full_name || !phone || !email || !password) {
    return res.status(400).json({ error: 'Full name, phone number, email address, and password are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  const cleanEmail = String(email).trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (exists) {
    return res.status(409).json({ error: 'Email address is already registered.' });
  }

  const hash = bcrypt.hashSync(String(password), 10);
  const verCode = String(crypto.randomInt(100000, 999999));
  const now = new Date().toISOString();
  const result = db
    .prepare(
      'INSERT INTO users (full_name, phone, email, password_hash, role, is_verified, verification_code, status, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)'
    )
    .run(String(full_name).trim(), String(phone).trim(), cleanEmail, hash, 'customer', verCode, 'active', now);

  const userId = Number(result.lastInsertRowid);
  const user: AuthUser = {
    id: userId,
    email: cleanEmail,
    full_name: String(full_name).trim(),
    phone: String(phone).trim(),
    role: 'customer',
  };
  const token = jwt.sign(user, JWT_SECRET, { expiresIn: '12h' });

  createNotification(
    null,
    'admin',
    'new_customer',
    'New Customer Registered',
    `${user.full_name} (${user.phone}) created an account.`
  );
  logAudit(userId, cleanEmail, 'REGISTER_CUSTOMER', 'user', String(userId));

  res.status(201).json({
    token,
    user: { ...user, is_verified: false },
    verificationCodeHint: verCode,
  });
});

app.post('/api/auth/verify', requireAuth, (req: AuthedRequest, res) => {
  const { code } = req.body || {};
  const row = db.prepare('SELECT verification_code FROM users WHERE id = ?').get(req.user!.id) as { verification_code: string } | undefined;
  if (!row || !code || String(code).trim() !== row.verification_code) {
    return res.status(400).json({ error: 'Invalid verification code.' });
  }
  db.prepare('UPDATE users SET is_verified = 1, verification_code = NULL WHERE id = ?').run(req.user!.id);
  res.json({ verified: true });
});

app.post('/api/auth/login', rateLimit(20, 60000), (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  const cleanEmail = String(email).trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail) as any;

  // Allow server env passcode override for default admin email (francismuteginduku@gmail.com) if configured
  const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim();
  if (!row && envPasscode && cleanEmail === DEFAULT_ADMIN_EMAIL && password === envPasscode) {
    const hash = bcrypt.hashSync(password, 10);
    const now = new Date().toISOString();
    const r = db
      .prepare(
        'INSERT INTO users (full_name, phone, email, password_hash, role, is_verified, status, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
      )
      .run('QuickNet Super Admin', '0106128242', cleanEmail, hash, 'super_admin', 'active', now);
    const user: AuthUser = {
      id: Number(r.lastInsertRowid),
      email: cleanEmail,
      full_name: 'QuickNet Super Admin',
      phone: '0106128242',
      role: 'super_admin',
    };
    const token = jwt.sign(user, JWT_SECRET, { expiresIn: '12h' });
    return res.json({ token, user: { ...user, is_verified: true } });
  }

  if (!row || row.status !== 'active') {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const validEnvOverride =
    envPasscode &&
    (row.role === 'super_admin' || row.role === 'admin') &&
    password === envPasscode;

  if (!validEnvOverride && !bcrypt.compareSync(String(password), row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const user: AuthUser = {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    phone: row.phone,
    role: row.role,
  };
  const token = jwt.sign(user, JWT_SECRET, { expiresIn: '12h' });
  logAudit(row.id, row.email, 'LOGIN', 'user', String(row.id));

  res.json({
    token,
    user: { ...user, is_verified: Boolean(row.is_verified) },
  });
});

app.post('/api/auth/forgot-password', rateLimit(10, 60000), (req, res) => {
  const { email } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email is required.' });
  const cleanEmail = String(email).trim().toLowerCase();
  const row = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail) as { id: number } | undefined;
  if (!row) {
    return res.json({ message: 'If an account matches that email, a reset code has been issued.' });
  }
  const code = String(crypto.randomInt(100000, 999999));
  const expires = new Date(Date.now() + 15 * 60000).toISOString();
  db.prepare('UPDATE users SET reset_code = ?, reset_expires = ? WHERE id = ?').run(code, expires, row.id);
  res.json({
    message: 'Password reset code generated (valid 15 minutes).',
    resetCodeHint: code,
  });
});

app.post('/api/auth/reset-password', rateLimit(10, 60000), (req, res) => {
  const { email, code, new_password } = req.body || {};
  if (!email || !code || !new_password || String(new_password).length < 6) {
    return res.status(400).json({ error: 'Email, reset code, and new password (min 6 chars) are required.' });
  }
  const cleanEmail = String(email).trim().toLowerCase();
  const row = db.prepare('SELECT id, reset_code, reset_expires FROM users WHERE email = ?').get(cleanEmail) as any;
  if (!row || !row.reset_code || row.reset_code !== String(code).trim()) {
    return res.status(400).json({ error: 'Invalid reset code.' });
  }
  if (new Date(row.reset_expires) < new Date()) {
    return res.status(400).json({ error: 'Reset code has expired.' });
  }
  const hash = bcrypt.hashSync(String(new_password), 10);
  db.prepare('UPDATE users SET password_hash = ?, reset_code = NULL, reset_expires = NULL WHERE id = ?').run(hash, row.id);
  res.json({ message: 'Password updated. You can now sign in.' });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const row = db
    .prepare('SELECT id, full_name, phone, email, role, is_verified, verification_code, status, created_at FROM users WHERE id = ?')
    .get(req.user!.id);
  res.json({ user: row });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const { full_name, phone } = req.body || {};
  if (!full_name || !phone) {
    return res.status(400).json({ error: 'Full name and phone are required.' });
  }
  db.prepare('UPDATE users SET full_name = ?, phone = ? WHERE id = ?').run(
    String(full_name).trim(),
    String(phone).trim(),
    req.user!.id
  );
  const updated = db
    .prepare('SELECT id, full_name, phone, email, role, is_verified, status FROM users WHERE id = ?')
    .get(req.user!.id);
  res.json({ user: updated });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const { current_password, new_password } = req.body || {};
  if (!current_password || !new_password || String(new_password).length < 6) {
    return res.status(400).json({ error: 'Provide current password and a new password (min 6 chars).' });
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as any;
  if (!row || !bcrypt.compareSync(String(current_password), row.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect.' });
  }
  const hash = bcrypt.hashSync(String(new_password), 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, req.user!.id);
  res.json({ message: 'Password updated successfully.' });
});

// ==================== PUBLIC CATALOGUE, CALCULATOR, TRACKING & LEAD CAPTURE ====================

app.get('/api/public/bootstrap', (_req, res) => {
  const settings = db.prepare('SELECT * FROM business_settings WHERE id = 1').get();
  const { hours, holidays } = getWorkingRules();
  const services = db
    .prepare("SELECT * FROM services WHERE status = 'active' ORDER BY category ASC, id ASC")
    .all();
  const isOpenNow = isBusinessOpenAt(new Date(), hours, holidays);

  res.json({
    settings,
    workingHours: hours,
    holidays,
    services,
    isOpenNow,
    darajaConfigured: isDarajaConfigured(),
  });
});

app.post('/api/public/calculate-price', (req, res) => {
  const { service_id, quantity = 1, is_urgent = false, discount_amount = 0, govt_charge = 0 } = req.body || {};
  const service = db.prepare('SELECT * FROM services WHERE id = ?').get(service_id) as any;
  if (!service) return res.status(404).json({ error: 'Service not found' });

  const settings = db.prepare('SELECT urgent_surcharge_pct FROM business_settings WHERE id = 1').get() as any;
  const qty = Math.max(1, Number(quantity) || 1);
  const isPerUnit = ['per_page', 'per_word', 'per_hour', 'per_15min', 'per_item', 'per_quantity'].includes(service.pricing_method);
  const baseUnit = Number(service.price_default);
  const subtotal = isPerUnit ? baseUnit * qty : baseUnit;
  const minEst = isPerUnit ? Number(service.price_min) * qty : Number(service.price_min);
  const maxEst = isPerUnit ? Number(service.price_max) * qty : Number(service.price_max);

  const urgentFee = is_urgent ? Math.round(subtotal * (Number(settings.urgent_surcharge_pct || 35) / 100)) : 0;
  const discount = Math.min(subtotal, Math.max(0, Number(discount_amount) || 0));
  const govt = Math.max(0, Number(govt_charge) || 0);
  const total = Math.max(0, subtotal - discount + urgentFee + govt);

  const { hours, holidays } = getWorkingRules();
  const avgMinutes = Math.round((Number(service.est_min_minutes) + Number(service.est_max_minutes)) / 2);
  const schedule = calculateWorkingSchedule(new Date(), avgMinutes, hours, holidays, Boolean(is_urgent));

  res.json({
    serviceName: service.name,
    pricingMethod: service.pricing_method,
    quantity: qty,
    subtotal,
    minEst,
    maxEst,
    urgentFee,
    discount,
    govtCharge: govt,
    estimatedTotal: total,
    schedule,
  });
});

app.get('/api/public/track-task', rateLimit(30, 60000), (req, res) => {
  const q = String(req.query.taskNumber || '').trim().toUpperCase();
  if (!q) return res.status(400).json({ error: 'Task number is required (e.g. QN-2026-00001).' });

  const task = db
    .prepare(`
      SELECT task_number, order_number, service_name, service_category, title, status,
             progress_pct, payment_status, total_amount, deposit_required, final_price_set,
             amount_paid, balance_due, milestones_json, created_at, work_start_at,
             estimated_completion_at, deadline_at, actual_completion_at
      FROM tasks WHERE UPPER(task_number) = ? OR UPPER(order_number) = ?
    `)
    .get(q, q) as any;

  if (!task) return res.status(404).json({ error: 'No task found matching that number.' });

  const { hours, holidays } = getWorkingRules();
  const rem = task.deadline_at
    ? calculateRemainingWorkingMinutes(new Date(), new Date(task.deadline_at), hours, holidays)
    : { remainingWorkingMinutes: 0, isOverdue: false };

  res.json({ task, ...rem });
});

app.get('/api/public/receipt-lookup', rateLimit(30, 60000), optionalAuth, (req: AuthedRequest, res) => {
  const q = String(req.query.query || '').trim().toUpperCase();
  if (!q) return res.status(400).json({ error: 'Enter a receipt number or M-PESA code.' });

  const receipt = db
    .prepare('SELECT * FROM receipts WHERE UPPER(receipt_number) = ? OR UPPER(mpesa_code) = ?')
    .get(q, q) as any;

  if (!receipt) return res.status(404).json({ error: 'No verified receipt found for that reference.' });

  const isStaff = req.user && STAFF_ROLES.includes(req.user.role);
  if (!isStaff) {
    const maskedPhone = receipt.customer_phone.replace(/(\d{4})\d+(\d{2})/, '$1****$2');
    return res.json({
      receipt: {
        ...receipt,
        customer_phone: maskedPhone,
      },
    });
  }
  res.json({ receipt });
});

app.post('/api/public/leads', rateLimit(15, 60000), (req, res) => {
  const { client_name, phone, email, company, service_id, project_title, notes, estimated_value } = req.body || {};
  if (!client_name || !phone || !project_title) {
    return res.status(400).json({ error: 'Name, phone number, and project/enquiry title are required.' });
  }

  let serviceName = '';
  if (service_id) {
    const svc = db.prepare('SELECT name FROM services WHERE id = ?').get(service_id) as any;
    if (svc) serviceName = svc.name;
  }

  const leadCode = nextSequenceCode('LD', 'leads', 'lead_code', 4);
  const now = new Date().toISOString();
  const result = db
    .prepare(`
      INSERT INTO leads (
        lead_code, client_name, phone, email, company, service_id, service_name,
        project_title, notes, source, stage, estimated_value, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Website', 'New Lead', ?, ?, ?)
    `)
    .run(
      leadCode,
      String(client_name).trim(),
      String(phone).trim(),
      String(email || '').trim(),
      String(company || '').trim(),
      service_id || null,
      serviceName,
      String(project_title).trim(),
      String(notes || '').trim(),
      Number(estimated_value) || 0,
      now,
      now
    );

  createNotification(
    null,
    'staff',
    'new_lead',
    `New Lead ${leadCode}: ${project_title}`,
    `${client_name} (${phone}) submitted a project/service enquiry.`
  );

  res.status(201).json({
    lead: db.prepare('SELECT * FROM leads WHERE id = ?').get(result.lastInsertRowid),
  });
});

// Walk-in / Quick Customer Service Request (No account required for selected services)
app.post('/api/public/walkin-request', rateLimit(20, 60000), optionalAuth, (req: AuthedRequest, res) => {
  const {
    customer_id = null,
    customer_name,
    customer_phone,
    customer_email = '',
    service_id,
    title,
    description = '',
    quantity = 1,
    is_urgent = false,
    customer_instructions = '',
    request_quote = false,
    custom_price,
    discount_amount = 0,
    govt_charge = 0,
  } = req.body || {};

  if (!customer_name || !customer_phone || !service_id) {
    return res.status(400).json({ error: 'Customer name, phone number, and service selection are required.' });
  }

  const service = db.prepare('SELECT * FROM services WHERE id = ?').get(service_id) as any;
  if (!service) return res.status(404).json({ error: 'Service not found.' });

  const settings = db.prepare('SELECT urgent_surcharge_pct FROM business_settings WHERE id = 1').get() as any;
  const qty = Math.max(1, Number(quantity) || 1);
  const isStaffActor = Boolean(req.user && STAFF_ROLES.includes(req.user.role));
  const isPerUnit = ['per_page', 'per_word', 'per_hour', 'per_15min', 'per_item', 'per_quantity'].includes(service.pricing_method);
  const defaultBase = isPerUnit ? Number(service.price_default) * qty : Number(service.price_default);
  const hasStaffCustomPrice = isStaffActor && custom_price !== undefined && custom_price !== '' && Number(custom_price) >= 0;
  const basePrice = hasStaffCustomPrice ? Number(custom_price) : defaultBase;
  const discount = isStaffActor ? Math.max(0, Number(discount_amount) || 0) : 0;
  const govt = isStaffActor ? Math.max(0, Number(govt_charge) || 0) : 0;
  const urgentFee = is_urgent ? Math.round(basePrice * (Number(settings.urgent_surcharge_pct || 35) / 100)) : 0;
  const totalAmount = request_quote && !hasStaffCustomPrice ? 0 : Math.max(0, basePrice - discount + urgentFee + govt);
  const depositRequired = totalAmount > 0 ? computeMandatoryDeposit(totalAmount) : 0;
  const finalPriceSet = totalAmount > 0 ? 1 : 0;
  const linkedCustomerId =
    (isStaffActor && customer_id ? Number(customer_id) : null) ||
    resolveCustomerId(customer_email, customer_phone) ||
    (!isStaffActor && req.user ? req.user.id : null);

  const { hours, holidays } = getWorkingRules();
  const avgMin = Math.round((Number(service.est_min_minutes) + Number(service.est_max_minutes)) / 2);
  const schedule = calculateWorkingSchedule(new Date(), avgMin, hours, holidays, Boolean(is_urgent));

  const taskNumber = nextSequenceCode('QN', 'tasks', 'task_number', 5);
  const orderNumber = nextSequenceCode('ORD', 'tasks', 'order_number', 5);
  const now = new Date().toISOString();
  const initialStatus = request_quote && !hasStaffCustomPrice ? 'Awaiting Quotation' : isStaffActor && totalAmount > 0 ? 'Quotation Sent' : 'Awaiting Payment';

  const result = db
    .prepare(`
      INSERT INTO tasks (
        task_number, order_number, customer_id, customer_name, customer_phone, customer_email,
        service_id, service_name, service_category, title, description, quantity, is_urgent,
        is_walk_in, quoted_price, discount_amount, urgent_fee, govt_charge, total_amount,
        deposit_required, final_price_set, amount_paid, balance_due, payment_status,
        quotation_approved, status, priority, customer_instructions, created_at,
        work_start_at, estimated_completion_at, deadline_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'Unpaid', ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      taskNumber,
      orderNumber,
      linkedCustomerId,
      String(customer_name).trim(),
      String(customer_phone).trim(),
      String(customer_email).trim(),
      service.id,
      service.name,
      service.category,
      String(title || service.name).trim(),
      String(description || service.description).trim(),
      qty,
      is_urgent ? 1 : 0,
      linkedCustomerId ? 0 : 1,
      request_quote && !hasStaffCustomPrice ? 0 : basePrice,
      discount,
      urgentFee,
      govt,
      totalAmount,
      depositRequired,
      finalPriceSet,
      totalAmount,
      request_quote && !hasStaffCustomPrice ? 0 : isStaffActor ? 0 : 1,
      initialStatus,
      is_urgent ? 'Urgent' : 'Normal',
      String(customer_instructions).trim(),
      now,
      schedule.workStartAt,
      schedule.estimatedCompletionAt,
      schedule.estimatedCompletionAt
    );

  createNotification(
    null,
    'staff',
    'new_task',
    `New Task ${taskNumber}`,
    `${customer_name} requested ${service.name} (${initialStatus}).`
  );

  if (linkedCustomerId && isStaffActor) {
    createNotification(
      linkedCustomerId,
      '',
      'new_task',
      `New Task Created: ${taskNumber}`,
      totalAmount > 0
        ? `${service.name} created at KES ${totalAmount.toLocaleString()} (50% deposit: KES ${depositRequired.toLocaleString()}).`
        : `${service.name} has been added to your account.`
    );
  }

  res.status(201).json({
    task: db.prepare('SELECT * FROM tasks WHERE id = ?').get(result.lastInsertRowid),
    schedule,
  });
});

// ==================== SERVICES MANAGEMENT ====================

app.get('/api/services', (_req, res) => {
  const rows = db.prepare('SELECT * FROM services ORDER BY category ASC, id ASC').all();
  res.json({ services: rows });
});

app.post('/api/services', requireAuth, requireRole(ADMIN_ROLES), (req: AuthedRequest, res) => {
  const {
    name,
    category,
    description,
    price_default,
    price_min,
    price_max,
    pricing_method = 'per_task',
    est_min_minutes = 30,
    est_max_minutes = 120,
    required_documents = '',
    customer_instructions = '',
    govt_fee_note = '',
    is_pos_quick = 0,
    stock_item_id = null,
    stock_qty_per_unit = 0,
  } = req.body || {};

  if (!name || !category || price_default === undefined) {
    return res.status(400).json({ error: 'Service name, category, and default price are required.' });
  }

  const now = new Date().toISOString();
  const r = db
    .prepare(`
      INSERT INTO services (
        name, category, description, price_default, price_min, price_max,
        pricing_method, est_min_minutes, est_max_minutes, required_documents,
        customer_instructions, govt_fee_note, is_pos_quick, stock_item_id,
        stock_qty_per_unit, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
    `)
    .run(
      String(name).trim(),
      String(category).trim(),
      String(description || '').trim(),
      Number(price_default),
      Number(price_min ?? price_default),
      Number(price_max ?? price_default),
      pricing_method,
      Number(est_min_minutes),
      Number(est_max_minutes),
      String(required_documents).trim(),
      String(customer_instructions).trim(),
      String(govt_fee_note).trim(),
      is_pos_quick ? 1 : 0,
      stock_item_id || null,
      Number(stock_qty_per_unit) || 0,
      now
    );

  logAudit(req.user!.id, req.user!.email, 'CREATE_SERVICE', 'service', String(r.lastInsertRowid), name);
  res.status(201).json({ service: db.prepare('SELECT * FROM services WHERE id = ?').get(r.lastInsertRowid) });
});

app.patch('/api/services/:id', requireAuth, requireRole(ADMIN_ROLES), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id) as any;
  if (!existing) return res.status(404).json({ error: 'Service not found' });

  const fields = [
    'name', 'category', 'description', 'price_default', 'price_min', 'price_max',
    'pricing_method', 'est_min_minutes', 'est_max_minutes', 'required_documents',
    'customer_instructions', 'govt_fee_note', 'is_available', 'is_pos_quick',
    'stock_item_id', 'stock_qty_per_unit', 'status',
  ];

  const updates: string[] = [];
  const params: any[] = [];
  for (const f of fields) {
    if (req.body[f] !== undefined) {
      updates.push(`${f} = ?`);
      params.push(req.body[f]);
    }
  }
  if (updates.length === 0) return res.json({ service: existing });

  params.push(id);
  db.prepare(`UPDATE services SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  logAudit(req.user!.id, req.user!.email, 'UPDATE_SERVICE', 'service', String(id));
  res.json({ service: db.prepare('SELECT * FROM services WHERE id = ?').get(id) });
});

// ==================== LEADS & CLIENT PROJECTS CRM ====================

app.get('/api/leads', requireAuth, requireRole(STAFF_ROLES), (_req, res) => {
  const leads = db
    .prepare(`
      SELECT l.*, u.full_name as assigned_staff_name
      FROM leads l
      LEFT JOIN users u ON l.assigned_staff_id = u.id
      ORDER BY l.created_at DESC
    `)
    .all();
  res.json({ leads });
});

app.post('/api/leads', requireAuth, requireRole(STAFF_ROLES), (req: AuthedRequest, res) => {
  const {
    client_name,
    phone,
    email = '',
    company = '',
    service_id = null,
    service_name = '',
    project_title,
    notes = '',
    source = 'Walk-in',
    stage = 'New Lead',
    estimated_value = 0,
    assigned_staff_id = null,
    follow_up_date = null,
  } = req.body || {};

  if (!client_name || !phone || !project_title) {
    return res.status(400).json({ error: 'Client name, phone, and project title are required.' });
  }

  let resolvedServiceName = service_name;
  if (service_id && !resolvedServiceName) {
    const svc = db.prepare('SELECT name FROM services WHERE id = ?').get(service_id) as any;
    if (svc) resolvedServiceName = svc.name;
  }

  const leadCode = nextSequenceCode('LD', 'leads', 'lead_code', 4);
  const now = new Date().toISOString();
  const r = db
    .prepare(`
      INSERT INTO leads (
        lead_code, client_name, phone, email, company, service_id, service_name,
        project_title, notes, source, stage, estimated_value, assigned_staff_id,
        follow_up_date, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      leadCode,
      String(client_name).trim(),
      String(phone).trim(),
      String(email).trim(),
      String(company).trim(),
      service_id || null,
      resolvedServiceName,
      String(project_title).trim(),
      String(notes).trim(),
      source,
      stage,
      Number(estimated_value) || 0,
      assigned_staff_id || req.user!.id,
      follow_up_date || null,
      now,
      now
    );

  logAudit(req.user!.id, req.user!.email, 'CREATE_LEAD', 'lead', leadCode);
  res.status(201).json({ lead: db.prepare('SELECT * FROM leads WHERE id = ?').get(r.lastInsertRowid) });
});

app.patch('/api/leads/:id', requireAuth, requireRole(STAFF_ROLES), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM leads WHERE id = ?').get(id) as any;
  if (!existing) return res.status(404).json({ error: 'Lead not found' });

  const fields = [
    'client_name', 'phone', 'email', 'company', 'service_id', 'service_name',
    'project_title', 'notes', 'source', 'stage', 'estimated_value',
    'assigned_staff_id', 'follow_up_date',
  ];
  const updates: string[] = ['updated_at = ?'];
  const params: any[] = [new Date().toISOString()];
  for (const f of fields) {
    if (req.body[f] !== undefined) {
      updates.push(`${f} = ?`);
      params.push(req.body[f]);
    }
  }
  params.push(id);
  db.prepare(`UPDATE leads SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  res.json({ lead: db.prepare('SELECT * FROM leads WHERE id = ?').get(id) });
});

app.post('/api/leads/:id/convert', requireAuth, requireRole(STAFF_ROLES), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(id) as any;
  if (!lead) return res.status(404).json({ error: 'Lead not found' });
  if (lead.converted_task_id) {
    return res.status(400).json({ error: 'This lead has already been converted into a project task.' });
  }

  const taskNumber = nextSequenceCode('QN', 'tasks', 'task_number', 5);
  const orderNumber = nextSequenceCode('ORD', 'tasks', 'order_number', 5);
  const now = new Date().toISOString();
  const { hours, holidays } = getWorkingRules();
  const schedule = calculateWorkingSchedule(new Date(), 480, hours, holidays, false);

  const amount = Number(lead.estimated_value) || 500;
  const depositRequired = computeMandatoryDeposit(amount);
  const linkedCustomerId = resolveCustomerId(lead.email, lead.phone);
  const milestones = JSON.stringify([
    { label: 'Discovery & Requirements', done: true },
    { label: 'Draft / Production', done: false },
    { label: 'Client Review & Delivery', done: false },
  ]);

  const r = db
    .prepare(`
      INSERT INTO tasks (
        task_number, order_number, customer_id, customer_name, customer_phone, customer_email,
        service_id, service_name, service_category, title, description, quantity,
        milestones_json, quoted_price, total_amount, deposit_required, final_price_set,
        balance_due, payment_status, quotation_approved, status, priority,
        assigned_staff_id, progress_pct, created_at, work_start_at,
        estimated_completion_at, deadline_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 1, ?, 'Unpaid', 0, 'Quotation Sent', 'Normal', ?, 15, ?, ?, ?, ?)
    `)
    .run(
      taskNumber,
      orderNumber,
      linkedCustomerId,
      lead.client_name,
      lead.phone,
      lead.email || '',
      lead.service_id || null,
      lead.service_name || 'Business & Professional Services',
      'Client Project',
      lead.project_title,
      lead.notes || lead.project_title,
      milestones,
      amount,
      amount,
      depositRequired,
      amount,
      lead.assigned_staff_id || req.user!.id,
      now,
      schedule.workStartAt,
      schedule.estimatedCompletionAt,
      schedule.estimatedCompletionAt
    );

  db.prepare("UPDATE leads SET stage = 'Won', converted_task_id = ?, updated_at = ? WHERE id = ?").run(
    r.lastInsertRowid,
    now,
    id
  );
  logAudit(req.user!.id, req.user!.email, 'CONVERT_LEAD_TO_PROJECT', 'lead', lead.lead_code, `Created ${taskNumber}`);

  res.json({
    lead: db.prepare('SELECT * FROM leads WHERE id = ?').get(id),
    task: db.prepare('SELECT * FROM tasks WHERE id = ?').get(r.lastInsertRowid),
  });
});

// ==================== TASKS, QUOTATIONS & FILE MANAGEMENT ====================

app.get('/api/tasks', requireAuth, (req: AuthedRequest, res) => {
  const isStaff = STAFF_ROLES.includes(req.user!.role);
  const allRows = db
    .prepare(`
      SELECT t.*, u.full_name as assigned_staff_name
      FROM tasks t
      LEFT JOIN users u ON t.assigned_staff_id = u.id
      ORDER BY t.created_at DESC
    `)
    .all() as any[];

  const rows = isStaff
    ? allRows
    : allRows.filter(
        (t) =>
          t.customer_id === req.user!.id ||
          (t.customer_email && t.customer_email.toLowerCase() === req.user!.email.toLowerCase()) ||
          phonesMatch(t.customer_phone, req.user!.phone)
      );

  const { hours, holidays } = getWorkingRules();
  const now = new Date();

  const enriched = rows.map((t) => {
    const files = db
      .prepare('SELECT id, task_id, uploader_name, file_role, original_name, mime_type, size_bytes, created_at FROM task_files WHERE task_id = ? ORDER BY created_at DESC')
      .all(t.id);
    const taskPayments = db
      .prepare(`
        SELECT p.id, p.order_number, p.amount, p.mpesa_code, p.payment_type, p.method,
               p.status, p.rejection_reason, p.admin_feedback, p.created_at, p.verified_at,
               r.receipt_number
        FROM payments p
        LEFT JOIN receipts r ON r.payment_id = p.id
        WHERE p.task_id = ?
        ORDER BY p.created_at DESC
      `)
      .all(t.id) as any[];
    const pendingAmount = taskPayments
      .filter((p) => p.status === 'Pending Verification')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const rem = t.deadline_at && !['Completed', 'Cancelled', 'Refunded'].includes(t.status)
      ? calculateRemainingWorkingMinutes(now, new Date(t.deadline_at), hours, holidays)
      : { remainingWorkingMinutes: 0, isOverdue: false };
    const depositReq = Number(t.deposit_required || computeMandatoryDeposit(t.total_amount));
    const paid = Number(t.amount_paid || 0);
    const depositRemaining = Math.max(0, depositReq - paid);
    return {
      ...t,
      deposit_required: depositReq,
      final_price_set: Boolean(t.final_price_set || Number(t.total_amount) > 0),
      deposit_remaining: depositRemaining,
      deposit_met: depositReq > 0 && paid >= depositReq,
      pending_amount: pendingAmount,
      payments: taskPayments,
      files,
      remainingWorkingMinutes: rem.remainingWorkingMinutes,
      isOverdue: rem.isOverdue,
    };
  });

  res.json({ tasks: enriched });
});

app.patch('/api/tasks/:id', requireAuth, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as any;
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const isStaff = STAFF_ROLES.includes(req.user!.role);
  const isOwner =
    task.customer_id === req.user!.id ||
    (task.customer_email && task.customer_email.toLowerCase() === req.user!.email.toLowerCase()) ||
    phonesMatch(task.customer_phone, req.user!.phone);

  if (!isStaff && !isOwner) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const now = new Date().toISOString();

  // Customer actions: approve quotation or cancel before work begins
  if (!isStaff) {
    const { action } = req.body || {};
    if (action === 'approve_quote') {
      db.prepare("UPDATE tasks SET quotation_approved = 1, status = 'Awaiting Payment' WHERE id = ?").run(id);
      createNotification(null, 'staff', 'quote_approved', `Quotation Approved: ${task.task_number}`, `${task.customer_name} approved KES ${task.total_amount}.`);
      return res.json({ task: db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) });
    }
    if (action === 'cancel' && ['New Request', 'Awaiting Quotation', 'Quotation Sent', 'Awaiting Payment'].includes(task.status)) {
      db.prepare("UPDATE tasks SET status = 'Cancelled' WHERE id = ?").run(id);
      return res.json({ task: db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) });
    }
    return res.status(403).json({ error: 'Customers can only approve quotations or cancel pending requests.' });
  }

  // Staff / Manager / Admin updates
  const {
    status,
    progress_pct,
    assigned_staff_id,
    quoted_price,
    discount_amount,
    urgent_fee,
    govt_charge,
    priority,
    title,
    description,
    quantity,
    customer_id,
    customer_name,
    customer_phone,
    customer_email,
    staff_notes,
    deadline_at,
    milestones_json,
  } = req.body || {};

  const updates: string[] = [];
  const params: any[] = [];

  let effectiveStatus = status;
  let resolvedCid = customer_id !== undefined ? (customer_id ? Number(customer_id) : null) : task.customer_id;
  const nextEmail = customer_email !== undefined ? String(customer_email).trim() : task.customer_email;
  const nextPhone = customer_phone !== undefined ? String(customer_phone).trim() : task.customer_phone;
  if (!resolvedCid) {
    resolvedCid = resolveCustomerId(nextEmail, nextPhone);
  }
  if (resolvedCid !== task.customer_id) {
    updates.push('customer_id = ?');
    params.push(resolvedCid);
  }
  if (customer_name !== undefined) {
    updates.push('customer_name = ?');
    params.push(String(customer_name).trim());
  }
  if (customer_phone !== undefined) {
    updates.push('customer_phone = ?');
    params.push(nextPhone);
  }
  if (customer_email !== undefined) {
    updates.push('customer_email = ?');
    params.push(nextEmail);
  }
  if (title !== undefined && String(title).trim()) {
    updates.push('title = ?');
    params.push(String(title).trim());
  }
  if (description !== undefined) {
    updates.push('description = ?');
    params.push(String(description).trim());
  }
  if (quantity !== undefined) {
    updates.push('quantity = ?');
    params.push(Math.max(1, Number(quantity) || 1));
  }

  if (
    quoted_price !== undefined ||
    discount_amount !== undefined ||
    urgent_fee !== undefined ||
    govt_charge !== undefined
  ) {
    const qp = quoted_price !== undefined ? Math.max(0, Number(quoted_price) || 0) : Number(task.quoted_price);
    const disc = discount_amount !== undefined ? Math.max(0, Number(discount_amount) || 0) : Number(task.discount_amount);
    const urg = urgent_fee !== undefined ? Math.max(0, Number(urgent_fee) || 0) : Number(task.urgent_fee || 0);
    const govt = govt_charge !== undefined ? Math.max(0, Number(govt_charge) || 0) : Number(task.govt_charge);
    const total = Math.max(0, qp - disc + urg + govt);
    const depositRequired = computeMandatoryDeposit(total);
    const finalPriceSet = total > 0 ? 1 : 0;
    const paid = Number(task.amount_paid || 0);
    const bal = Math.max(0, total - paid);

    updates.push(
      'quoted_price = ?',
      'discount_amount = ?',
      'urgent_fee = ?',
      'govt_charge = ?',
      'total_amount = ?',
      'deposit_required = ?',
      'final_price_set = ?',
      'balance_due = ?'
    );
    params.push(qp, disc, urg, govt, total, depositRequired, finalPriceSet, bal);

    if (task.payment_status !== 'Pending Verification' && task.payment_status !== 'Refunded') {
      const nextPayStatus = total > 0 && bal <= 0 ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid';
      updates.push('payment_status = ?');
      params.push(nextPayStatus);
    }

    if (total > 0 && (!effectiveStatus || effectiveStatus === task.status) && ['New Request', 'Awaiting Quotation'].includes(task.status)) {
      effectiveStatus = 'Quotation Sent';
    }

    if (total > 0) {
      createNotification(
        resolvedCid || null,
        '',
        'quotation_sent',
        `Final Price Updated: ${task.task_number}`,
        `Final price for ${task.service_name} is KES ${total.toLocaleString()}. Mandatory 50% deposit: KES ${depositRequired.toLocaleString()}.`
      );
    }
  }

  if (effectiveStatus !== undefined) {
    updates.push('status = ?');
    params.push(effectiveStatus);
    if (effectiveStatus === 'Completed' && !task.actual_completion_at) {
      updates.push('actual_completion_at = ?', 'progress_pct = 100');
      params.push(now);

      // Auto-deduct service stock if configured
      if (task.service_id) {
        const svc = db.prepare('SELECT stock_item_id, stock_qty_per_unit FROM services WHERE id = ?').get(task.service_id) as any;
        if (svc && svc.stock_item_id && svc.stock_qty_per_unit > 0) {
          const deduct = Number(svc.stock_qty_per_unit) * Number(task.quantity || 1);
          db.prepare('UPDATE inventory_items SET quantity = MAX(0, quantity - ?), updated_at = ? WHERE id = ?').run(
            deduct,
            now,
            svc.stock_item_id
          );
          db.prepare(
            'INSERT INTO stock_movements (item_id, movement_type, quantity_delta, reference, note, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).run(svc.stock_item_id, 'service_deduction', -deduct, task.task_number, `Completed ${task.service_name}`, req.user!.full_name, now);
        }
      }

      createNotification(
        resolvedCid || null,
        '',
        'task_completed',
        `Task Completed: ${task.task_number}`,
        `Your task "${task.title}" is completed and ready.`
      );
    } else if (effectiveStatus !== task.status) {
      createNotification(
        resolvedCid || null,
        '',
        'task_updated',
        `Task ${task.task_number}: ${effectiveStatus}`,
        `Status updated to ${effectiveStatus}.`
      );
    }
  }

  if (progress_pct !== undefined) {
    updates.push('progress_pct = ?');
    params.push(Math.min(100, Math.max(0, Number(progress_pct))));
  }
  if (assigned_staff_id !== undefined) {
    updates.push('assigned_staff_id = ?');
    params.push(assigned_staff_id || null);
    if (assigned_staff_id) {
      createNotification(Number(assigned_staff_id), '', 'task_assigned', `Assigned Task ${task.task_number}`, `You were assigned "${task.title}".`);
    }
  }
  if (priority !== undefined) {
    updates.push('priority = ?');
    params.push(priority);
  }
  if (staff_notes !== undefined) {
    updates.push('staff_notes = ?');
    params.push(String(staff_notes));
  }
  if (deadline_at !== undefined) {
    updates.push('deadline_at = ?');
    params.push(deadline_at);
  }
  if (milestones_json !== undefined) {
    updates.push('milestones_json = ?');
    params.push(typeof milestones_json === 'string' ? milestones_json : JSON.stringify(milestones_json));
  }

  if (updates.length > 0) {
    params.push(id);
    db.prepare(`UPDATE tasks SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  }

  res.json({ task: db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) });
});

app.post('/api/tasks/:id/files', requireAuth, upload.single('file'), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as any;
  if (!task) return res.status(404).json({ error: 'Task not found' });

  const isStaff = STAFF_ROLES.includes(req.user!.role);
  const isOwner = task.customer_id === req.user!.id || (task.customer_email && task.customer_email.toLowerCase() === req.user!.email.toLowerCase());
  if (!isStaff && !isOwner) return res.status(403).json({ error: 'Access denied' });
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  const fileRole = isStaff && req.body?.file_role === 'staff_delivery' ? 'staff_delivery' : 'customer_upload';
  const now = new Date().toISOString();
  const r = db
    .prepare(`
      INSERT INTO task_files (task_id, uploaded_by, uploader_name, file_role, original_name, stored_name, mime_type, size_bytes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(id, req.user!.id, req.user!.full_name, fileRole, req.file.originalname, req.file.filename, req.file.mimetype, req.file.size, now);

  res.status(201).json({ file: db.prepare('SELECT * FROM task_files WHERE id = ?').get(r.lastInsertRowid) });
});

app.get('/api/files/:id/download', requireAuth, (req: AuthedRequest, res) => {
  const fileRow = db.prepare('SELECT f.*, t.customer_id, t.customer_email FROM task_files f JOIN tasks t ON f.task_id = t.id WHERE f.id = ?').get(Number(req.params.id)) as any;
  if (!fileRow) return res.status(404).json({ error: 'File not found' });

  const isStaff = STAFF_ROLES.includes(req.user!.role);
  const isOwner = fileRow.customer_id === req.user!.id || (fileRow.customer_email && fileRow.customer_email.toLowerCase() === req.user!.email.toLowerCase());
  if (!isStaff && !isOwner) return res.status(403).json({ error: 'Unauthorized document access' });

  const resolved = path.resolve(UPLOAD_DIR, fileRow.stored_name);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'File missing on disk' });
  }

  res.download(resolved, fileRow.original_name);
});

// ==================== M-PESA PAYBILL PAYMENTS & VERIFICATION ====================

app.post('/api/mpesa/parse-sms', rateLimit(30, 60000), (req, res) => {
  const { sms_text } = req.body || {};
  const parsed = parseMpesaConfirmationSms(String(sms_text || ''));
  res.json({ parsed });
});

app.post('/api/payments/submit', rateLimit(20, 60000), optionalAuth, (req: AuthedRequest, res) => {
  const {
    order_number,
    mpesa_code,
    mpesa_sms_raw = '',
    amount,
    customer_phone,
    customer_name,
    payment_type = 'full',
  } = req.body || {};

  const parsed = mpesa_sms_raw ? parseMpesaConfirmationSms(mpesa_sms_raw) : null;
  const finalCode = String(mpesa_code || parsed?.transactionCode || '').trim().toUpperCase();
  const finalAmount = Number(amount || parsed?.amount || 0);
  const finalPhone = String(customer_phone || parsed?.senderPhone || req.user?.phone || '').trim();
  const finalOrder = String(order_number || '').trim().toUpperCase();

  if (!finalOrder || !finalCode || finalAmount <= 0 || !finalPhone) {
    return res.status(400).json({ error: 'Order number, M-PESA transaction code, valid KES amount, and phone number are required.' });
  }
  if (!/^[A-Z0-9]{8,14}$/.test(finalCode)) {
    return res.status(400).json({ error: 'Invalid M-PESA transaction code format (e.g. UAB9K7M2P1).' });
  }

  // Prevent duplicate transaction code submission
  const duplicate = db
    .prepare("SELECT id, order_number, status FROM payments WHERE UPPER(mpesa_code) = ? AND status != 'Rejected'")
    .get(finalCode) as any;
  if (duplicate) {
    return res.status(409).json({
      error: `Duplicate transaction code ${finalCode} has already been submitted for order ${duplicate.order_number} (${duplicate.status}).`,
    });
  }

  const task = db
    .prepare('SELECT * FROM tasks WHERE UPPER(order_number) = ? OR UPPER(task_number) = ?')
    .get(finalOrder, finalOrder) as any;
  if (!task) {
    return res.status(404).json({ error: `Order or Task ${finalOrder} not found.` });
  }

  if (Number(task.total_amount || 0) <= 0) {
    return res.status(400).json({
      error: 'The Administrator has not set the final price for this task yet. Please wait for your final price quote before submitting payment.',
    });
  }

  const depositReq = Number(task.deposit_required || computeMandatoryDeposit(task.total_amount));
  const alreadyPaid = Number(task.amount_paid || 0);
  const remainingDeposit = Math.max(0, depositReq - alreadyPaid);
  if (remainingDeposit > 0 && finalAmount < remainingDeposit) {
    return res.status(400).json({
      error: `Mandatory 50% deposit required: minimum payment is KES ${remainingDeposit.toLocaleString()} (half of final price KES ${Number(task.total_amount).toLocaleString()}).`,
    });
  }

  const paybillUsed = parsed?.paybill || '714777';
  const accountUsed = parsed?.accountNumber || '440200196866';
  const now = new Date().toISOString();

  // Manual payment verification: all M-PESA PayBill submissions enter Pending Verification until manually approved by Admin/Manager
  const payRes = db
    .prepare(`
      INSERT INTO payments (
        order_number, task_id, customer_id, customer_name, customer_phone,
        payment_type, method, amount, mpesa_amount, mpesa_code, mpesa_sms_raw,
        paybill_used, account_used, sender_phone, tx_date, tx_time, status,
        verified_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'mpesa_paybill', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Verification', NULL, ?)
    `)
    .run(
      task.order_number,
      task.id,
      req.user?.id || task.customer_id || null,
      customer_name || task.customer_name,
      finalPhone,
      payment_type,
      finalAmount,
      finalAmount,
      finalCode,
      String(mpesa_sms_raw).trim(),
      paybillUsed,
      accountUsed,
      parsed?.senderPhone || finalPhone,
      parsed?.txDate || now.slice(0, 10),
      parsed?.txTime || '',
      now
    );

  const paymentId = Number(payRes.lastInsertRowid);

  db.prepare(
    "UPDATE tasks SET payment_status = 'Pending Verification', status = CASE WHEN status = 'Awaiting Payment' THEN 'Payment Verification' ELSE status END WHERE id = ?"
  ).run(task.id);

  createNotification(
    null,
    'admin',
    'payment_submitted',
    `Manual Verification Needed: ${finalCode}`,
    `${customer_name || task.customer_name} submitted KES ${finalAmount.toLocaleString()} for ${task.task_number}.`
  );

  res.status(201).json({
    payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId),
    receipt: null,
    autoVerified: false,
    message:
      'Payment confirmation submitted. An Administrator will manually verify your M-PESA transaction against PayBill 714777 before issuing your official receipt.',
  });
});

app.get('/api/payments', requireAuth, (req: AuthedRequest, res) => {
  const isStaff = STAFF_ROLES.includes(req.user!.role);
  const allRows = db
    .prepare(`
      SELECT p.*, t.task_number, t.title as task_title, t.service_name, t.customer_id as task_customer_id,
             t.customer_email as task_customer_email, t.customer_phone as task_customer_phone,
             r.receipt_number
      FROM payments p
      LEFT JOIN tasks t ON p.task_id = t.id
      LEFT JOIN receipts r ON r.payment_id = p.id
      ORDER BY CASE WHEN p.status = 'Pending Verification' THEN 0 ELSE 1 END, p.created_at DESC
    `)
    .all() as any[];

  const rows = isStaff
    ? allRows
    : allRows.filter(
        (p) =>
          p.customer_id === req.user!.id ||
          p.task_customer_id === req.user!.id ||
          (p.task_customer_email && p.task_customer_email.toLowerCase() === req.user!.email.toLowerCase()) ||
          phonesMatch(p.customer_phone, req.user!.phone) ||
          phonesMatch(p.task_customer_phone, req.user!.phone)
      );
  res.json({ payments: rows });
});

app.post('/api/payments/:id/verify', requireAuth, requireRole(MANAGER_ROLES), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { action, rejection_reason = '', admin_feedback = '' } = req.body || {};
  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(id) as any;
  if (!payment) return res.status(404).json({ error: 'Payment record not found' });

  const normalizedAction = String(action || '').trim().toLowerCase();
  const now = new Date().toISOString();
  const linkedTask = payment.task_id
    ? (db.prepare('SELECT * FROM tasks WHERE id = ?').get(payment.task_id) as any)
    : null;
  const notifyUserId =
    payment.customer_id ||
    linkedTask?.customer_id ||
    resolveCustomerId(linkedTask?.customer_email, payment.customer_phone) ||
    null;

  if (normalizedAction === 'approve' || normalizedAction === 'approved') {
    if (payment.status === 'Confirmed') {
      return res.status(400).json({ error: 'Payment is already approved and confirmed.' });
    }
    const feedbackText = String(
      admin_feedback || 'Payment verified and approved on M-PESA PayBill 714777.'
    ).trim();

    db.prepare(
      "UPDATE payments SET status = 'Confirmed', verified_by = ?, verified_at = ?, rejection_reason = '', admin_feedback = ? WHERE id = ?"
    ).run(req.user!.id, now, feedbackText, id);

    if (linkedTask) {
      const newPaid = Number(linkedTask.amount_paid || 0) + Number(payment.amount);
      const newBal = Math.max(0, Number(linkedTask.total_amount) - newPaid);
      const depositReq = Number(linkedTask.deposit_required || computeMandatoryDeposit(linkedTask.total_amount));
      const payStatus = newBal <= 0 ? 'Paid' : 'Partial';
      let nextStatus = linkedTask.status;
      if (newBal <= 0 && ['Awaiting Payment', 'Payment Verification', 'Quotation Sent'].includes(linkedTask.status)) {
        nextStatus = 'Paid';
      } else if (newPaid >= depositReq && ['Awaiting Payment', 'Payment Verification', 'Quotation Sent'].includes(linkedTask.status)) {
        nextStatus = 'In Progress';
      }
      db.prepare('UPDATE tasks SET amount_paid = ?, balance_due = ?, payment_status = ?, quotation_approved = 1, status = ? WHERE id = ?').run(
        newPaid,
        newBal,
        payStatus,
        nextStatus,
        linkedTask.id
      );
    }

    const receipt = generateReceiptForPayment(id);
    logAudit(req.user!.id, req.user!.email, 'APPROVE_PAYMENT', 'payment', String(id), `Code: ${payment.mpesa_code} | ${feedbackText}`);
    createNotification(
      notifyUserId,
      '',
      'payment_confirmed',
      'Payment Approved',
      `Your M-PESA payment ${payment.mpesa_code || payment.order_number} of KES ${Number(payment.amount).toLocaleString()} was approved. Feedback: ${feedbackText}`
    );
    return res.json({ payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(id), receipt });
  }

  if (normalizedAction === 'pending') {
    if (payment.status === 'Confirmed') {
      return res.status(400).json({ error: 'Approved payments with issued receipts cannot be moved back to pending.' });
    }
    const feedbackText = String(
      admin_feedback || 'Payment is currently pending verification by the Administrator.'
    ).trim();

    db.prepare(
      "UPDATE payments SET status = 'Pending Verification', verified_by = ?, verified_at = NULL, rejection_reason = '', admin_feedback = ? WHERE id = ?"
    ).run(req.user!.id, feedbackText, id);

    if (linkedTask) {
      db.prepare(
        "UPDATE tasks SET payment_status = 'Pending Verification', status = CASE WHEN status = 'Awaiting Payment' THEN 'Payment Verification' ELSE status END WHERE id = ?"
      ).run(linkedTask.id);
    }

    logAudit(req.user!.id, req.user!.email, 'PENDING_PAYMENT', 'payment', String(id), `Code: ${payment.mpesa_code} | ${feedbackText}`);
    createNotification(
      notifyUserId,
      '',
      'payment_pending',
      'Payment Pending Confirmation',
      `Your M-PESA payment ${payment.mpesa_code || payment.order_number} of KES ${Number(payment.amount).toLocaleString()} is marked Pending. Feedback: ${feedbackText}`
    );
    return res.json({ payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(id) });
  }

  if (normalizedAction === 'reject' || normalizedAction === 'decline' || normalizedAction === 'declined') {
    if (payment.status === 'Confirmed') {
      return res.status(400).json({ error: 'Approved payments cannot be declined; use Refunds instead.' });
    }
    const reasonText = String(
      admin_feedback || rejection_reason || 'Transaction could not be matched on PayBill 714777'
    ).trim();

    db.prepare(
      "UPDATE payments SET status = 'Rejected', verified_by = ?, verified_at = ?, rejection_reason = ?, admin_feedback = ? WHERE id = ?"
    ).run(req.user!.id, now, reasonText, reasonText, id);

    if (linkedTask) {
      db.prepare(
        "UPDATE tasks SET payment_status = CASE WHEN amount_paid > 0 THEN 'Partial' ELSE 'Unpaid' END, status = CASE WHEN status = 'Payment Verification' THEN 'Awaiting Payment' ELSE status END WHERE id = ?"
      ).run(linkedTask.id);
    }

    logAudit(req.user!.id, req.user!.email, 'REJECT_PAYMENT', 'payment', String(id), reasonText);
    createNotification(
      notifyUserId,
      '',
      'payment_rejected',
      'Payment Declined',
      `Your M-PESA payment ${payment.mpesa_code || payment.order_number} of KES ${Number(payment.amount).toLocaleString()} was declined. Feedback: ${reasonText}`
    );
    return res.json({ payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(id) });
  }

  res.status(400).json({ error: 'Invalid verification action.' });
});

app.get('/api/mpesa/daraja-records', requireAuth, requireRole(MANAGER_ROLES), (_req, res) => {
  const records = db.prepare('SELECT * FROM mpesa_daraja_records ORDER BY created_at DESC').all();
  res.json({ records, darajaConfigured: isDarajaConfigured() });
});

app.post('/api/mpesa/daraja-records', requireAuth, requireRole(ADMIN_ROLES), (req: AuthedRequest, res) => {
  const { tx_code, amount, sender_phone = '0700000000', paybill = '714777', account_number = '440200196866' } = req.body || {};
  if (!tx_code || !amount) return res.status(400).json({ error: 'Transaction code and amount required.' });
  const cleanCode = String(tx_code).trim().toUpperCase();
  const now = new Date().toISOString();
  try {
    const r = db
      .prepare('INSERT INTO mpesa_daraja_records (tx_code, amount, paybill, account_number, sender_phone, tx_time, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(cleanCode, Number(amount), String(paybill), String(account_number), String(sender_phone), now, now);
    logAudit(req.user!.id, req.user!.email, 'ADD_DARAJA_RECORD', 'mpesa_daraja', cleanCode);
    res.status(201).json({ record: db.prepare('SELECT * FROM mpesa_daraja_records WHERE id = ?').get(r.lastInsertRowid) });
  } catch {
    res.status(409).json({ error: `Daraja record ${cleanCode} already exists.` });
  }
});

// ==================== CYBER CAFE POS (WALK-IN & ACCOUNT CHECKOUT) ====================

app.post('/api/pos/checkout', requireAuth, requireRole(STAFF_ROLES), (req: AuthedRequest, res) => {
  const {
    customer_id = null,
    customer_name = 'Walk-in Customer',
    customer_phone = '0700000000',
    items = [],
    discount_amount = 0,
    method = 'cash',
    cash_amount = 0,
    mpesa_amount = 0,
    mpesa_code = '',
  } = req.body || {};

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Select at least one service or product item for POS checkout.' });
  }

  let subtotal = 0;
  const lineDescriptions: string[] = [];
  const now = new Date().toISOString();

  for (const item of items) {
    const qty = Math.max(1, Number(item.quantity) || 1);
    const unitPrice = Math.max(0, Number(item.unit_price) || 0);
    subtotal += qty * unitPrice;
    lineDescriptions.push(`${item.name} x${qty}`);
  }

  const discount = Math.min(subtotal, Math.max(0, Number(discount_amount) || 0));
  const totalAmount = Math.max(0, subtotal - discount);

  let finalCash = 0;
  let finalMpesa = 0;
  let paymentStatus: 'Confirmed' | 'Pending Verification' = 'Confirmed';

  if (method === 'cash') {
    finalCash = totalAmount;
  } else if (method === 'mpesa_paybill') {
    finalMpesa = totalAmount;
    if (!mpesa_code) return res.status(400).json({ error: 'M-PESA transaction code is required for M-PESA POS checkout.' });
    const dup = db.prepare("SELECT id FROM payments WHERE UPPER(mpesa_code) = ? AND status != 'Rejected'").get(String(mpesa_code).trim().toUpperCase());
    if (dup) return res.status(409).json({ error: 'Duplicate M-PESA transaction code.' });
    paymentStatus = 'Pending Verification';
  } else if (method === 'split') {
    finalCash = Math.max(0, Number(cash_amount) || 0);
    finalMpesa = Math.max(0, Number(mpesa_amount) || 0);
    if (Math.abs(finalCash + finalMpesa - totalAmount) > 1) {
      return res.status(400).json({ error: 'Split Cash + M-PESA amounts must equal the order total.' });
    }
    if (finalMpesa > 0) {
      if (!mpesa_code) {
        return res.status(400).json({ error: 'Provide the M-PESA transaction code for the M-PESA portion.' });
      }
      const dup = db.prepare("SELECT id FROM payments WHERE UPPER(mpesa_code) = ? AND status != 'Rejected'").get(String(mpesa_code).trim().toUpperCase());
      if (dup) return res.status(409).json({ error: 'Duplicate M-PESA transaction code.' });
      paymentStatus = 'Pending Verification';
    }
  }

  const taskNumber = nextSequenceCode('QN', 'tasks', 'task_number', 5);
  const orderNumber = nextSequenceCode('ORD', 'tasks', 'order_number', 5);
  const cleanCode = mpesa_code ? String(mpesa_code).trim().toUpperCase() : null;

  const taskRes = db
    .prepare(`
      INSERT INTO tasks (
        task_number, order_number, customer_id, customer_name, customer_phone,
        service_name, service_category, title, description, quantity, is_walk_in,
        quoted_price, discount_amount, total_amount, amount_paid, balance_due,
        payment_status, quotation_approved, status, priority, assigned_staff_id,
        progress_pct, created_at, work_start_at, estimated_completion_at, actual_completion_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'POS & Walk-In', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'Normal', ?, 100, ?, ?, ?, ?)
    `)
    .run(
      taskNumber,
      orderNumber,
      customer_id || null,
      String(customer_name).trim(),
      String(customer_phone).trim(),
      lineDescriptions.join(', ').slice(0, 120),
      lineDescriptions.join(', ').slice(0, 140),
      `Walk-in / POS Counter Sale: ${lineDescriptions.join(', ')}`,
      items.reduce((s: number, it: any) => s + Number(it.quantity || 1), 0),
      customer_id ? 0 : 1,
      subtotal,
      discount,
      totalAmount,
      paymentStatus === 'Confirmed' ? totalAmount : finalCash,
      paymentStatus === 'Confirmed' ? 0 : finalMpesa,
      paymentStatus === 'Confirmed' ? 'Paid' : 'Pending Verification',
      paymentStatus === 'Confirmed' ? 'Completed' : 'Payment Verification',
      req.user!.id,
      now,
      now,
      now,
      paymentStatus === 'Confirmed' ? now : null
    );

  const taskId = Number(taskRes.lastInsertRowid);

  // Deduct stock for any inventory products or stock-linked services sold
  for (const item of items) {
    const qty = Math.max(1, Number(item.quantity) || 1);
    if (item.kind === 'inventory' && item.id) {
      db.prepare('UPDATE inventory_items SET quantity = MAX(0, quantity - ?), updated_at = ? WHERE id = ?').run(qty, now, item.id);
      db.prepare('INSERT INTO stock_movements (item_id, movement_type, quantity_delta, reference, note, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        item.id, 'sale_deduction', -qty, orderNumber, `POS Sale: ${item.name}`, req.user!.full_name, now
      );
    } else if (item.kind === 'service' && item.id) {
      const svc = db.prepare('SELECT stock_item_id, stock_qty_per_unit FROM services WHERE id = ?').get(item.id) as any;
      if (svc && svc.stock_item_id && svc.stock_qty_per_unit > 0) {
        const deduct = qty * Number(svc.stock_qty_per_unit);
        db.prepare('UPDATE inventory_items SET quantity = MAX(0, quantity - ?), updated_at = ? WHERE id = ?').run(deduct, now, svc.stock_item_id);
        db.prepare('INSERT INTO stock_movements (item_id, movement_type, quantity_delta, reference, note, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
          svc.stock_item_id, 'service_deduction', -deduct, orderNumber, `POS Service: ${item.name}`, req.user!.full_name, now
        );
      }
    }
  }

  const payRes = db
    .prepare(`
      INSERT INTO payments (
        order_number, task_id, customer_id, customer_name, customer_phone,
        payment_type, method, amount, cash_amount, mpesa_amount, mpesa_code,
        paybill_used, account_used, status, verified_by, verified_at, created_at
      ) VALUES (?, ?, ?, ?, ?, 'pos', ?, ?, ?, ?, ?, '714777', '440200196866', ?, ?, ?, ?)
    `)
    .run(
      orderNumber,
      taskId,
      customer_id || null,
      String(customer_name).trim(),
      String(customer_phone).trim(),
      method,
      totalAmount,
      finalCash,
      finalMpesa,
      cleanCode,
      paymentStatus,
      paymentStatus === 'Confirmed' ? req.user!.id : null,
      paymentStatus === 'Confirmed' ? now : null,
      now
    );

  const paymentId = Number(payRes.lastInsertRowid);
  const receipt = paymentStatus === 'Confirmed' ? generateReceiptForPayment(paymentId) : null;

  res.status(201).json({
    task: db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId),
    payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId),
    receipt,
  });
});

// ==================== RECEIPTS ====================

app.get('/api/receipts', requireAuth, (req: AuthedRequest, res) => {
  const isStaff = STAFF_ROLES.includes(req.user!.role);
  const search = String(req.query.q || '').trim().toUpperCase();

  let rows: any[];
  if (isStaff) {
    rows = search
      ? db
          .prepare(
            'SELECT * FROM receipts WHERE UPPER(receipt_number) LIKE ? OR UPPER(mpesa_code) LIKE ? OR UPPER(customer_name) LIKE ? ORDER BY created_at DESC'
          )
          .all(`%${search}%`, `%${search}%`, `%${search}%`)
      : db.prepare('SELECT * FROM receipts ORDER BY created_at DESC').all();
  } else {
    const allReceipts = db
      .prepare(`
        SELECT r.*, p.customer_id as pay_customer_id, p.customer_phone as pay_customer_phone,
               t.customer_id as task_customer_id, t.customer_email as task_customer_email,
               t.customer_phone as task_customer_phone
        FROM receipts r
        JOIN payments p ON r.payment_id = p.id
        LEFT JOIN tasks t ON r.task_id = t.id
        ORDER BY r.created_at DESC
      `)
      .all() as any[];
    rows = allReceipts.filter(
      (r) =>
        r.pay_customer_id === req.user!.id ||
        r.task_customer_id === req.user!.id ||
        (r.task_customer_email && r.task_customer_email.toLowerCase() === req.user!.email.toLowerCase()) ||
        phonesMatch(r.customer_phone, req.user!.phone) ||
        phonesMatch(r.pay_customer_phone, req.user!.phone) ||
        phonesMatch(r.task_customer_phone, req.user!.phone)
    );
  }
  res.json({ receipts: rows });
});

// ==================== REFUNDS (10% FEE, 24H PROCESSING, 12H DEPOSIT) ====================

app.get('/api/refunds', requireAuth, (req: AuthedRequest, res) => {
  const isStaff = STAFF_ROLES.includes(req.user!.role);
  const rows = isStaff
    ? (db.prepare('SELECT * FROM refunds ORDER BY created_at DESC').all() as any[])
    : (db
        .prepare('SELECT * FROM refunds WHERE customer_id = ? OR customer_phone = ? ORDER BY created_at DESC')
        .all(req.user!.id, req.user!.phone) as any[]);

  const now = Date.now();
  const enriched = rows.map((r) => {
    const processingOverdue =
      r.processing_deadline_at &&
      ['Approved', 'Processing'].includes(r.status) &&
      now > new Date(r.processing_deadline_at).getTime();
    const depositOverdue =
      r.deposit_deadline_at &&
      ['Refund Initiated', 'Awaiting Deposit'].includes(r.status) &&
      now > new Date(r.deposit_deadline_at).getTime();
    return { ...r, isOverdue: Boolean(processingOverdue || depositOverdue) };
  });

  res.json({ refunds: enriched });
});

app.post('/api/refunds', requireAuth, (req: AuthedRequest, res) => {
  const {
    receipt_number,
    order_number,
    mpesa_code,
    requested_amount,
    eligibility_type,
    reason,
    supporting_notes = '',
    customer_phone,
    terms_acknowledged,
  } = req.body || {};

  if (!terms_acknowledged) {
    return res.status(400).json({ error: 'You must acknowledge the QuickNet Refund Policy (10% processing fee & 24h+12h timeline).' });
  }
  if (!receipt_number || !reason || !eligibility_type || !requested_amount) {
    return res.status(400).json({ error: 'Receipt number, requested amount, eligibility category, and reason are required.' });
  }

  const receipt = db
    .prepare('SELECT * FROM receipts WHERE UPPER(receipt_number) = ?')
    .get(String(receipt_number).trim().toUpperCase()) as any;
  if (!receipt) {
    return res.status(404).json({ error: 'Verified receipt not found. Refunds can only be requested against verified payments.' });
  }

  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(receipt.payment_id) as any;
  if (!payment || payment.status !== 'Confirmed') {
    return res.status(400).json({ error: 'Original payment must be confirmed before requesting a refund.' });
  }

  const reqAmt = Math.min(Number(receipt.amount_paid), Math.max(1, Number(requested_amount)));
  const estFee = Math.round(reqAmt * 0.1 * 100) / 100;
  const estNet = Math.round((reqAmt - estFee) * 100) / 100;

  const refundRef = nextSequenceCode('RFN', 'refunds', 'refund_ref', 5);
  const now = new Date().toISOString();

  const r = db
    .prepare(`
      INSERT INTO refunds (
        refund_ref, receipt_id, receipt_number, payment_id, task_id, order_number,
        customer_id, customer_name, customer_phone, mpesa_code, original_amount,
        requested_amount, approved_amount, processing_fee, net_refund_amount,
        eligibility_type, reason, supporting_notes, terms_acknowledged, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'Refund Requested', ?)
    `)
    .run(
      refundRef,
      receipt.id,
      receipt.receipt_number,
      payment.id,
      receipt.task_id || null,
      order_number || receipt.order_number,
      req.user!.id,
      req.user!.full_name,
      customer_phone || receipt.customer_phone || req.user!.phone,
      mpesa_code || receipt.mpesa_code || 'CASH',
      receipt.amount_paid,
      reqAmt,
      reqAmt,
      estFee,
      estNet,
      eligibility_type,
      String(reason).trim(),
      String(supporting_notes).trim(),
      now
    );

  const refundId = Number(r.lastInsertRowid);
  db.prepare('INSERT INTO refund_audit_logs (refund_id, actor_id, actor_name, from_status, to_status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    refundId,
    req.user!.id,
    req.user!.full_name,
    null,
    'Refund Requested',
    `Requested KES ${reqAmt} (Est. 10% fee KES ${estFee}, Net KES ${estNet})`,
    now
  );

  if (receipt.task_id) {
    db.prepare("UPDATE tasks SET status = 'Refund Requested' WHERE id = ?").run(receipt.task_id);
  }

  createNotification(null, 'admin', 'refund_requested', `New Refund Request ${refundRef}`, `${req.user!.full_name} requested KES ${reqAmt} on ${receipt.receipt_number}.`);
  createNotification(req.user!.id, '', 'refund_requested', `Refund Request Received (${refundRef})`, `Your refund request of KES ${reqAmt} is under review.`);

  res.status(201).json({ refund: db.prepare('SELECT * FROM refunds WHERE id = ?').get(refundId) });
});

app.patch('/api/refunds/:id', requireAuth, requireRole(ADMIN_ROLES), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const refund = db.prepare('SELECT * FROM refunds WHERE id = ?').get(id) as any;
  if (!refund) return res.status(404).json({ error: 'Refund record not found' });

  const { status, approved_amount, fee_waived, refund_tx_ref, admin_notes } = req.body || {};
  const nextStatus = status || refund.status;

  if (nextStatus === 'Refund Completed' && !(refund_tx_ref || refund.refund_tx_ref)) {
    return res.status(400).json({ error: 'A verified refund transaction reference is required before marking Refund Completed.' });
  }

  const appAmt = approved_amount !== undefined ? Math.min(Number(refund.original_amount), Math.max(0, Number(approved_amount))) : Number(refund.approved_amount || refund.requested_amount);
  const waived = fee_waived !== undefined ? Boolean(fee_waived) : Boolean(refund.fee_waived);
  const fee = waived ? 0 : Math.round(appAmt * 0.1 * 100) / 100;
  const net = Math.round((appAmt - fee) * 100) / 100;

  const now = new Date();
  const nowIso = now.toISOString();
  let approvedAt = refund.approved_at;
  let processingDeadline = refund.processing_deadline_at;
  let initiatedAt = refund.initiated_at;
  let depositDeadline = refund.deposit_deadline_at;
  let completedAt = refund.completed_at;

  if (nextStatus === 'Approved' && !approvedAt) {
    approvedAt = nowIso;
    processingDeadline = new Date(now.getTime() + 24 * 3600000).toISOString();
  }
  if (nextStatus === 'Refund Initiated' && !initiatedAt) {
    if (!approvedAt) {
      approvedAt = nowIso;
      processingDeadline = new Date(now.getTime() + 24 * 3600000).toISOString();
    }
    initiatedAt = nowIso;
    depositDeadline = new Date(now.getTime() + 12 * 3600000).toISOString();
  }
  if (nextStatus === 'Refund Completed') {
    completedAt = nowIso;
    if (refund.task_id) {
      db.prepare("UPDATE tasks SET status = 'Refunded', payment_status = 'Refunded' WHERE id = ?").run(refund.task_id);
    }
  }

  db.prepare(`
    UPDATE refunds SET
      status = ?, approved_amount = ?, processing_fee = ?, net_refund_amount = ?,
      fee_waived = ?, refund_tx_ref = ?, admin_notes = ?,
      approved_at = ?, processing_deadline_at = ?, initiated_at = ?, deposit_deadline_at = ?, completed_at = ?
    WHERE id = ?
  `).run(
    nextStatus,
    appAmt,
    fee,
    net,
    waived ? 1 : 0,
    refund_tx_ref !== undefined ? String(refund_tx_ref).trim() : refund.refund_tx_ref,
    admin_notes !== undefined ? String(admin_notes) : refund.admin_notes,
    approvedAt,
    processingDeadline,
    initiatedAt,
    depositDeadline,
    completedAt,
    id
  );

  db.prepare('INSERT INTO refund_audit_logs (refund_id, actor_id, actor_name, from_status, to_status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    id,
    req.user!.id,
    req.user!.full_name,
    refund.status,
    nextStatus,
    `Approved: KES ${appAmt}, Fee: KES ${fee}, Net: KES ${net}. ${admin_notes || ''}`.trim(),
    nowIso
  );

  createNotification(
    refund.customer_id || null,
    '',
    'refund_status',
    `Refund ${refund.refund_ref}: ${nextStatus}`,
    `Approved KES ${appAmt.toLocaleString()} · 10% Fee KES ${fee.toLocaleString()} · Net Refund KES ${net.toLocaleString()}.`
  );
  logAudit(req.user!.id, req.user!.email, 'UPDATE_REFUND', 'refund', refund.refund_ref, `${refund.status} -> ${nextStatus}`);

  res.json({ refund: db.prepare('SELECT * FROM refunds WHERE id = ?').get(id) });
});

app.get('/api/refunds/:id/audit', requireAuth, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const refund = db.prepare('SELECT customer_id FROM refunds WHERE id = ?').get(id) as any;
  if (!refund) return res.status(404).json({ error: 'Refund not found' });
  if (!STAFF_ROLES.includes(req.user!.role) && refund.customer_id !== req.user!.id) {
    return res.status(403).json({ error: 'Access denied' });
  }
  const logs = db.prepare('SELECT * FROM refund_audit_logs WHERE refund_id = ? ORDER BY created_at DESC').all(id);
  res.json({ logs });
});

// ==================== INVENTORY & SUPPLIERS ====================

app.get('/api/inventory', requireAuth, requireRole(STAFF_ROLES), (_req, res) => {
  const items = db
    .prepare(`
      SELECT i.*, s.name as supplier_name
      FROM inventory_items i
      LEFT JOIN suppliers s ON i.supplier_id = s.id
      ORDER BY i.category ASC, i.name ASC
    `)
    .all();
  const movements = db
    .prepare(`
      SELECT m.*, i.name as item_name, i.unit
      FROM stock_movements m
      JOIN inventory_items i ON m.item_id = i.id
      ORDER BY m.created_at DESC LIMIT 80
    `)
    .all();
  const suppliers = db.prepare('SELECT * FROM suppliers ORDER BY name ASC').all();
  res.json({ items, movements, suppliers });
});

app.post('/api/inventory', requireAuth, requireRole(MANAGER_ROLES), (req: AuthedRequest, res) => {
  const { sku, name, category, unit, quantity = 0, reorder_level = 10, unit_cost = 0, selling_price = 0, supplier_id = null } = req.body || {};
  if (!sku || !name || !category || !unit) {
    return res.status(400).json({ error: 'SKU, name, category, and unit are required.' });
  }
  const now = new Date().toISOString();
  const r = db
    .prepare(`
      INSERT INTO inventory_items (sku, name, category, unit, quantity, reorder_level, unit_cost, selling_price, supplier_id, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(String(sku).trim().toUpperCase(), String(name).trim(), category, unit, Number(quantity), Number(reorder_level), Number(unit_cost), Number(selling_price), supplier_id || null, now);

  if (Number(quantity) > 0) {
    db.prepare('INSERT INTO stock_movements (item_id, movement_type, quantity_delta, unit_cost, reference, note, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      r.lastInsertRowid, 'purchase', Number(quantity), 'OPENING', 'Initial stock entry', req.user!.full_name, now
    );
  }
  res.status(201).json({ item: db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(r.lastInsertRowid) });
});

app.post('/api/inventory/:id/adjust', requireAuth, requireRole(STAFF_ROLES), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id) as any;
  if (!item) return res.status(404).json({ error: 'Inventory item not found' });

  const { movement_type = 'adjustment', quantity_delta, unit_cost, reference = '', note = '' } = req.body || {};
  const delta = Number(quantity_delta);
  if (isNaN(delta) || delta === 0) return res.status(400).json({ error: 'Provide a non-zero quantity change.' });

  const now = new Date().toISOString();
  const newQty = Math.max(0, Number(item.quantity) + delta);
  db.prepare('UPDATE inventory_items SET quantity = ?, unit_cost = COALESCE(?, unit_cost), updated_at = ? WHERE id = ?').run(
    newQty,
    unit_cost !== undefined ? Number(unit_cost) : null,
    now,
    id
  );
  db.prepare(
    'INSERT INTO stock_movements (item_id, movement_type, quantity_delta, unit_cost, reference, note, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, movement_type, delta, Number(unit_cost ?? item.unit_cost), reference, note, req.user!.full_name, now);

  res.json({ item: db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(id) });
});

app.post('/api/suppliers', requireAuth, requireRole(MANAGER_ROLES), (req, res) => {
  const { name, phone, email = '', items_supplied = '' } = req.body || {};
  if (!name || !phone) return res.status(400).json({ error: 'Supplier name and phone are required.' });
  const r = db
    .prepare('INSERT INTO suppliers (name, phone, email, items_supplied, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(String(name).trim(), String(phone).trim(), String(email).trim(), String(items_supplied).trim(), new Date().toISOString());
  res.status(201).json({ supplier: db.prepare('SELECT * FROM suppliers WHERE id = ?').get(r.lastInsertRowid) });
});

// ==================== FINANCE, EXPENSES & REPORTS ====================

app.get('/api/finance/summary', requireAuth, requireRole(MANAGER_ROLES), (_req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);

  // Strictly Confirmed Revenue ONLY (never pending/rejected)
  const confirmedPayments = db.prepare("SELECT * FROM payments WHERE status = 'Confirmed'").all() as any[];
  const pendingPayments = db.prepare("SELECT * FROM payments WHERE status = 'Pending Verification'").all() as any[];

  const totalConfirmedRevenue = confirmedPayments.reduce((s, p) => s + Number(p.amount), 0);
  const todayRevenue = confirmedPayments
    .filter((p) => (p.verified_at || p.created_at).startsWith(today))
    .reduce((s, p) => s + Number(p.amount), 0);
  const monthRevenue = confirmedPayments
    .filter((p) => (p.verified_at || p.created_at).startsWith(monthPrefix))
    .reduce((s, p) => s + Number(p.amount), 0);

  const mpesaRevenue = confirmedPayments.reduce((s, p) => s + (p.method === 'mpesa_paybill' ? Number(p.amount) : Number(p.mpesa_amount || 0)), 0);
  const cashRevenue = confirmedPayments.reduce((s, p) => s + (p.method === 'cash' ? Number(p.amount) : Number(p.cash_amount || 0)), 0);

  const pendingAmount = pendingPayments.reduce((s, p) => s + Number(p.amount), 0);
  const outstandingRow = db
    .prepare("SELECT COALESCE(SUM(balance_due), 0) as bal FROM tasks WHERE status NOT IN ('Cancelled', 'Refunded')")
    .get() as { bal: number };

  const expenses = db.prepare('SELECT * FROM expenses ORDER BY expense_date DESC').all() as any[];
  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount), 0);
  const todayExpenses = expenses.filter((e) => e.expense_date === today).reduce((s, e) => s + Number(e.amount), 0);
  const directCosts = expenses
    .filter((e) => ['Printing Materials', 'Supplier Payment'].includes(e.category))
    .reduce((s, e) => s + Number(e.amount), 0);

  const completedRefunds = db.prepare("SELECT * FROM refunds WHERE status = 'Refund Completed'").all() as any[];
  const pendingRefundsCount = (db.prepare("SELECT COUNT(*) as c FROM refunds WHERE status NOT IN ('Refund Completed', 'Rejected')").get() as { c: number }).c;
  const totalNetRefundsPaid = completedRefunds.reduce((s, r) => s + Number(r.net_refund_amount), 0);
  const refundProcessingFeesRetained = completedRefunds.reduce((s, r) => s + Number(r.processing_fee), 0);

  const grossProfit = totalConfirmedRevenue - directCosts - totalNetRefundsPaid;
  const netProfit = totalConfirmedRevenue - totalExpenses - totalNetRefundsPaid;

  const activeTasksCount = (db.prepare("SELECT COUNT(*) as c FROM tasks WHERE status NOT IN ('Completed', 'Cancelled', 'Refunded')").get() as { c: number }).c;
  const completedTasksCount = (db.prepare("SELECT COUNT(*) as c FROM tasks WHERE status = 'Completed'").get() as { c: number }).c;
  const pendingQuotationsCount = (db.prepare("SELECT COUNT(*) as c FROM tasks WHERE status IN ('Awaiting Quotation', 'Quotation Sent')").get() as { c: number }).c;

  const stockValuation = (db.prepare('SELECT COALESCE(SUM(quantity * unit_cost), 0) as val FROM inventory_items').get() as { val: number }).val;

  res.json({
    todayRevenue,
    monthRevenue,
    totalConfirmedRevenue,
    mpesaRevenue,
    cashRevenue,
    pendingPaymentsCount: pendingPayments.length,
    pendingPaymentsAmount: pendingAmount,
    outstandingBalances: outstandingRow.bal,
    totalExpenses,
    todayExpenses,
    directCosts,
    grossProfit,
    netProfit,
    totalNetRefundsPaid,
    refundProcessingFeesRetained,
    pendingRefundsCount,
    completedRefundsCount: completedRefunds.length,
    activeTasksCount,
    completedTasksCount,
    pendingQuotationsCount,
    stockValuation,
  });
});

app.get('/api/expenses', requireAuth, requireRole(MANAGER_ROLES), (_req, res) => {
  res.json({ expenses: db.prepare('SELECT * FROM expenses ORDER BY expense_date DESC, created_at DESC').all() });
});

app.post('/api/expenses', requireAuth, requireRole(MANAGER_ROLES), (req: AuthedRequest, res) => {
  const { category, description, amount, vendor = '', expense_date } = req.body || {};
  if (!category || !description || !amount) {
    return res.status(400).json({ error: 'Category, description, and amount are required.' });
  }
  const now = new Date().toISOString();
  const r = db
    .prepare('INSERT INTO expenses (category, description, amount, vendor, expense_date, recorded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(category, String(description).trim(), Number(amount), String(vendor).trim(), expense_date || now.slice(0, 10), req.user!.full_name, now);
  res.status(201).json({ expense: db.prepare('SELECT * FROM expenses WHERE id = ?').get(r.lastInsertRowid) });
});

app.get('/api/reports/data', requireAuth, requireRole(MANAGER_ROLES), (req, res) => {
  const type = String(req.query.type || 'sales');
  let rows: any[] = [];
  if (type === 'sales' || type === 'mpesa') {
    rows = db.prepare('SELECT id, order_number, customer_name, customer_phone, method, amount, cash_amount, mpesa_amount, mpesa_code, status, verified_at, created_at FROM payments ORDER BY created_at DESC').all();
  } else if (type === 'tasks') {
    rows = db.prepare('SELECT task_number, customer_name, service_name, service_category, status, priority, total_amount, amount_paid, balance_due, progress_pct, created_at, deadline_at FROM tasks ORDER BY created_at DESC').all();
  } else if (type === 'expenses') {
    rows = db.prepare('SELECT * FROM expenses ORDER BY expense_date DESC').all();
  } else if (type === 'refunds') {
    rows = db.prepare('SELECT refund_ref, receipt_number, customer_name, mpesa_code, original_amount, approved_amount, processing_fee, net_refund_amount, status, refund_tx_ref, created_at FROM refunds ORDER BY created_at DESC').all();
  } else if (type === 'stock') {
    rows = db.prepare('SELECT sku, name, category, unit, quantity, reorder_level, unit_cost, selling_price FROM inventory_items ORDER BY category ASC').all();
  } else if (type === 'leads') {
    rows = db.prepare('SELECT lead_code, client_name, phone, company, service_name, project_title, source, stage, estimated_value, follow_up_date, created_at FROM leads ORDER BY created_at DESC').all();
  }
  res.json({ type, rows });
});

// ==================== SUPPORT MESSAGES & NOTIFICATIONS ====================

app.get('/api/messages', requireAuth, (req: AuthedRequest, res) => {
  const taskId = req.query.task_id ? Number(req.query.task_id) : null;
  const isStaff = STAFF_ROLES.includes(req.user!.role);

  if (taskId) {
    const task = db.prepare('SELECT customer_id, customer_email FROM tasks WHERE id = ?').get(taskId) as any;
    if (!task) return res.status(404).json({ error: 'Task not found' });
    if (!isStaff && task.customer_id !== req.user!.id && task.customer_email?.toLowerCase() !== req.user!.email.toLowerCase()) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const msgs = isStaff
      ? db.prepare('SELECT * FROM support_messages WHERE task_id = ? ORDER BY created_at ASC').all(taskId)
      : db.prepare('SELECT * FROM support_messages WHERE task_id = ? AND is_internal = 0 ORDER BY created_at ASC').all(taskId);
    return res.json({ messages: msgs });
  }

  const msgs = isStaff
    ? db.prepare('SELECT * FROM support_messages ORDER BY created_at DESC LIMIT 100').all()
    : db.prepare('SELECT * FROM support_messages WHERE customer_id = ? AND is_internal = 0 ORDER BY created_at DESC LIMIT 100').all(req.user!.id);
  res.json({ messages: msgs });
});

app.post('/api/messages', requireAuth, (req: AuthedRequest, res) => {
  const { task_id = null, subject = 'Support Enquiry', message, is_internal = 0 } = req.body || {};
  if (!message || !String(message).trim()) {
    return res.status(400).json({ error: 'Message text is required.' });
  }
  const isStaff = STAFF_ROLES.includes(req.user!.role);
  let customerId = req.user!.id;
  if (task_id) {
    const task = db.prepare('SELECT customer_id FROM tasks WHERE id = ?').get(Number(task_id)) as any;
    if (task && task.customer_id) customerId = task.customer_id;
  }

  const now = new Date().toISOString();
  const r = db
    .prepare('INSERT INTO support_messages (task_id, customer_id, sender_id, sender_name, sender_role, subject, message, is_internal, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(task_id || null, customerId, req.user!.id, req.user!.full_name, req.user!.role, String(subject).trim(), String(message).trim(), isStaff && is_internal ? 1 : 0, now);

  if (!isStaff) {
    createNotification(null, 'staff', 'support_message', `Support Message: ${subject}`, `${req.user!.full_name}: ${String(message).slice(0, 80)}`);
  } else if (customerId !== req.user!.id && !is_internal) {
    createNotification(customerId, '', 'support_reply', `Reply from QuickNet: ${subject}`, String(message).slice(0, 100));
  }

  res.status(201).json({ message: db.prepare('SELECT * FROM support_messages WHERE id = ?').get(r.lastInsertRowid) });
});

app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const isStaff = STAFF_ROLES.includes(req.user!.role);
  const isAdmin = ADMIN_ROLES.includes(req.user!.role);
  const rows = db
    .prepare(`
      SELECT * FROM notifications
      WHERE user_id = ?
         OR (? = 1 AND target_role = 'staff')
         OR (? = 1 AND target_role = 'admin')
      ORDER BY created_at DESC LIMIT 50
    `)
    .all(req.user!.id, isStaff ? 1 : 0, isAdmin ? 1 : 0);
  res.json({ notifications: rows });
});

app.post('/api/notifications/:id/read', requireAuth, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// ==================== ADMIN SETTINGS, HOURS, USERS, AUDIT & BACKUP ====================

app.put('/api/admin/settings', requireAuth, requireRole(ADMIN_ROLES), (req: AuthedRequest, res) => {
  const allowed = [
    'business_name', 'tagline', 'phone', 'email', 'location', 'website',
    'registration_no', 'paybill_number', 'account_number', 'payment_instructions',
    'receipt_footer', 'refund_policy_text', 'urgent_surcharge_pct', 'refund_fee_pct',
    'refund_processing_hours', 'refund_deposit_hours', 'logo_url',
    'notify_email_enabled', 'notify_sms_enabled',
  ];
  const updates: string[] = ['updated_at = ?'];
  const params: any[] = [new Date().toISOString()];
  for (const f of allowed) {
    if (req.body[f] !== undefined) {
      updates.push(`${f} = ?`);
      params.push(req.body[f]);
    }
  }
  db.prepare(`UPDATE business_settings SET ${updates.join(', ')} WHERE id = 1`).run(...params);
  logAudit(req.user!.id, req.user!.email, 'UPDATE_SETTINGS', 'business_settings', '1');
  res.json({ settings: db.prepare('SELECT * FROM business_settings WHERE id = 1').get() });
});

app.put('/api/admin/working-hours', requireAuth, requireRole(ADMIN_ROLES), (req: AuthedRequest, res) => {
  const { hours } = req.body || {};
  if (!Array.isArray(hours)) return res.status(400).json({ error: 'Invalid working hours array.' });
  const stmt = db.prepare(
    'UPDATE working_hours SET is_open = ?, open_time = ?, close_time = ?, lunch_start = ?, lunch_end = ? WHERE day_of_week = ?'
  );
  for (const h of hours) {
    stmt.run(h.is_open ? 1 : 0, h.open_time, h.close_time, h.lunch_start || null, h.lunch_end || null, h.day_of_week);
  }
  logAudit(req.user!.id, req.user!.email, 'UPDATE_WORKING_HOURS', 'working_hours', 'all');
  res.json({ workingHours: db.prepare('SELECT * FROM working_hours ORDER BY day_of_week ASC').all() });
});

app.post('/api/admin/holidays', requireAuth, requireRole(ADMIN_ROLES), (req: AuthedRequest, res) => {
  const { date, title, type = 'holiday', open_time = null, close_time = null } = req.body || {};
  if (!date || !title) return res.status(400).json({ error: 'Date and title are required.' });
  const now = new Date().toISOString();
  db.prepare('INSERT OR REPLACE INTO holidays (date, title, type, open_time, close_time, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    date, title, type, open_time, close_time, now
  );
  res.status(201).json({ holidays: db.prepare('SELECT * FROM holidays ORDER BY date ASC').all() });
});

app.delete('/api/admin/holidays/:id', requireAuth, requireRole(ADMIN_ROLES), (req, res) => {
  db.prepare('DELETE FROM holidays WHERE id = ?').run(Number(req.params.id));
  res.json({ holidays: db.prepare('SELECT * FROM holidays ORDER BY date ASC').all() });
});

app.get('/api/admin/users', requireAuth, requireRole(STAFF_ROLES), (req: AuthedRequest, res) => {
  const users = db
    .prepare('SELECT id, full_name, phone, email, role, is_verified, status, created_at FROM users ORDER BY created_at DESC')
    .all();
  res.json({ users });
});

app.post('/api/admin/users', requireAuth, requireRole(ADMIN_ROLES), (req: AuthedRequest, res) => {
  const { full_name, phone, email, password, role = 'staff' } = req.body || {};
  if (!full_name || !phone || !email || !password || String(password).length < 6) {
    return res.status(400).json({ error: 'All user fields and password (min 6 chars) are required.' });
  }
  if (role === 'super_admin' && req.user!.role !== 'super_admin') {
    return res.status(403).json({ error: 'Only Super Administrator can create another Super Administrator.' });
  }
  const cleanEmail = String(email).trim().toLowerCase();
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail)) {
    return res.status(409).json({ error: 'Email already exists.' });
  }
  const hash = bcrypt.hashSync(String(password), 10);
  const now = new Date().toISOString();
  const r = db
    .prepare('INSERT INTO users (full_name, phone, email, password_hash, role, is_verified, status, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
    .run(String(full_name).trim(), String(phone).trim(), cleanEmail, hash, role, 'active', now);

  logAudit(req.user!.id, req.user!.email, 'CREATE_USER', 'user', String(r.lastInsertRowid), `Role: ${role}`);
  res.status(201).json({
    user: db.prepare('SELECT id, full_name, phone, email, role, is_verified, status, created_at FROM users WHERE id = ?').get(r.lastInsertRowid),
  });
});

app.patch('/api/admin/users/:id', requireAuth, requireRole(ADMIN_ROLES), (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const { role, status } = req.body || {};
  if (role) db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  if (status) db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, id);
  logAudit(req.user!.id, req.user!.email, 'UPDATE_USER', 'user', String(id));
  res.json({
    user: db.prepare('SELECT id, full_name, phone, email, role, is_verified, status, created_at FROM users WHERE id = ?').get(id),
  });
});

app.get('/api/admin/audit-logs', requireAuth, requireRole(ADMIN_ROLES), (_req, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150').all();
  res.json({ logs });
});

app.get('/api/admin/backup', requireAuth, requireRole(ADMIN_ROLES), (req: AuthedRequest, res) => {
  const snapshot = {
    exportedAt: new Date().toISOString(),
    business_settings: db.prepare('SELECT * FROM business_settings').all(),
    working_hours: db.prepare('SELECT * FROM working_hours').all(),
    holidays: db.prepare('SELECT * FROM holidays').all(),
    services: db.prepare('SELECT * FROM services').all(),
    leads: db.prepare('SELECT * FROM leads').all(),
    tasks: db.prepare('SELECT * FROM tasks').all(),
    payments: db.prepare('SELECT * FROM payments').all(),
    receipts: db.prepare('SELECT * FROM receipts').all(),
    refunds: db.prepare('SELECT * FROM refunds').all(),
    inventory_items: db.prepare('SELECT * FROM inventory_items').all(),
    expenses: db.prepare('SELECT * FROM expenses').all(),
  };
  logAudit(req.user!.id, req.user!.email, 'EXPORT_BACKUP', 'system', 'quicknet.db');
  res.setHeader('Content-Disposition', `attachment; filename="quicknet-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.json(snapshot);
});

// ==================== VITE / STATIC SERVING ====================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`QuickNet Cyber Digital Services running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
