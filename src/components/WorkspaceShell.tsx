import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Users,
  ShoppingCart,
  Smartphone,
  Receipt as ReceiptIcon,
  Package,
  Wallet,
  BarChart3,
  Settings,
  Bell,
  MessageSquare,
  UserCircle,
  LogOut,
  ArrowLeft,
  CheckCircle2,
  MessageCircle,
} from 'lucide-react';
import {
  BusinessSettings,
  Holiday,
  InventoryItem,
  Lead,
  NotificationItem,
  Payment,
  Receipt,
  Refund,
  ServiceItem,
  SupportMessage,
  Task,
  User,
  WorkingHour,
} from '../types';
import { apiFetch, formatDateTime, formatKes } from '../utils/api';
import { TasksAndProjectsView } from './workspace/TasksAndProjectsView';
import { LeadsCrmView } from './workspace/LeadsCrmView';
import { PaymentsAndMpesaView } from './workspace/PaymentsAndMpesaView';
import { ReceiptsAndRefundsView } from './workspace/ReceiptsAndRefundsView';
import { PosView } from './workspace/PosView';
import { InventoryFinanceReportsView } from './workspace/InventoryFinanceReportsView';
import { AdminSettingsView } from './workspace/AdminSettingsView';

interface Props {
  user: User;
  token: string;
  verificationHint?: string;
  refreshKey?: number;
  settings: BusinessSettings;
  workingHours: WorkingHour[];
  holidays: Holiday[];
  services: ServiceItem[];
  onRefreshBootstrap: () => void;
  onExitToPublic: () => void;
  onLogout: () => void;
  onOpenPaymentModal: (task: Task) => void;
  onOpenReceiptModal: (receipt: Receipt) => void;
  onUserUpdated: (u: User) => void;
}

type NavKey =
  | 'overview'
  | 'tasks'
  | 'leads'
  | 'pos'
  | 'payments'
  | 'receipts'
  | 'inventory'
  | 'finance'
  | 'reports'
  | 'support'
  | 'notifications'
  | 'profile'
  | 'admin';

