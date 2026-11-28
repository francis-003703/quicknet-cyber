export type UserRole = 'super_admin' | 'admin' | 'manager' | 'staff' | 'customer';

export interface User {
  id: number;
  full_name: string;
  phone: string;
  email: string;
  role: UserRole;
  is_verified: boolean | number;
  status?: string;
  created_at?: string;
}

export interface BusinessSettings {
  id: number;
  business_name: string;
  tagline: string;
  country: string;
  currency: string;
  phone: string;
  email: string;
  location: string;
  website: string;
  registration_no: string;
  paybill_number: string;
  account_number: string;
  payment_instructions: string;
  receipt_footer: string;
  refund_policy_text: string;
  urgent_surcharge_pct: number;
  refund_fee_pct: number;
  refund_processing_hours: number;
  refund_deposit_hours: number;
  logo_url: string;
  notify_email_enabled: number;
  notify_sms_enabled: number;
  whatsapp_url?: string;
}

export interface WorkingHour {
  day_of_week: number;
  day_name: string;
  is_open: number;
  open_time: string;
  close_time: string;
  lunch_start: string | null;
  lunch_end: string | null;
}

export interface Holiday {
  id: number;
  date: string;
  title: string;
  type: 'holiday' | 'emergency_closure' | 'special_open';
  open_time: string | null;
  close_time: string | null;
}

export interface ServiceItem {
  id: number;
  name: string;
  category: string;
  description: string;
  icon_name: string;
  price_default: number;
  price_min: number;
  price_max: number;
  pricing_method: string;
  est_min_minutes: number;
  est_max_minutes: number;
  required_documents: string;
  customer_instructions: string;
  govt_fee_note: string;
  is_available: number;
  is_pos_quick: number;
  stock_item_id: number | null;
  stock_qty_per_unit: number;
  status: string;
}

export type LeadStage = 'New Lead' | 'Contacted' | 'Quotation Sent' | 'Negotiation' | 'Won' | 'Lost';

export interface Lead {
  id: number;
  lead_code: string;
  client_name: string;
  phone: string;
  email: string;
  company: string;
  service_id: number | null;
  service_name: string;
  project_title: string;
  notes: string;
  source: string;
  stage: LeadStage;
  estimated_value: number;
  assigned_staff_id: number | null;
  assigned_staff_name?: string;
  follow_up_date: string | null;
  converted_task_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface TaskFile {
  id: number;
  task_id: number;
  uploader_name: string;
  file_role: 'customer_upload' | 'staff_delivery' | 'support_doc';
  original_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface TaskMilestone {
  label: string;
  done: boolean;
}

export interface TaskPaymentSummary {
  id: number;
  order_number: string;
  amount: number;
  mpesa_code: string | null;
  payment_type: string;
  method: string;
  status: 'Pending Verification' | 'Confirmed' | 'Rejected';
  rejection_reason: string;
  admin_feedback?: string;
  created_at: string;
  verified_at: string | null;
  receipt_number?: string | null;
}

export interface Task {
  id: number;
  task_number: string;
  order_number: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  service_id: number | null;
  service_name: string;
  service_category: string;
  title: string;
  description: string;
  quantity: number;
  is_urgent: number;
  is_walk_in: number;
  milestones_json: string;
  quoted_price: number;
  discount_amount: number;
  urgent_fee: number;
  govt_charge: number;
  total_amount: number;
  deposit_required?: number;
  final_price_set?: number | boolean;
  deposit_remaining?: number;
  deposit_met?: boolean;
  pending_amount?: number;
  amount_paid: number;
  balance_due: number;
  payment_status: 'Unpaid' | 'Partial' | 'Pending Verification' | 'Paid' | 'Refunded';
  quotation_approved: number;
  status: string;
  priority: 'Normal' | 'High' | 'Urgent';
  assigned_staff_id: number | null;
  assigned_staff_name?: string;
  progress_pct: number;
  customer_instructions: string;
  staff_notes: string;
  created_at: string;
  work_start_at: string | null;
  estimated_completion_at: string | null;
  deadline_at: string | null;
  actual_completion_at: string | null;
  files?: TaskFile[];
  payments?: TaskPaymentSummary[];
  remainingWorkingMinutes?: number;
  isOverdue?: boolean;
}

export interface Payment {
  id: number;
  order_number: string;
  task_id: number | null;
  task_number?: string;
  task_title?: string;
  receipt_number?: string | null;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  payment_type: string;
  method: 'mpesa_paybill' | 'cash' | 'split';
  amount: number;
  cash_amount: number;
  mpesa_amount: number;
  mpesa_code: string | null;
  mpesa_sms_raw: string;
  paybill_used: string;
  account_used: string;
  sender_phone: string;
  tx_date: string;
  tx_time: string;
  status: 'Pending Verification' | 'Confirmed' | 'Rejected';
  verified_at: string | null;
  rejection_reason: string;
  admin_feedback?: string;
  created_at: string;
}

export interface Receipt {
  id: number;
  receipt_number: string;
  payment_id: number;
  task_id: number | null;
  order_number: string;
  task_number: string;
  customer_name: string;
  customer_phone: string;
  service_description: string;
  quantity: number;
  unit_price: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  mpesa_code: string;
  payment_method: string;
  payment_date: string;
  payment_status: string;
  created_at: string;
}

export interface Refund {
  id: number;
  refund_ref: string;
  receipt_number: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  mpesa_code: string;
  original_amount: number;
  requested_amount: number;
  approved_amount: number;
  processing_fee: number;
  net_refund_amount: number;
  fee_waived: number;
  eligibility_type: string;
  reason: string;
  supporting_notes: string;
  status: string;
  refund_tx_ref: string;
  approved_at: string | null;
  processing_deadline_at: string | null;
  initiated_at: string | null;
  deposit_deadline_at: string | null;
  completed_at: string | null;
  admin_notes: string;
  created_at: string;
  isOverdue?: boolean;
}

export interface InventoryItem {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  reorder_level: number;
  unit_cost: number;
  selling_price: number;
  supplier_id: number | null;
  supplier_name?: string;
  updated_at: string;
}

export interface StockMovement {
  id: number;
  item_id: number;
  item_name: string;
  unit: string;
  movement_type: string;
  quantity_delta: number;
  unit_cost: number;
  reference: string;
  note: string;
  actor_name: string;
  created_at: string;
}

export interface Supplier {
  id: number;
  name: string;
  phone: string;
  email: string;
  items_supplied: string;
}

export interface Expense {
  id: number;
  category: string;
  description: string;
  amount: number;
  vendor: string;
  expense_date: string;
  recorded_by: string;
  created_at: string;
}

export interface SupportMessage {
  id: number;
  task_id: number | null;
  customer_id: number | null;
  sender_name: string;
  sender_role: string;
  subject: string;
  message: string;
  is_internal: number;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  event_type: string;
  title: string;
  body: string;
  is_read: number;
  created_at: string;
}
