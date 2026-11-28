import React, { useEffect, useState } from 'react';
import { Download, Plus, Save, Trash2 } from 'lucide-react';
import { BusinessSettings, Holiday, ServiceItem, User, WorkingHour } from '../../types';
import { apiFetch, formatDateTime, formatKes } from '../../utils/api';

interface Props {
  settings: BusinessSettings;
  workingHours: WorkingHour[];
  holidays: Holiday[];
  services: ServiceItem[];
  users: User[];
  token: string;
  onRefresh: () => void;
}

export const AdminSettingsView: React.FC<Props> = ({
  settings,
  workingHours,
  holidays,
  services,
  users,
  token,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<'business' | 'hours' | 'services' | 'users' | 'audit'>('business');
  const [formSettings, setFormSettings] = useState<BusinessSettings>(settings);
  const [hoursDraft, setHoursDraft] = useState<WorkingHour[]>(workingHours);
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayTitle, setHolidayTitle] = useState('');
  const [holidayType, setHolidayType] = useState<'holiday' | 'emergency_closure' | 'special_open'>('holiday');

  // New Service
  const [svcName, setSvcName] = useState('');
  const [svcCat, setSvcCat] = useState('Document & Office Services');
  const [svcDesc, setSvcDesc] = useState('');
  const [svcDefault, setSvcDefault] = useState('200');
  const [svcMin, setSvcMin] = useState('100');
  const [svcMax, setSvcMax] = useState('500');
  const [svcMethod, setSvcMethod] = useState('per_task');

  // New Staff/User
  const [uName, setUName] = useState('');
  const [uPhone, setUPhone] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPass, setUPass] = useState('');
  const [uRole, setURole] = useState<'staff' | 'manager' | 'admin'>('staff');

  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    setFormSettings(settings);
    setHoursDraft(workingHours);
  }, [settings, workingHours]);

  useEffect(() => {
    if (subTab === 'audit') {
      apiFetch<{ logs: any[] }>('/api/admin/audit-logs', {}, token)
        .then((r) => setAuditLogs(r.logs))
        .catch(() => {});
    }
  }, [subTab]);

  async function saveBusinessSettings(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    setErr('');
    try {
      await apiFetch('/api/admin/settings', { method: 'PUT', body: JSON.stringify(formSettings) }, token);
      setMsg('Business profile, PayBill, and refund settings saved.');
      onRefresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function saveHours() {
    setMsg('');
    await apiFetch('/api/admin/working-hours', { method: 'PUT', body: JSON.stringify({ hours: hoursDraft }) }, token);
    setMsg('Working hours schedule updated.');
    onRefresh();
  }

  async function addHoliday(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/admin/holidays', {
      method: 'POST',
      body: JSON.stringify({ date: holidayDate, title: holidayTitle, type: holidayType }),
    }, token);
    setHolidayDate('');
    setHolidayTitle('');
    onRefresh();
  }

  async function removeHoliday(id: number) {
    await apiFetch(`/api/admin/holidays/${id}`, { method: 'DELETE' }, token);
    onRefresh();
  }

  async function addService(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/services', {
      method: 'POST',
      body: JSON.stringify({
        name: svcName,
        category: svcCat,
        description: svcDesc,
        price_default: Number(svcDefault),
        price_min: Number(svcMin),
        price_max: Number(svcMax),
        pricing_method: svcMethod,
      }),
    }, token);
    setSvcName('');
    setSvcDesc('');
    setMsg('New service added to live catalogue.');
    onRefresh();
  }

  async function addUser(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({ full_name: uName, phone: uPhone, email: uEmail, password: uPass, role: uRole }),
      }, token);
      setUName('');
      setUPhone('');
      setUEmail('');
      setUPass('');
      setMsg('Staff/User account created.');
      onRefresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function downloadBackup() {
    const resp = await fetch('/api/admin/backup', { headers: { Authorization: `Bearer ${token}` } });
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quicknet-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Administration & Business Configuration</h2>
          <p className="text-xs text-slate-500">
            Configure business profile, working hours, holidays, service catalogue pricing, RBAC users, audit logs, and backups.
          </p>
        </div>
        <button
          type="button"
          onClick={downloadBackup}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Download className="h-3.5 w-3.5" />
          Download Full DB Backup
        </button>
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{msg}</div>}
      {err && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{err}</div>}

      <div className="flex flex-wrap gap-1.5 rounded-lg bg-slate-100 p-1.5">
        {[
          { id: 'business', label: 'Business Profile & PayBill' },
          { id: 'hours', label: 'Working Hours & Holidays' },
          { id: 'services', label: 'Services & Prices' },
          { id: 'users', label: 'Staff & RBAC Users' },
          { id: 'audit', label: 'Security Audit Logs' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as any)}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium ${
              subTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'business' && (
        <form onSubmit={saveBusinessSettings} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 text-xs">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block font-medium text-slate-700">Business Name</label>
              <input type="text" value={formSettings.business_name} onChange={(e) => setFormSettings({ ...formSettings, business_name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Contacts (Phone)</label>
              <input type="text" value={formSettings.phone} onChange={(e) => setFormSettings({ ...formSettings, phone: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Email Address</label>
              <input type="email" value={formSettings.email} onChange={(e) => setFormSettings({ ...formSettings, email: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="block font-medium text-slate-700">PayBill Number</label>
              <input type="text" value={formSettings.paybill_number} onChange={(e) => setFormSettings({ ...formSettings, paybill_number: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Account Number</label>
              <input type="text" value={formSettings.account_number} onChange={(e) => setFormSettings({ ...formSettings, account_number: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Urgent Surcharge (%)</label>
              <input type="number" value={formSettings.urgent_surcharge_pct} onChange={(e) => setFormSettings({ ...formSettings, urgent_surcharge_pct: Number(e.target.value) })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Location</label>
              <input type="text" value={formSettings.location} onChange={(e) => setFormSettings({ ...formSettings, location: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Receipt Footer Note</label>
            <input type="text" value={formSettings.receipt_footer} onChange={(e) => setFormSettings({ ...formSettings, receipt_footer: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </div>

          <div>
            <label className="block font-medium text-slate-700">Refund Policy Statement</label>
            <textarea rows={3} value={formSettings.refund_policy_text} onChange={(e) => setFormSettings({ ...formSettings, refund_policy_text: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </div>

          <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-800">
            <Save className="h-3.5 w-3.5" /> Save Settings
          </button>
        </form>
      )}

      {subTab === 'hours' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs">
            <div className="flex items-center justify-between pb-3">
              <h3 className="text-sm font-bold text-slate-900">Weekly Working Schedule</h3>
              <button type="button" onClick={saveHours} className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white hover:bg-emerald-800">
                Save Hours
              </button>
            </div>
            <div className="space-y-2.5">
              {hoursDraft.map((h, idx) => (
                <div key={h.day_of_week} className="grid grid-cols-4 items-center gap-2 border-b border-slate-100 pb-2">
                  <label className="flex items-center gap-2 font-medium text-slate-900">
                    <input
                      type="checkbox"
                      checked={Boolean(h.is_open)}
                      onChange={(e) =>
                        setHoursDraft((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, is_open: e.target.checked ? 1 : 0 } : x))
                        )
                      }
                    />
                    {h.day_name}
                  </label>
                  <input
                    type="time"
                    value={h.open_time}
                    onChange={(e) =>
                      setHoursDraft((prev) => prev.map((x, i) => (i === idx ? { ...x, open_time: e.target.value } : x)))
                    }
                    className="rounded border border-slate-300 px-2 py-1 font-mono"
                  />
                  <input
                    type="time"
                    value={h.close_time}
                    onChange={(e) =>
                      setHoursDraft((prev) => prev.map((x, i) => (i === idx ? { ...x, close_time: e.target.value } : x)))
                    }
                    className="rounded border border-slate-300 px-2 py-1 font-mono"
                  />
                  <input
                    type="text"
                    placeholder="Lunch e.g. 13:00"
                    value={h.lunch_start || ''}
                    onChange={(e) =>
                      setHoursDraft((prev) => prev.map((x, i) => (i === idx ? { ...x, lunch_start: e.target.value || null } : x)))
                    }
                    className="rounded border border-slate-300 px-2 py-1 font-mono"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Holidays & Emergency Closures</h3>
            <form onSubmit={addHoliday} className="mt-3 grid grid-cols-3 gap-2">
              <input type="date" required value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)} className="rounded border border-slate-300 px-2.5 py-1.5 font-mono" />
              <input type="text" required value={holidayTitle} onChange={(e) => setHolidayTitle(e.target.value)} placeholder="Holiday / Closure Title" className="rounded border border-slate-300 px-2.5 py-1.5" />
              <select value={holidayType} onChange={(e) => setHolidayType(e.target.value as any)} className="rounded border border-slate-300 px-2 py-1.5">
                <option value="holiday">Public Holiday</option>
                <option value="emergency_closure">Emergency Closure</option>
                <option value="special_open">Special Working Day</option>
              </select>
              <button type="submit" className="col-span-3 rounded-lg bg-slate-900 py-2 font-semibold text-white hover:bg-slate-800">
                Add Calendar Exception
              </button>
            </form>

            <div className="mt-4 space-y-2">
              {holidays.map((hol) => (
                <div key={hol.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{hol.date}</span> · {hol.title}{' '}
                    <span className="text-slate-500">({hol.type})</span>
                  </div>
                  <button type="button" onClick={() => removeHoliday(hol.id)} className="text-red-600 hover:text-red-800">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'services' && (
        <div className="space-y-4">
          <form onSubmit={addService} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-5 text-xs sm:grid-cols-6">
            <input type="text" required value={svcName} onChange={(e) => setSvcName(e.target.value)} placeholder="New Service Name" className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2" />
            <select value={svcCat} onChange={(e) => setSvcCat(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-2">
              <option>Document & Office Services</option>
              <option>Government & Online Application Services</option>
              <option>Internet & Cyber Café Services</option>
              <option>Graphic Design & Creative Services</option>
              <option>Academic & Educational Services</option>
              <option>Business & Professional Services</option>
            </select>
            <input type="number" required value={svcMin} onChange={(e) => setSvcMin(e.target.value)} placeholder="Min KES" className="rounded-lg border border-slate-300 px-2.5 py-2 font-mono" />
            <input type="number" required value={svcMax} onChange={(e) => setSvcMax(e.target.value)} placeholder="Max KES" className="rounded-lg border border-slate-300 px-2.5 py-2 font-mono" />
            <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white hover:bg-emerald-800">
              <Plus className="h-3.5 w-3.5" /> Add Service
            </button>
            <input type="text" value={svcDesc} onChange={(e) => setSvcDesc(e.target.value)} placeholder="Service description" className="sm:col-span-3 rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" required value={svcDefault} onChange={(e) => setSvcDefault(e.target.value)} placeholder="Default KES" className="rounded-lg border border-slate-300 px-2.5 py-2 font-mono" />
            <select value={svcMethod} onChange={(e) => setSvcMethod(e.target.value)} className="sm:col-span-2 rounded-lg border border-slate-300 px-2.5 py-2">
              <option value="per_task">per task</option>
              <option value="per_page">per page</option>
              <option value="per_hour">per hour</option>
              <option value="per_15min">per 15 min</option>
              <option value="per_item">per item</option>
              <option value="fixed">fixed</option>
            </select>
          </form>

          <div className="max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Service</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5 text-right">Range</th>
                  <th className="px-4 py-2.5 text-right">Default</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {services.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{s.name}</td>
                    <td className="px-4 py-2.5 text-slate-500">{s.category}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{formatKes(s.price_min)}–{formatKes(s.price_max)}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700">{formatKes(s.price_default)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'users' && (
        <div className="space-y-4">
          <form onSubmit={addUser} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-5 text-xs sm:grid-cols-6">
            <input type="text" required value={uName} onChange={(e) => setUName(e.target.value)} placeholder="Staff Full Name" className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="tel" required value={uPhone} onChange={(e) => setUPhone(e.target.value)} placeholder="Phone" className="rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            <input type="email" required value={uEmail} onChange={(e) => setUEmail(e.target.value)} placeholder="Email" className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="password" required minLength={6} value={uPass} onChange={(e) => setUPass(e.target.value)} placeholder="Password" className="rounded-lg border border-slate-300 px-3 py-2" />
            <select value={uRole} onChange={(e) => setURole(e.target.value as any)} className="rounded-lg border border-slate-300 px-2.5 py-2">
              <option value="staff">Staff</option>
              <option value="manager">Manager</option>
              <option value="admin">Administrator</option>
            </select>
            <button type="submit" className="rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-800">
              Create User
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email & Phone</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">{u.full_name}</td>
                    <td className="px-4 py-3">{u.email} · <span className="font-mono">{u.phone}</span></td>
                    <td className="px-4 py-3 font-mono font-semibold uppercase text-slate-700">{u.role}</td>
                    <td className="px-4 py-3 font-semibold text-emerald-700">{u.status || 'active'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'audit' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{formatDateTime(l.created_at)}</td>
                  <td className="px-4 py-2.5">{l.actor_email}</td>
                  <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{l.action}</td>
                  <td className="px-4 py-2.5 font-mono">{l.entity_type} #{l.entity_id}</td>
                  <td className="px-4 py-2.5 text-slate-600">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
