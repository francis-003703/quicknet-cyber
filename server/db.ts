import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'quicknet.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export const REFUND_POLICY_TEXT =
  "Refunds approved by QuickNet Cyber Digital Services are subject to a 10% processing fee. Approved refunds are processed within 24 hours, followed by an additional period of up to 12 hours for the refund amount to be deposited into the customer's payment account. The expected total refund timeline is up to 36 hours after approval, subject to payment provider processing and applicable circumstances.";

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS business_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      business_name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      country TEXT NOT NULL,
      currency TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL,
      location TEXT NOT NULL,
      website TEXT NOT NULL,
      registration_no TEXT NOT NULL,
      paybill_number TEXT NOT NULL,
      account_number TEXT NOT NULL,
      payment_instructions TEXT NOT NULL,
      receipt_footer TEXT NOT NULL,
      refund_policy_text TEXT NOT NULL,
      urgent_surcharge_pct REAL NOT NULL DEFAULT 35,
      refund_fee_pct REAL NOT NULL DEFAULT 10,
      refund_processing_hours INTEGER NOT NULL DEFAULT 24,
      refund_deposit_hours INTEGER NOT NULL DEFAULT 12,
      logo_url TEXT DEFAULT '',
      notify_email_enabled INTEGER NOT NULL DEFAULT 1,
      notify_sms_enabled INTEGER NOT NULL DEFAULT 1,
      whatsapp_url TEXT NOT NULL DEFAULT 'https://wa.me/254106128242',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS working_hours (
      day_of_week INTEGER PRIMARY KEY,
      day_name TEXT NOT NULL,
      is_open INTEGER NOT NULL DEFAULT 1,
      open_time TEXT NOT NULL,
      close_time TEXT NOT NULL,
      lunch_start TEXT,
      lunch_end TEXT
    );

    CREATE TABLE IF NOT EXISTS holidays (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('holiday', 'emergency_closure', 'special_open')),
      open_time TEXT,
      close_time TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('super_admin', 'admin', 'manager', 'staff', 'customer')),
      is_verified INTEGER NOT NULL DEFAULT 0,
      verification_code TEXT,
      reset_code TEXT,
      reset_expires TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      icon_name TEXT NOT NULL DEFAULT 'FileText',
      price_default REAL NOT NULL,
      price_min REAL NOT NULL,
      price_max REAL NOT NULL,
      pricing_method TEXT NOT NULL,
      est_min_minutes INTEGER NOT NULL,
      est_max_minutes INTEGER NOT NULL,
      required_documents TEXT NOT NULL DEFAULT '',
      customer_instructions TEXT NOT NULL DEFAULT '',
      govt_fee_note TEXT NOT NULL DEFAULT '',
      assigned_staff_role TEXT NOT NULL DEFAULT 'staff',
      is_available INTEGER NOT NULL DEFAULT 1,
      is_pos_quick INTEGER NOT NULL DEFAULT 0,
      stock_item_id INTEGER,
      stock_qty_per_unit REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lead_code TEXT NOT NULL UNIQUE,
      client_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      company TEXT,
      service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
      service_name TEXT,
      project_title TEXT NOT NULL,
      notes TEXT DEFAULT '',
      source TEXT NOT NULL DEFAULT 'Website',
      stage TEXT NOT NULL DEFAULT 'New Lead' CHECK (stage IN ('New Lead', 'Contacted', 'Quotation Sent', 'Negotiation', 'Won', 'Lost')),
      estimated_value REAL NOT NULL DEFAULT 0,
      assigned_staff_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      follow_up_date TEXT,
      converted_task_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_number TEXT NOT NULL UNIQUE,
      order_number TEXT NOT NULL,
      customer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_email TEXT DEFAULT '',
      service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
      service_name TEXT NOT NULL,
      service_category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      is_urgent INTEGER NOT NULL DEFAULT 0,
      is_walk_in INTEGER NOT NULL DEFAULT 0,
      milestones_json TEXT DEFAULT '[]',
      quoted_price REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      urgent_fee REAL NOT NULL DEFAULT 0,
      govt_charge REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      deposit_required REAL NOT NULL DEFAULT 0,
      final_price_set INTEGER NOT NULL DEFAULT 0,
      amount_paid REAL NOT NULL DEFAULT 0,
      balance_due REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'Unpaid' CHECK (payment_status IN ('Unpaid', 'Partial', 'Pending Verification', 'Paid', 'Refunded')),
      quotation_approved INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'New Request' CHECK (status IN (
        'New Request', 'Awaiting Quotation', 'Quotation Sent', 'Awaiting Payment',
        'Payment Verification', 'Paid', 'In Progress', 'Awaiting Customer Information',
        'Under Review', 'Ready for Collection', 'Completed', 'Cancelled',
        'Refund Requested', 'Refunded'
      )),
      priority TEXT NOT NULL DEFAULT 'Normal' CHECK (priority IN ('Normal', 'High', 'Urgent')),
      assigned_staff_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      progress_pct INTEGER NOT NULL DEFAULT 0,
      customer_instructions TEXT DEFAULT '',
      staff_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      work_start_at TEXT,
      estimated_completion_at TEXT,
      deadline_at TEXT,
      actual_completion_at TEXT
    );

    CREATE TABLE IF NOT EXISTS task_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      uploader_name TEXT NOT NULL,
      file_role TEXT NOT NULL CHECK (file_role IN ('customer_upload', 'staff_delivery', 'support_doc')),
      original_name TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mpesa_daraja_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tx_code TEXT NOT NULL UNIQUE,
      amount REAL NOT NULL,
      paybill TEXT NOT NULL,
      account_number TEXT NOT NULL,
      sender_phone TEXT NOT NULL,
      tx_time TEXT NOT NULL,
      matched_payment_id INTEGER,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL,
      task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
      customer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      payment_type TEXT NOT NULL CHECK (payment_type IN ('full', 'deposit', 'partial', 'balance', 'pos')),
      method TEXT NOT NULL CHECK (method IN ('mpesa_paybill', 'cash', 'split')),
      amount REAL NOT NULL,
      cash_amount REAL NOT NULL DEFAULT 0,
      mpesa_amount REAL NOT NULL DEFAULT 0,
      mpesa_code TEXT,
      mpesa_sms_raw TEXT DEFAULT '',
      paybill_used TEXT DEFAULT '',
      account_used TEXT DEFAULT '',
      sender_phone TEXT DEFAULT '',
      tx_date TEXT DEFAULT '',
      tx_time TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending Verification' CHECK (status IN ('Pending Verification', 'Confirmed', 'Rejected')),
      verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      verified_at TEXT,
      rejection_reason TEXT DEFAULT '',
      admin_feedback TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_unique_mpesa_code
      ON payments(mpesa_code)
      WHERE mpesa_code IS NOT NULL AND mpesa_code != '' AND status != 'Rejected';

    CREATE TABLE IF NOT EXISTS receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_number TEXT NOT NULL UNIQUE,
      payment_id INTEGER NOT NULL UNIQUE REFERENCES payments(id) ON DELETE CASCADE,
      task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
      order_number TEXT NOT NULL,
      task_number TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      service_description TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL,
      total_amount REAL NOT NULL,
      amount_paid REAL NOT NULL,
      balance_due REAL NOT NULL,
      mpesa_code TEXT DEFAULT '',
      payment_method TEXT NOT NULL,
      payment_date TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refunds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      refund_ref TEXT NOT NULL UNIQUE,
      receipt_id INTEGER REFERENCES receipts(id) ON DELETE SET NULL,
      receipt_number TEXT NOT NULL,
      payment_id INTEGER REFERENCES payments(id) ON DELETE SET NULL,
      task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
      order_number TEXT NOT NULL,
      customer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      mpesa_code TEXT NOT NULL,
      original_amount REAL NOT NULL,
      requested_amount REAL NOT NULL,
      approved_amount REAL NOT NULL DEFAULT 0,
      processing_fee REAL NOT NULL DEFAULT 0,
      net_refund_amount REAL NOT NULL DEFAULT 0,
      fee_waived INTEGER NOT NULL DEFAULT 0,
      eligibility_type TEXT NOT NULL,
      reason TEXT NOT NULL,
      supporting_notes TEXT DEFAULT '',
      terms_acknowledged INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Refund Requested' CHECK (status IN (
        'Refund Requested', 'Under Review', 'Approved', 'Rejected',
        'Processing', 'Refund Initiated', 'Awaiting Deposit', 'Refund Completed', 'Refund Failed'
      )),
      refund_tx_ref TEXT DEFAULT '',
      approved_at TEXT,
      processing_deadline_at TEXT,
      initiated_at TEXT,
      deposit_deadline_at TEXT,
      completed_at TEXT,
      admin_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refund_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      refund_id INTEGER NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      note TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      items_supplied TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      unit TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 0,
      reorder_level REAL NOT NULL DEFAULT 10,
      unit_cost REAL NOT NULL DEFAULT 0,
      selling_price REAL NOT NULL DEFAULT 0,
      supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      movement_type TEXT NOT NULL CHECK (movement_type IN ('purchase', 'sale_deduction', 'service_deduction', 'adjustment')),
      quantity_delta REAL NOT NULL,
      unit_cost REAL NOT NULL DEFAULT 0,
      reference TEXT DEFAULT '',
      note TEXT DEFAULT '',
      actor_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      vendor TEXT DEFAULT '',
      expense_date TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS support_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
      customer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      sender_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      sender_name TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT 'General Enquiry',
      message TEXT NOT NULL,
      is_internal INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      target_role TEXT DEFAULT '',
      event_type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'in_app',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER,
      actor_email TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT,
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );
  `);

  runSchemaMigrations();
  seedInitialData();
}

function runSchemaMigrations() {
  const taskCols = db.prepare('PRAGMA table_info(tasks)').all() as Array<{ name: string }>;
  const taskColNames = new Set(taskCols.map((c) => c.name));
  if (!taskColNames.has('deposit_required')) {
    db.exec('ALTER TABLE tasks ADD COLUMN deposit_required REAL NOT NULL DEFAULT 0');
  }
  if (!taskColNames.has('final_price_set')) {
    db.exec('ALTER TABLE tasks ADD COLUMN final_price_set INTEGER NOT NULL DEFAULT 0');
  }

  // Backfill mandatory 50% deposit on existing priced tasks
  db.exec(`
    UPDATE tasks
    SET deposit_required = ROUND(total_amount * 0.5, 2),
        final_price_set = 1
    WHERE total_amount > 0 AND (deposit_required = 0 OR final_price_set = 0)
  `);

  const bizCols = db.prepare('PRAGMA table_info(business_settings)').all() as Array<{ name: string }>;
  const bizColNames = new Set(bizCols.map((c) => c.name));
  if (!bizColNames.has('whatsapp_url')) {
    db.exec("ALTER TABLE business_settings ADD COLUMN whatsapp_url TEXT NOT NULL DEFAULT 'https://wa.me/254106128242'");
  }
  db.exec("UPDATE business_settings SET whatsapp_url = 'https://wa.me/254106128242' WHERE whatsapp_url IS NULL OR whatsapp_url = ''");

  const payCols = db.prepare('PRAGMA table_info(payments)').all() as Array<{ name: string }>;
  const payColNames = new Set(payCols.map((c) => c.name));
  if (!payColNames.has('admin_feedback')) {
    db.exec("ALTER TABLE payments ADD COLUMN admin_feedback TEXT NOT NULL DEFAULT ''");
  }
}

function seedInitialData() {
  const now = new Date().toISOString();

  // 1. Business Settings
  const settingsRow = db.prepare('SELECT id FROM business_settings WHERE id = 1').get();
  if (!settingsRow) {
    db.prepare(`
      INSERT INTO business_settings (
        id, business_name, tagline, country, currency, phone, email, location, website,
        registration_no, paybill_number, account_number, payment_instructions, receipt_footer,
        refund_policy_text, urgent_surcharge_pct, refund_fee_pct, refund_processing_hours,
        refund_deposit_hours, logo_url, notify_email_enabled, notify_sms_enabled, whatsapp_url, updated_at
      ) VALUES (
        1, 'QuickNet Cyber Digital Services', 'Complete Digital Solutions', 'Kenya', 'KES',
        '0106128242', 'quicknetdigitalservices@gmail.com', 'Nairobi, Kenya',
        'https://quicknetdigital.co.ke', 'BN-QN2026KE', '714777', '440200196866',
        '1. Open M-PESA on your phone\n2. Select Lipa na M-PESA\n3. Select PayBill\n4. Enter Business Number: 714777\n5. Enter Account Number: 440200196866\n6. Enter the exact KES amount\n7. Enter your M-PESA PIN and confirm\n8. Paste your confirmation SMS or transaction code here',
        'Thank you for choosing QuickNet Cyber Digital Services. Enquiries: 0106128242 | quicknetdigitalservices@gmail.com',
        ?, 35, 10, 24, 12, '', 1, 1, 'https://wa.me/254106128242', ?
      )
    `).run(REFUND_POLICY_TEXT, now);
  }

  // 2. Working Hours (Mon-Sat 8:00 AM - 8:00 PM, Sun 9:00 AM - 5:00 PM)
  const hoursCount = (db.prepare('SELECT COUNT(*) as c FROM working_hours').get() as { c: number }).c;
  if (hoursCount === 0) {
    const insertHour = db.prepare(`
      INSERT INTO working_hours (day_of_week, day_name, is_open, open_time, close_time, lunch_start, lunch_end)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const days = [
      [0, 'Sunday', 1, '09:00', '17:00', null, null],
      [1, 'Monday', 1, '08:00', '20:00', null, null],
      [2, 'Tuesday', 1, '08:00', '20:00', null, null],
      [3, 'Wednesday', 1, '08:00', '20:00', null, null],
      [4, 'Thursday', 1, '08:00', '20:00', null, null],
      [5, 'Friday', 1, '08:00', '20:00', null, null],
      [6, 'Saturday', 1, '08:00', '20:00', null, null],
    ] as const;
    for (const d of days) insertHour.run(...d);
  }

  // 3. Holidays
  const holidayCount = (db.prepare('SELECT COUNT(*) as c FROM holidays').get() as { c: number }).c;
  if (holidayCount === 0) {
    const insertHoliday = db.prepare(
      'INSERT INTO holidays (date, title, type, open_time, close_time, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insertHoliday.run('2026-12-12', 'Jamhuri Day', 'holiday', null, null, now);
    insertHoliday.run('2026-12-25', 'Christmas Day', 'holiday', null, null, now);
    insertHoliday.run('2026-12-26', 'Boxing Day', 'holiday', null, null, now);
    insertHoliday.run('2027-01-01', "New Year's Day", 'holiday', null, null, now);
  }

  // 4. Inventory Suppliers & Items
  const supCount = (db.prepare('SELECT COUNT(*) as c FROM suppliers').get() as { c: number }).c;
  if (supCount === 0) {
    db.prepare('INSERT INTO suppliers (name, phone, email, items_supplied, created_at) VALUES (?, ?, ?, ?, ?)').run(
      'Nairobi Paper & Office Supplies Ltd',
      '0722100200',
      'orders@nairobipaper.co.ke',
      'A4 Reams, Laminating Pouches, Binding Coils',
      now
    );
    db.prepare('INSERT INTO suppliers (name, phone, email, items_supplied, created_at) VALUES (?, ?, ?, ?, ?)').run(
      'East Africa Toners & Peripherals',
      '0733400500',
      'sales@eatoners.co.ke',
      'HP Toners, Epson Inks, USB Drives',
      now
    );
  }

  const invCount = (db.prepare('SELECT COUNT(*) as c FROM inventory_items').get() as { c: number }).c;
  if (invCount === 0) {
    const insertInv = db.prepare(`
      INSERT INTO inventory_items (sku, name, category, unit, quantity, reorder_level, unit_cost, selling_price, supplier_id, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertInv.run('INV-PAP-01', 'A4 Printing Paper (80gsm Sheets)', 'Printing Paper', 'sheets', 4500, 1000, 1.5, 5, 1, now);
    insertInv.run('INV-PAP-02', 'A4 Photocopy Paper (75gsm Sheets)', 'Photocopy Paper', 'sheets', 6000, 1500, 1.2, 3, 1, now);
    insertInv.run('INV-TON-01', 'HP LaserJet Black Toner Cartridge', 'Toner', 'cartridge', 6, 2, 3800, 5500, 2, now);
    insertInv.run('INV-INK-01', 'Epson EcoTank Color Ink Set (CMYK)', 'Ink', 'bottle', 12, 4, 850, 1200, 2, now);
    insertInv.run('INV-BND-01', 'Spiral Binding Coils & Covers', 'Binding Materials', 'sets', 140, 30, 25, 80, 1, now);
    insertInv.run('INV-LAM-01', 'A4 Laminating Pouches (125mic)', 'Laminating Pouches', 'pouches', 280, 50, 12, 50, 1, now);
    insertInv.run('INV-USB-16', 'SanDisk 16GB USB Flash Drive', 'USB Drives', 'pcs', 18, 5, 550, 950, 2, now);
    insertInv.run('INV-STN-01', 'A4 Manilla Envelopes & Folders', 'Stationery', 'pcs', 220, 40, 15, 40, 1, now);
  }

  // 5. Complete Digital Services Catalogue across all 6 Categories
  const svcCount = (db.prepare('SELECT COUNT(*) as c FROM services').get() as { c: number }).c;
  if (svcCount === 0) {
    const ins = db.prepare(`
      INSERT INTO services (
        name, category, description, icon_name, price_default, price_min, price_max,
        pricing_method, est_min_minutes, est_max_minutes, required_documents,
        customer_instructions, govt_fee_note, assigned_staff_role, is_available,
        is_pos_quick, stock_item_id, stock_qty_per_unit, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'active', ?)
    `);

    const servicesList: Array<[string, string, string, string, number, number, number, string, number, number, string, string, string, string, number, number | null, number]> = [
      // A. Document and Office Services
      ['Document Printing (B&W / Color)', 'Document & Office Services', 'High-resolution laser printing on 80gsm A4 paper.', 'Printer', 10, 5, 50, 'per_page', 5, 30, 'PDF or Word file', 'Upload print-ready file or specify color pages.', '', 'staff', 1, 1, 1],
      ['Photocopying', 'Document & Office Services', 'Fast crisp A4/A3 single or double-sided photocopying.', 'Copy', 5, 2, 20, 'per_page', 5, 20, 'Physical document', 'Available at counter or batch drop-off.', '', 'staff', 1, 2, 1],
      ['Document Scanning', 'Document & Office Services', 'High-DPI PDF/JPEG scanning with multi-page merge.', 'Scan', 20, 10, 50, 'per_page', 5, 30, 'Physical document', 'Specify PDF or JPEG output and delivery email.', '', 'staff', 1, null, 0],
      ['Lamination', 'Document & Office Services', 'Protective thermal lamination for IDs, certificates, and A4 sheets.', 'Layers', 50, 20, 150, 'per_item', 5, 20, 'Document to laminate', 'Indicate pouch size (ID, A5, A4, A3).', '', 'staff', 1, 6, 1],
      ['Spiral & Thermal Binding', 'Document & Office Services', 'Professional spiral or thermal binding with clear acetate covers.', 'BookOpen', 100, 50, 300, 'per_item', 10, 45, 'Printed pages', 'Specify cover color and binding style.', '', 'staff', 1, 5, 1],
      ['Document Typing', 'Document & Office Services', 'Accurate typing from handwritten notes, scans, or audio.', 'FileText', 30, 10, 50, 'per_page', 30, 240, 'Handwritten notes or scanned images', 'Upload clear photos or scans of source pages.', '', 'staff', 1, null, 0],
      ['CV Writing (Professional)', 'Document & Office Services', 'ATS-ready modern CV crafted from scratch for Kenyan & international roles.', 'Award', 650, 300, 1500, 'per_task', 120, 480, 'Old CV or career summary, certificates', 'Include target job roles and career achievements.', '', 'staff', 0, null, 0],
      ['CV Editing & Revamp', 'Document & Office Services', 'Restructuring, proofreading, and layout refresh of your existing CV.', 'Edit3', 350, 150, 800, 'per_task', 60, 240, 'Current CV (Word/PDF)', 'Highlight sections to update or target jobs.', '', 'staff', 0, null, 0],
      ['Cover Letter Writing', 'Document & Office Services', 'Tailored professional cover letter aligned to a specific vacancy.', 'Mail', 250, 100, 500, 'per_task', 45, 180, 'Job advert & CV', 'Paste the job description or employer name.', '', 'staff', 0, null, 0],
      ['Application & Business Letter Writing', 'Document & Office Services', 'Formal job application, inquiry, or official corporate letters.', 'FileEdit', 200, 100, 500, 'per_task', 30, 120, 'Key points & recipient details', 'State purpose and recipient organization.', '', 'staff', 0, null, 0],
      ['Report & Proposal Formatting', 'Document & Office Services', 'Corporate Word formatting, automatic Table of Contents, and pagination.', 'FileSpreadsheet', 400, 100, 1000, 'per_task', 60, 480, 'Draft Word/Docs file', 'Specify style guide (APA, corporate, font).', '', 'staff', 0, null, 0],
      ['Document Proofreading', 'Document & Office Services', 'Grammar, spelling, and clarity review for reports and correspondence.', 'CheckSquare', 300, 100, 1000, 'per_task', 60, 360, 'Word or editable document', 'Specify British or American English.', '', 'staff', 0, null, 0],
      ['Excel Data Entry & Spreadsheets', 'Document & Office Services', 'Clean Excel spreadsheets with formulas, totals, and validation.', 'Table', 400, 100, 1000, 'per_task', 60, 360, 'Source data or PDFs', 'Describe required columns and formulas.', '', 'staff', 0, null, 0],
      ['PowerPoint Presentation Prep', 'Document & Office Services', 'Clean executive slide decks with charts and speaker notes.', 'Presentation', 700, 300, 2000, 'per_task', 120, 480, 'Outline or draft content', 'Specify slide count and brand colors.', '', 'staff', 0, null, 0],
      ['PDF Conversion, Merge, Split & Compress', 'Document & Office Services', 'Convert Word/Excel/Images to PDF, merge, split, edit, or compress.', 'FileCog', 50, 20, 200, 'per_task', 10, 45, 'Source PDF or Office files', 'List page ranges or merge order.', '', 'staff', 1, null, 0],

      // B. Government and Online Application Services
      ['KRA PIN Registration Assistance', 'Government & Online Application Services', 'Guided new KRA PIN registration and certificate download.', 'ShieldCheck', 200, 100, 300, 'per_task', 30, 90, 'National ID, Email, Phone number', 'QuickNet is an independent cyber service assisting with portal navigation.', 'Official KRA portal is free; fee covers QuickNet cyber assistance.', 'staff', 0, null, 0],
      ['KRA PIN Retrieval & Status Check', 'Government & Online Application Services', 'Recover lost KRA PIN certificate or verify active iTax status.', 'SearchCheck', 150, 100, 300, 'per_task', 20, 60, 'National ID copy', 'Provide email linked to iTax if available.', 'Official KRA portal carries no govt fee; fee is for cyber assistance.', 'staff', 0, null, 0],
      ['KRA Nil Returns Filing Assistance', 'Government & Online Application Services', 'Timely iTax nil return submission with acknowledgment receipt.', 'FileCheck', 150, 100, 300, 'per_task', 15, 60, 'KRA PIN & iTax password', 'Confirm tax period before submission.', 'Fee covers QuickNet assistance; KRA penalties if any are paid directly by taxpayer.', 'staff', 1, null, 0],
      ['Employment & Income Tax Return Filing', 'Government & Online Application Services', 'P9 employment income or business tax return filing assistance.', 'Receipt', 400, 200, 1000, 'per_task', 45, 180, 'KRA PIN, P9 Form / financial summary', 'Upload P9 form and confirm relief details.', 'Any tax payable to KRA is settled directly via eCitizen/iTax by the client.', 'staff', 0, null, 0],
      ['eTIMS Registration & Transmission Support', 'Government & Online Application Services', 'Onboarding assistance for KRA eTIMS portal & invoice setup.', 'Smartphone', 500, 200, 1000, 'per_task', 60, 240, 'KRA PIN, Business Reg/ID, Phone', 'Specify trader type (individual or company).', 'QuickNet is not an official government portal; fee is technical assistance only.', 'staff', 0, null, 0],
      ['KRA Payment Slip & Status Assistance', 'Government & Online Application Services', 'Generate PRN payment registration numbers and check payment status.', 'CreditCard', 150, 100, 300, 'per_task', 20, 60, 'KRA PIN & tax obligation details', 'Payments are remitted by client directly to KRA.', 'Statutory tax amounts are separate from QuickNet service charges.', 'staff', 0, null, 0],
      ['HELB Portal & Student Loan Assistance', 'Government & Online Application Services', 'HELB account setup, loan application, and clearance certificate help.', 'GraduationCap', 250, 100, 500, 'per_task', 30, 120, 'National ID, Admission letter, Guarantors details', 'Ensure guarantor IDs and phone numbers are ready.', 'Any statutory HELB clearance fees are separate from QuickNet assistance.', 'staff', 0, null, 0],
      ['KUCCPS, College & University Applications', 'Government & Online Application Services', 'Guided course selection, portal application, and placement tracking.', 'School', 400, 200, 800, 'per_task', 45, 180, 'KCSE Index & Year, Birth Cert/ID, Course choices', 'Provide preferred institutions and cluster subjects.', 'Official KUCCPS/University application fees are paid separately.', 'staff', 0, null, 0],
      ['Government Portal & Certificate Assistance', 'Government & Online Application Services', 'eCitizen account setup, Good Conduct, Passport, or Birth Cert appointment booking.', 'Globe', 250, 100, 500, 'per_task', 30, 120, 'National ID, Email, Supporting docs', 'QuickNet provides cyber assistance only and is not a government agency.', 'Official government statutory fees (e.g. eCitizen) are separate and itemized.', 'staff', 0, null, 0],
      ['Online Job Application & Form Filling', 'Government & Online Application Services', 'Structured online portal applications, uploads, and account recovery.', 'Briefcase', 200, 50, 500, 'per_task', 30, 120, 'CV, Academic certs, Portal link', 'Share vacancy link and required attachments.', 'Any external application fees are paid separately by applicant.', 'staff', 0, null, 0],

      // C. Internet and Cyber Café Services
      ['Computer Usage Session', 'Internet & Cyber Café Services', 'High-speed workstation access with Office & browser suite.', 'Monitor', 30, 10, 50, 'per_15min', 15, 60, 'None (Walk-in)', 'Billed per 15 minutes at cyber desk.', '', 'staff', 1, null, 0],
      ['Internet Browsing & Wi-Fi Voucher', 'Internet & Cyber Café Services', 'Fiber internet access per hour or high-speed Wi-Fi voucher.', 'Wifi', 50, 20, 100, 'per_hour', 60, 180, 'None', 'Ask desk for timed voucher code.', '', 'staff', 1, null, 0],
      ['Email Creation & Assistance', 'Internet & Cyber Café Services', 'New Gmail/Outlook creation, recovery, attachment handling & printing.', 'AtSign', 100, 50, 200, 'per_task', 15, 45, 'Phone number for 2FA', 'Keep your recovery phone number handy.', '', 'staff', 1, null, 0],
      ['Online Research & Downloads', 'Internet & Cyber Café Services', 'Structured web research, verified downloads, and cloud file uploads.', 'Download', 200, 10, 1000, 'per_task', 20, 180, 'Topic or file links', 'Specify desired output format.', '', 'staff', 0, null, 0],
      ['Online Meetings Assistance', 'Internet & Cyber Café Services', 'Private quiet booth setup for Zoom, Teams, or Google Meet interviews.', 'Video', 150, 100, 500, 'per_hour', 30, 120, 'Meeting link', 'Includes headset and webcam check.', '', 'staff', 0, null, 0],

      // D. Graphic Design and Creative Services
      ['Poster & Event / Church Flyer Design', 'Graphic Design & Creative Services', 'Print-ready and social media posters for events, churches, and promos.', 'Image', 600, 300, 2000, 'per_task', 240, 1440, 'Event text, dates, venue, photos/logo', 'Specify A4/A3 print or WhatsApp square format.', '', 'staff', 0, null, 0],
      ['Flyer Design', 'Graphic Design & Creative Services', 'Clean double-sided or single-sided promotional flyer design.', 'Layout', 500, 200, 1500, 'per_task', 180, 960, 'Brand details & copy', 'Provide product images or key offers.', '', 'staff', 0, null, 0],
      ['Business Card Design', 'Graphic Design & Creative Services', 'Custom front-and-back print-ready business card layout.', 'CreditCard', 500, 300, 1000, 'per_task', 120, 480, 'Name, title, contacts, logo', 'Specify matte or glossy print preference.', '', 'staff', 0, null, 0],
      ['Logo Design & Business Branding', 'Graphic Design & Creative Services', 'Original vector logo with PNG, SVG, and brand color kit.', 'PenTool', 1500, 500, 5000, 'per_task', 480, 2160, 'Business name, industry, style notes', 'Includes 2 revision rounds.', '', 'staff', 0, null, 0],
      ['Banner, Menu & Certificate Design', 'Graphic Design & Creative Services', 'Roll-up banners, restaurant menus, invitation cards, and certificates.', 'Sparkles', 800, 200, 3000, 'per_task', 240, 1440, 'Dimensions & content', 'State exact width x height in feet or cm.', '', 'staff', 0, null, 0],
      ['Photo Editing, Enhancement & Background Removal', 'Graphic Design & Creative Services', 'Color correction, clean background removal, and ID passport photo prep.', 'Camera', 150, 50, 800, 'per_task', 20, 120, 'Source photo', 'Specify passport size or transparent PNG.', '', 'staff', 1, null, 0],
      ['ID Photo Preparation & Print', 'Graphic Design & Creative Services', 'Biometric/passport photo sizing and instant glossy print.', 'UserCheck', 150, 50, 300, 'per_task', 10, 30, 'Photo or studio capture', 'State country/visa or school size requirements.', '', 'staff', 1, null, 0],

      // E. Academic and Educational Services
      ['Assignment Typing & Formatting', 'Academic & Educational Services', 'Clean typing and layout formatting for coursework and reports.', 'BookMarked', 30, 10, 50, 'per_page', 30, 240, 'Draft notes or manuscript', 'Legitimate formatting and typing assistance only.', '', 'staff', 0, null, 0],
      ['Project & Thesis / Dissertation Formatting', 'Academic & Educational Services', 'APA/MLA/Harvard citation alignment, TOC, figures list, and pagination.', 'GraduationCap', 1200, 300, 5000, 'per_task', 240, 1440, 'Completed draft Word document', 'Specify university formatting rubric.', '', 'staff', 0, null, 0],
      ['Academic Presentation Preparation', 'Academic & Educational Services', 'Defense slide decks formatted from your completed project or thesis.', 'Presentation', 600, 300, 2000, 'per_task', 120, 480, 'Project summary or chapter notes', 'Provide defense time limit and slide target.', '', 'staff', 0, null, 0],
      ['Academic Proofreading & Study Guides', 'Academic & Educational Services', 'Grammar, punctuation, revision notes formatting, and question paper layout.', 'CheckCircle2', 400, 100, 1000, 'per_task', 60, 360, 'Editable document', 'Supports legitimate academic editing and learning materials.', '', 'staff', 0, null, 0],

      // F. Business and Professional Services
      ['Company Profile Preparation', 'Business & Professional Services', 'Executive company profile for tenders, banks, and B2B clients.', 'Building2', 1500, 500, 3000, 'per_task', 480, 2160, 'Registration cert, KRA PIN, services, team info', 'Share company bio and past projects.', '', 'staff', 0, null, 0],
      ['Business Plan & Proposal Formatting', 'Business & Professional Services', 'Structured business plans and tender proposals with financial tables.', 'Briefcase', 1500, 500, 3000, 'per_task', 480, 2160, 'Draft plan & financial figures', 'Specify target lender or tender requirements.', '', 'staff', 0, null, 0],
      ['Invoice, Receipt & Quotation Templates', 'Business & Professional Services', 'Branded Word/Excel/PDF invoice, receipt, and quotation templates.', 'FileSpreadsheet', 350, 100, 1000, 'per_task', 60, 240, 'Logo, contacts, PayBill/Bank info', 'Includes automatic total formulas in Excel.', '', 'staff', 0, null, 0],
      ['Stock Records & Simple Bookkeeping', 'Business & Professional Services', 'Structured stock sheets, sales ledgers, and financial report formatting.', 'BarChart3', 600, 200, 2000, 'per_task', 120, 480, 'Receipts, sales books, inventory list', 'Specify weekly or monthly template structure.', '', 'staff', 0, null, 0],
      ['Business Document Scanning & Archiving', 'Business & Professional Services', 'Bulk OCR PDF scanning, folder indexing, and USB/cloud archiving.', 'FolderArchive', 300, 100, 1000, 'per_task', 45, 240, 'Physical files', 'Provide folder naming convention.', '', 'staff', 0, null, 0],
    ];

    for (const s of servicesList) {
      ins.run(...s, now);
    }
  }

  // 6. Sample Leads (Client Project & Lead Tracking Pipeline)
  const leadCount = (db.prepare('SELECT COUNT(*) as c FROM leads').get() as { c: number }).c;
  if (leadCount === 0) {
    const insLead = db.prepare(`
      INSERT INTO leads (
        lead_code, client_name, phone, email, company, service_name, project_title,
        notes, source, stage, estimated_value, follow_up_date, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insLead.run(
      'LD-2026-0001', 'Amina Wanjiku', '0712345678', 'amina.wanjiku@example.co.ke',
      'Savannah Fresh Groceries', 'Company Profile Preparation',
      '20-Page Corporate Tender Profile & Brand Kit',
      'Called 0106128242 requesting turnaround for county tender submission next week.',
      'Phone 0106128242', 'Quotation Sent', 2800, '2026-11-30', now, now
    );
    insLead.run(
      'LD-2026-0002', 'Brian Kipchoge', '0723987654', 'bkipchoge@example.co.ke',
      'Rift Valley Logistics', 'Logo Design & Business Branding',
      'Fleet Branding, Logo & Invoice Templates',
      'Emailed quicknetdigitalservices@gmail.com with brand colors and fleet count.',
      'Email', 'Negotiation', 4500, '2026-11-29', now, now
    );
    insLead.run(
      'LD-2026-0003', 'Grace Muthoni', '0798112233', 'grace.muthoni@example.co.ke',
      'Muthoni & Associates', 'eTIMS Registration & Transmission Support',
      'eTIMS Onboarding & Staff Training Session',
      'Walk-in consultation; awaiting KRA PIN certificate copy.',
      'Walk-in', 'Contacted', 1000, '2026-11-29', now, now
    );
    insLead.run(
      'LD-2026-0004', 'David Ochieng', '0701445566', 'dochieng@example.co.ke',
      'Kibera Youth Initiative', 'Poster & Event / Church Flyer Design',
      'Annual Community Fundraising Poster Series (4 Variants)',
      'Submitted via website lead capture.',
      'Website', 'New Lead', 1800, '2026-12-01', now, now
    );
  }

  // 7. Sample Tasks / Client Projects + Payments + Receipts + Daraja Records
  const taskCount = (db.prepare('SELECT COUNT(*) as c FROM tasks').get() as { c: number }).c;
  if (taskCount === 0) {
    const insTask = db.prepare(`
      INSERT INTO tasks (
        task_number, order_number, customer_name, customer_phone, customer_email,
        service_name, service_category, title, description, quantity, is_urgent, is_walk_in,
        milestones_json, quoted_price, discount_amount, urgent_fee, govt_charge, total_amount,
        deposit_required, final_price_set,
        amount_paid, balance_due, payment_status, quotation_approved, status, priority,
        progress_pct, customer_instructions, created_at, work_start_at, estimated_completion_at, deadline_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const future4h = new Date(Date.now() + 4 * 3600000).toISOString();
    const future24h = new Date(Date.now() + 24 * 3600000).toISOString();

    insTask.run(
      'QN-2026-00001', 'ORD-2026-00001', 'Mercy Akinyi', '0711223344', 'mercy.akinyi@example.co.ke',
      'CV Writing (Professional)', 'Document & Office Services',
      'Executive NGO Program Manager CV & Cover Letter',
      'Full ATS CV rewrite and tailored cover letter for international NGO role.',
      1, 0, 0,
      JSON.stringify([
        { label: 'Draft Structure & Bio', done: true },
        { label: 'ATS Keyword Alignment', done: true },
        { label: 'Final PDF & Word Export', done: false },
      ]),
      950, 0, 0, 0, 950, 475, 1, 950, 0, 'Paid', 1, 'In Progress', 'High', 68,
      'Highlight 6 years of donor-funded project management in Kisumu & Nairobi.',
      now, now, future4h, future4h
    );

    insTask.run(
      'QN-2026-00002', 'ORD-2026-00002', 'Samuel Kamau', '0722556677', 'skamau@example.co.ke',
      'Business Plan & Proposal Formatting', 'Business & Professional Services',
      'Agri-Tech Seed Funding Business Plan (32 Pages)',
      'Formatting, executive financial charts, and table of contents setup.',
      1, 0, 0,
      JSON.stringify([
        { label: 'Document Intake', done: true },
        { label: 'Quotation Review', done: false },
      ]),
      1800, 0, 0, 0, 1800, 900, 1, 0, 1800, 'Unpaid', 0, 'Quotation Sent', 'Normal', 10,
      'Need clean investor-grade charts on pages 18-24.',
      now, now, future24h, future24h
    );
  }

  // Sample genuine Daraja PayBill verification records (for realistic server-side verification tests)
  const darajaCount = (db.prepare('SELECT COUNT(*) as c FROM mpesa_daraja_records').get() as { c: number }).c;
  if (darajaCount === 0) {
    const insDaraja = db.prepare(`
      INSERT INTO mpesa_daraja_records (tx_code, amount, paybill, account_number, sender_phone, tx_time, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insDaraja.run('UAB9K7M2P1', 950, '714777', '440200196866', '0711223344', now, now);
    insDaraja.run('UAB4X8N3Q9', 1800, '714777', '440200196866', '0722556677', now, now);
    insDaraja.run('UAB5T1R7W4', 500, '714777', '440200196866', '0712345678', now, now);
  }

  // Sample Confirmed Payment & Receipt for QN-2026-00001
  const payCount = (db.prepare('SELECT COUNT(*) as c FROM payments').get() as { c: number }).c;
  if (payCount === 0) {
    const resPay = db.prepare(`
      INSERT INTO payments (
        order_number, task_id, customer_name, customer_phone, payment_type, method,
        amount, cash_amount, mpesa_amount, mpesa_code, paybill_used, account_used,
        sender_phone, tx_date, tx_time, status, verified_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'ORD-2026-00001', 1, 'Mercy Akinyi', '0711223344', 'full', 'mpesa_paybill',
      950, 0, 950, 'UAB9K7M2P1', '714777', '440200196866',
      '0711223344', now.slice(0, 10), '10:15 AM', 'Confirmed', now, now
    );

    db.prepare(`UPDATE mpesa_daraja_records SET matched_payment_id = ? WHERE tx_code = 'UAB9K7M2P1'`).run(
      resPay.lastInsertRowid
    );

    db.prepare(`
      INSERT INTO receipts (
        receipt_number, payment_id, task_id, order_number, task_number,
        customer_name, customer_phone, service_description, quantity, unit_price,
        total_amount, amount_paid, balance_due, mpesa_code, payment_method,
        payment_date, payment_status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'RCP-2026-00001', resPay.lastInsertRowid, 1, 'ORD-2026-00001', 'QN-2026-00001',
      'Mercy Akinyi', '0711223344', 'CV Writing (Professional)', 1, 950,
      950, 950, 0, 'UAB9K7M2P1', 'M-PESA PayBill (714777)',
      now, 'Paid in Full', now
    );
  }

  // Sample Expenses
  const expCount = (db.prepare('SELECT COUNT(*) as c FROM expenses').get() as { c: number }).c;
  if (expCount === 0) {
    const insExp = db.prepare(
      'INSERT INTO expenses (category, description, amount, vendor, expense_date, recorded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const today = now.slice(0, 10);
    insExp.run('Internet', 'Safaricom Business Fiber 100Mbps Monthly', 4500, 'Safaricom PLC', today, 'System Seed', now);
    insExp.run('Electricity', 'KPLC Prepaid Tokens', 1800, 'Kenya Power', today, 'System Seed', now);
    insExp.run('Printing Materials', 'A4 Reams & Binding Supplies Restock', 3200, 'Nairobi Paper Supplies', today, 'System Seed', now);
  }
}