export const WorkspaceShell: React.FC<Props> = ({
  user,
  token,
  verificationHint,
  refreshKey = 0,
  settings,
  workingHours,
  holidays,
  services,
  onRefreshBootstrap,
  onExitToPublic,
  onLogout,
  onOpenPaymentModal,
  onOpenReceiptModal,
  onUserUpdated,
}) => {
  const isStaff = ['super_admin', 'admin', 'manager', 'staff'].includes(user.role);
  const isManager = ['super_admin', 'admin', 'manager'].includes(user.role);
  const isAdmin = ['super_admin', 'admin'].includes(user.role);
  const whatsappUrl = settings.whatsapp_url || 'https://wa.me/254106128242';

  const [activeNav, setActiveNav] = useState<NavKey>('overview');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [supportMsgs, setSupportMsgs] = useState<SupportMessage[]>([]);
  const [financeSummary, setFinanceSummary] = useState<any>(null);

  // Profile & Verification state
  const [verCode, setVerCode] = useState('');
  const [profName, setProfName] = useState(user.full_name);
  const [profPhone, setProfPhone] = useState(user.phone);
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');

  // Support enquiry state
  const [supSubject, setSupSubject] = useState('General Enquiry');
  const [supBody, setSupBody] = useState('');

  async function refreshAll() {
    try {
      const [tRes, pRes, rRes, rfRes, nRes, mRes] = await Promise.all([
        apiFetch<{ tasks: Task[] }>('/api/tasks', {}, token),
        apiFetch<{ payments: Payment[] }>('/api/payments', {}, token),
        apiFetch<{ receipts: Receipt[] }>('/api/receipts', {}, token),
        apiFetch<{ refunds: Refund[] }>('/api/refunds', {}, token),
        apiFetch<{ notifications: NotificationItem[] }>('/api/notifications', {}, token),
        apiFetch<{ messages: SupportMessage[] }>('/api/messages', {}, token),
      ]);
      setTasks(tRes.tasks);
      setPayments(pRes.payments);
      setReceipts(rRes.receipts);
      setRefunds(rfRes.refunds);
      setNotifications(nRes.notifications);
      setSupportMsgs(mRes.messages);

      if (isStaff) {
        const [lRes, iRes, uRes] = await Promise.all([
          apiFetch<{ leads: Lead[] }>('/api/leads', {}, token),
          apiFetch<{ items: InventoryItem[] }>('/api/inventory', {}, token),
          apiFetch<{ users: User[] }>('/api/admin/users', {}, token),
        ]);
        setLeads(lRes.leads);
        setInventory(iRes.items);
        setAllUsers(uRes.users);
      }

      if (isManager) {
        const fin = await apiFetch('/api/finance/summary', {}, token);
        setFinanceSummary(fin);
      }
    } catch {
      // handled per route
    }
  }

  useEffect(() => {
    refreshAll();
    const intervalId = window.setInterval(() => {
      refreshAll();
    }, 5000);
    const handleFocus = () => {
      refreshAll();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshAll();
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [token, user.role, refreshKey, activeNav]);

  const navItems: Array<{ key: NavKey; label: string; icon: any; show: boolean }> = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard, show: true },
    { key: 'tasks', label: isStaff ? 'Tasks & Projects' : 'My Tasks & Quotes', icon: FolderKanban, show: true },
    { key: 'leads', label: 'Leads & Pipeline', icon: Users, show: isStaff },
    { key: 'pos', label: 'Cyber Café POS', icon: ShoppingCart, show: isStaff },
    { key: 'payments', label: 'M-PESA & Payments', icon: Smartphone, show: true },
    { key: 'receipts', label: 'Receipts & Refunds', icon: ReceiptIcon, show: true },
    { key: 'inventory', label: 'Stock & Inventory', icon: Package, show: isStaff },
    { key: 'finance', label: 'Finance & P&L', icon: Wallet, show: isManager },
    { key: 'reports', label: 'Reports & Exports', icon: BarChart3, show: isManager },
    { key: 'support', label: 'Support Desk', icon: MessageSquare, show: true },
    { key: 'notifications', label: 'Notifications', icon: Bell, show: true },
    { key: 'profile', label: 'Profile & Security', icon: UserCircle, show: true },
    { key: 'admin', label: 'Business Settings', icon: Settings, show: isAdmin },
  ];

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const staffUsers = allUsers.filter((u) => ['super_admin', 'admin', 'manager', 'staff'].includes(u.role));
  const customerUsers = allUsers.filter((u) => u.role === 'customer');

  async function handleVerifyAccount(e: React.FormEvent) {
    e.preventDefault();
    setProfileErr('');
    try {
      await apiFetch('/api/auth/verify', { method: 'POST', body: JSON.stringify({ code: verCode }) }, token);
      onUserUpdated({ ...user, is_verified: true });
      setProfileMsg('Account verified successfully.');
    } catch (e: any) {
      setProfileErr(e.message);
    }
  }

  async function handleUpdateProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileErr('');
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ full_name: profName, phone: profPhone }),
      }, token);
      onUserUpdated(res.user);
      setProfileMsg('Profile details saved.');
    } catch (e: any) {
      setProfileErr(e.message);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setProfileErr('');
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: curPass, new_password: newPass }),
      }, token);
      setCurPass('');
      setNewPass('');
      setProfileMsg('Password changed successfully.');
    } catch (e: any) {
      setProfileErr(e.message);
    }
  }

  async function handleSendSupport(e: React.FormEvent) {
    e.preventDefault();
    if (!supBody.trim()) return;
    await apiFetch('/api/messages', {
      method: 'POST',
      body: JSON.stringify({ subject: supSubject, message: supBody }),
    }, token);
    setSupBody('');
    refreshAll();
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Sidebar (250px) */}
      <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="text-base font-bold tracking-tight text-slate-900">QuickNet Cyber</div>
          <div className="mt-0.5 text-[11px] font-medium text-slate-500 capitalize">
            {user.role.replace('_', ' ')} Workspace
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems
            .filter((n) => n.show)
            .map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveNav(item.key)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.key === 'notifications' && unreadCount > 0 && (
                    <span className="font-mono text-[11px] font-bold text-emerald-400">{unreadCount}</span>
                  )}
                </button>
              );
            })}
        </nav>

        <div className="space-y-1 border-t border-slate-200 p-3 text-xs">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-semibold text-emerald-700 hover:bg-emerald-50"
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp Admin
          </a>
          <button
            type="button"
            onClick={onExitToPublic}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium text-slate-600 hover:bg-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            Public Storefront
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium text-red-600 hover:bg-red-50"
          >
            <LogOut className="h-4 w-4" />
            Log Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Workspace Top Bar */}
        <header className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5">
          <div className="flex items-center gap-3 text-xs">
            <span className="font-medium text-slate-400">QuickNet Workspace</span>
            <span className="text-slate-300">/</span>
            <span className="font-semibold text-slate-900">
              {navItems.find((n) => n.key === activeNav)?.label}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Mobile view switcher */}
            <select
              value={activeNav}
              onChange={(e) => setActiveNav(e.target.value as NavKey)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs lg:hidden"
            >
              {navItems.filter((n) => n.show).map((n) => (
                <option key={n.key} value={n.key}>{n.label}</option>
              ))}
            </select>

            <div className="hidden text-right text-xs sm:block">
              <div className="font-semibold text-slate-900">{user.full_name}</div>
              <div className="text-[11px] text-slate-500">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={onExitToPublic}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 lg:hidden"
            >
              Storefront
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-200 bg-red-50/70 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log Out
            </button>
          </div>
        </header>

        <main className="flex-1 p-6">
          {!user.is_verified && verificationHint && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              <div>
                <strong>Account Verification Pending:</strong> Use verification code{' '}
                <span className="font-mono font-bold">{verificationHint}</span> in your Profile tab to verify your account.
              </div>
              <button
                type="button"
                onClick={() => setActiveNav('profile')}
                className="rounded-lg bg-amber-900 px-3 py-1.5 font-semibold text-white"
              >
                Verify Now
              </button>
            </div>
          )}

          {activeNav === 'overview' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  {isManager
                    ? 'Executive Business Overview'
                    : isStaff
                    ? 'Staff Operations & Workload'
                    : `Welcome, ${user.full_name}`}
                </h1>
                <p className="text-xs text-slate-500">
                  {settings.business_name} · Tel: {settings.phone} · {settings.email} · PayBill {settings.paybill_number}
                </p>
              </div>

              {isManager && financeSummary ? (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Today&apos;s Confirmed Revenue</div>
                    <div className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">{formatKes(financeSummary.todayRevenue)}</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Total Confirmed Sales</div>
                    <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">{formatKes(financeSummary.totalConfirmedRevenue)}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveNav('payments')}
                    className="rounded-xl border border-amber-200 bg-white p-4 text-left transition-colors hover:border-amber-400 hover:bg-amber-50/40"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Pending Verification</span>
                      <span className="font-semibold text-amber-700">Confirm →</span>
                    </div>
                    <div className="mt-1 font-mono text-xl font-bold text-amber-700 tabular-nums">
                      {financeSummary.pendingPaymentsCount} ({formatKes(financeSummary.pendingPaymentsAmount)})
                    </div>
                  </button>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Outstanding Balances</div>
                    <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">{formatKes(financeSummary.outstandingBalances)}</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Active / Completed Tasks</div>
                    <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {financeSummary.activeTasksCount} / {financeSummary.completedTasksCount}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Pending Quotations</div>
                    <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">{financeSummary.pendingQuotationsCount}</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Daily Expenses / Net Profit</div>
                    <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {formatKes(financeSummary.netProfit)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Pending / Completed Refunds</div>
                    <div className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {financeSummary.pendingRefundsCount} / {financeSummary.completedRefundsCount}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Active Tasks</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      {tasks.filter((t) => !['Completed', 'Cancelled', 'Refunded'].includes(t.status)).length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Mandatory 50% Deposits Due</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
                      {formatKes(
                        tasks
                          .filter((t) => t.status !== 'Cancelled' && t.total_amount > 0)
                          .reduce(
                            (s, t) =>
                              s +
                              Number(
                                t.deposit_remaining ??
                                  Math.max(
                                    0,
                                    (t.deposit_required || Math.round(t.total_amount * 0.5)) - t.amount_paid
                                  )
                              ),
                            0
                          )
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      Total Bal: {formatKes(tasks.reduce((s, t) => s + Number(t.balance_due || 0), 0))}
                    </div>
                    {tasks.reduce((s, t) => s + Number(t.pending_amount || 0), 0) > 0 && (
                      <div className="mt-0.5 font-mono text-[11px] font-semibold text-amber-700">
                        Pending Conf: {formatKes(tasks.reduce((s, t) => s + Number(t.pending_amount || 0), 0))}
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Verified Receipts</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                      {receipts.length}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="text-xs text-slate-500">Refund Requests</div>
                    <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      {refunds.length}
                    </div>
                  </div>
                </div>
              )}

              {/* Quick Actions & Recent Tasks */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between pb-3">
                    <h3 className="text-sm font-bold text-slate-900">Recent Tasks & Projects</h3>
                    <button type="button" onClick={() => setActiveNav('tasks')} className="text-xs font-semibold text-emerald-700 hover:underline">
                      View All
                    </button>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    {tasks.slice(0, 5).map((t) => {
                      const depReq = Number(t.deposit_required || Math.round(t.total_amount * 0.5));
                      const depRem = Number(t.deposit_remaining ?? Math.max(0, depReq - t.amount_paid));
                      return (
                        <div key={t.id} className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2">
                          <div className="min-w-0">
                            <div className="font-mono font-bold text-slate-900">{t.task_number} · {t.status}</div>
                            <div className="truncate text-slate-600">{t.title}</div>
                          </div>
                          <div className="shrink-0 text-right font-mono">
                            <div className="font-semibold text-slate-900">
                              {t.total_amount > 0 ? formatKes(t.total_amount) : 'Pending Price'}
                            </div>
                            {Number(t.pending_amount || 0) > 0 && (
                              <div className="mt-0.5 text-[11px] font-semibold text-amber-700">
                                Pending Conf: {formatKes(Number(t.pending_amount))}
                              </div>
                            )}
                            {t.total_amount > 0 && t.balance_due > 0 && (
                              <button
                                type="button"
                                onClick={() => onOpenPaymentModal(t)}
                                className="mt-0.5 text-[11px] font-semibold text-emerald-700 hover:underline"
                              >
                                {depRem > 0 ? `Pay 50% Dep (${formatKes(depRem)})` : `Pay Bal (${formatKes(t.balance_due)})`}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {isStaff ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-5">
                    <div className="flex items-center justify-between pb-3">
                      <h3 className="text-sm font-bold text-slate-900">Active Project Leads</h3>
                      <button type="button" onClick={() => setActiveNav('leads')} className="text-xs font-semibold text-emerald-700 hover:underline">
                        Open CRM
                      </button>
                    </div>
                    <div className="space-y-2.5 text-xs">
                      {leads.slice(0, 5).map((l) => (
                        <div key={l.id} className="flex items-center justify-between border-b border-slate-100 pb-2">
                          <div>
                            <div className="font-semibold text-slate-900">{l.client_name} ({l.stage})</div>
                            <div className="text-slate-600">{l.project_title}</div>
                          </div>
                          <div className="font-mono font-semibold text-emerald-700">{formatKes(l.estimated_value)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs">
                    <h3 className="text-sm font-bold text-slate-900">Working Hours & Direct Admin Support</h3>
                    <p className="mt-2 text-slate-600">
                      Mon–Sat: 8:00 AM–8:00 PM · Sun: 9:00 AM–5:00 PM
                    </p>
                    <p className="mt-1 font-mono text-slate-700">
                      Phone: {settings.phone} · Email: {settings.email}
                    </p>
                    <div className="mt-3">
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Chat with Admin on WhatsApp ({settings.phone})
                      </a>
                    </div>
                    <p className="mt-3 text-slate-600">{settings.refund_policy_text}</p>
                  </div>
                )}
              </div>

              {!isStaff && payments.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Admin Payment Confirmation &amp; Feedback</h3>
                      <p className="text-xs text-slate-500">
                        Live confirmation updates (Approved, Pending, Declined) and Administrator feedback for your M-PESA payments.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveNav('payments')}
                      className="text-xs font-semibold text-emerald-700 hover:underline"
                    >
                      View All Payments
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {payments.slice(0, 4).map((p) => {
                      const displayLabel =
                        p.status === 'Confirmed'
                          ? 'Approved'
                          : p.status === 'Rejected'
                          ? 'Declined'
                          : 'Pending';
                      const feedback =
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
                          className={`rounded-lg border p-3.5 text-xs ${
                            displayLabel === 'Approved'
                              ? 'border-emerald-200 bg-emerald-50/50'
                              : displayLabel === 'Declined'
                              ? 'border-red-200 bg-red-50/50'
                              : 'border-amber-200 bg-amber-50/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-slate-900">
                              {p.mpesa_code || p.order_number} · {formatKes(p.amount)}
                            </span>
                            <span
                              className={`font-mono text-[11px] font-bold ${
                                displayLabel === 'Approved'
                                  ? 'text-emerald-700'
                                  : displayLabel === 'Declined'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              Payment {displayLabel}
                            </span>
                          </div>
                          <div className="mt-1.5 rounded border border-slate-200/80 bg-white px-2.5 py-1.5 text-[11px] text-slate-700">
                            <strong>Admin Feedback:</strong> {feedback}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeNav === 'tasks' && (
            <TasksAndProjectsView
              tasks={tasks}
              services={services}
              staffUsers={staffUsers}
              customerUsers={customerUsers}
              receipts={receipts}
              user={user}
              token={token}
              settings={settings}
              onRefresh={refreshAll}
              onPayTask={onOpenPaymentModal}
              onOpenReceiptModal={onOpenReceiptModal}
            />
          )}

          {activeNav === 'leads' && isStaff && (
            <LeadsCrmView
              leads={leads}
              services={services}
              staffUsers={staffUsers}
              token={token}
              onRefresh={refreshAll}
            />
          )}

          {activeNav === 'pos' && isStaff && (
            <PosView
              services={services}
              inventory={inventory}
              customers={customerUsers}
              token={token}
              settings={settings}
              onRefresh={refreshAll}
              onOpenReceiptModal={onOpenReceiptModal}
            />
          )}

          {activeNav === 'payments' && (
            <PaymentsAndMpesaView
              payments={payments}
              tasks={tasks}
              receipts={receipts}
              user={user}
              token={token}
              settings={settings}
              onRefresh={refreshAll}
              onPayTask={onOpenPaymentModal}
              onOpenReceiptModal={onOpenReceiptModal}
            />
          )}

          {activeNav === 'receipts' && (
            <ReceiptsAndRefundsView
              receipts={receipts}
              refunds={refunds}
              user={user}
              token={token}
              settings={settings}
              onRefresh={refreshAll}
              onOpenReceiptModal={onOpenReceiptModal}
            />
          )}

          {(activeNav === 'inventory' || activeNav === 'finance' || activeNav === 'reports') && (
            <InventoryFinanceReportsView
              mode={activeNav}
              user={user}
              token={token}
              settings={settings}
              onRefresh={refreshAll}
            />
          )}

          {activeNav === 'support' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Customer Support & Enquiries</h2>
                  <p className="text-xs text-slate-500">
                    Direct desk: {settings.phone} · {settings.email}
                  </p>
                </div>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <MessageCircle className="h-4 w-4" />
                  Message Admin on WhatsApp
                </a>
              </div>

              <form onSubmit={handleSendSupport} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <select value={supSubject} onChange={(e) => setSupSubject(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2">
                    <option>General Enquiry</option>
                    <option>Service Price / Quotation</option>
                    <option>Payment Verification Issue</option>
                    <option>Task Update Request</option>
                    <option>Complaint / Feedback</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={supBody}
                    onChange={(e) => setSupBody(e.target.value)}
                    placeholder="Write your message or enquiry..."
                    className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800">
                  Send Support Message
                </button>
              </form>

              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-5 text-xs">
                {supportMsgs.length === 0 ? (
                  <div className="text-slate-500">No support messages yet.</div>
                ) : (
                  supportMsgs.map((m) => (
                    <div key={m.id} className="border-b border-slate-100 pb-2.5">
                      <div className="flex justify-between">
                        <span className="font-bold text-slate-900">{m.subject} — {m.sender_name} ({m.sender_role})</span>
                        <span className="font-mono text-slate-400">{formatDateTime(m.created_at)}</span>
                      </div>
                      <div className="mt-1 text-slate-700">{m.message}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeNav === 'notifications' && (
            <div className="space-y-4">
              <h2 className="text-xl font-bold text-slate-900">Notifications & Activity Alerts</h2>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                {notifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">No notifications yet.</div>
                ) : (
                  notifications.map((n) => (
                    <div key={n.id} className="flex items-start justify-between gap-4 p-4 text-xs">
                      <div>
                        <div className="font-bold text-slate-900">{n.title}</div>
                        <div className="mt-0.5 text-slate-600">{n.body}</div>
                        <div className="mt-1 font-mono text-[11px] text-slate-400">{formatDateTime(n.created_at)}</div>
                      </div>
                      {!n.is_read && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' }, token);
                            refreshAll();
                          }}
                          className="shrink-0 rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeNav === 'profile' && (
            <div className="max-w-2xl space-y-6">
              <h2 className="text-xl font-bold text-slate-900">Account Profile & Security</h2>
              {profileMsg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{profileMsg}</div>}
              {profileErr && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">{profileErr}</div>}

              {!user.is_verified && (
                <form onSubmit={handleVerifyAccount} className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-5 text-xs">
                  <div className="font-bold text-amber-900">Verify Your Account</div>
                  {verificationHint && <div>Verification Code: <span className="font-mono font-bold">{verificationHint}</span></div>}
                  <div className="flex gap-2">
                    <input type="text" required value={verCode} onChange={(e) => setVerCode(e.target.value)} placeholder="6-digit code" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono" />
                    <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-1.5 font-semibold text-white">Verify</button>
                  </div>
                </form>
              )}

              {Boolean(user.is_verified) && (
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" /> Account Verified
                </div>
              )}

              <form onSubmit={handleUpdateProfile} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs">
                <h3 className="text-sm font-bold text-slate-900">Edit Profile</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block font-medium text-slate-700">Full Name</label>
                    <input type="text" required value={profName} onChange={(e) => setProfName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700">Phone Number</label>
                    <input type="tel" required value={profPhone} onChange={(e) => setProfPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
                  </div>
                </div>
                <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white">Save Profile</button>
              </form>

              <form onSubmit={handleChangePassword} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs">
                <h3 className="text-sm font-bold text-slate-900">Change Password</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input type="password" required value={curPass} onChange={(e) => setCurPass(e.target.value)} placeholder="Current Password" className="rounded-lg border border-slate-300 px-3 py-2" />
                  <input type="password" required minLength={6} value={newPass} onChange={(e) => setNewPass(e.target.value)} placeholder="New Password (min 6 chars)" className="rounded-lg border border-slate-300 px-3 py-2" />
                </div>
                <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white">Update Password</button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-white p-5 text-xs">
                <div>
                  <div className="text-sm font-bold text-slate-900">Account Session</div>
                  <div className="mt-0.5 text-slate-500">Signed in as {user.email}. End your current session safely.</div>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2 font-semibold text-red-700 hover:bg-red-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Log Out
                </button>
              </div>
            </div>
          )}

          {activeNav === 'admin' && isAdmin && (
            <AdminSettingsView
              settings={settings}
              workingHours={workingHours}
              holidays={holidays}
              services={services}
              users={allUsers}
              token={token}
              onRefresh={() => {
                onRefreshBootstrap();
                refreshAll();
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
};
