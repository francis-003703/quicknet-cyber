import React, { useMemo, useState } from 'react';
import { Plus, ArrowRightCircle, Phone, Mail } from 'lucide-react';
import { Lead, LeadStage, ServiceItem, User } from '../../types';
import { apiFetch, formatKes } from '../../utils/api';

interface Props {
  leads: Lead[];
  services: ServiceItem[];
  staffUsers: User[];
  token: string;
  onRefresh: () => void;
}

const STAGES: LeadStage[] = ['New Lead', 'Contacted', 'Quotation Sent', 'Negotiation', 'Won', 'Lost'];

export const LeadsCrmView: React.FC<Props> = ({ leads, services, staffUsers, token, onRefresh }) => {
  const [stageFilter, setStageFilter] = useState<'All' | LeadStage>('All');
  const [showAdd, setShowAdd] = useState(false);

  const [clientName, setClientName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [serviceId, setServiceId] = useState<number>(services[0]?.id || 1);
  const [projectTitle, setProjectTitle] = useState('');
  const [source, setSource] = useState('Phone 0106128242');
  const [estimatedValue, setEstimatedValue] = useState('1500');
  const [followUpDate, setFollowUpDate] = useState('');
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');

  const filtered = useMemo(
    () => (stageFilter === 'All' ? leads : leads.filter((l) => l.stage === stageFilter)),
    [leads, stageFilter]
  );

  const pipelineTotal = useMemo(
    () => leads.filter((l) => l.stage !== 'Lost').reduce((s, l) => s + Number(l.estimated_value || 0), 0),
    [leads]
  );

  async function handleAddLead(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    try {
      await apiFetch(
        '/api/leads',
        {
          method: 'POST',
          body: JSON.stringify({
            client_name: clientName,
            phone,
            email,
            company,
            service_id: serviceId,
            project_title: projectTitle,
            source,
            estimated_value: Number(estimatedValue) || 0,
            follow_up_date: followUpDate || null,
            notes,
          }),
        },
        token
      );
      setShowAdd(false);
      setClientName('');
      setPhone('');
      setEmail('');
      setCompany('');
      setProjectTitle('');
      setNotes('');
      onRefresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  async function updateStage(id: number, stage: LeadStage) {
    await apiFetch(`/api/leads/${id}`, { method: 'PATCH', body: JSON.stringify({ stage }) }, token);
    onRefresh();
  }

  async function assignStaff(id: number, staffId: number | null) {
    await apiFetch(`/api/leads/${id}`, { method: 'PATCH', body: JSON.stringify({ assigned_staff_id: staffId }) }, token);
    onRefresh();
  }

  async function convertToProject(id: number) {
    setErr('');
    try {
      await apiFetch(`/api/leads/${id}/convert`, { method: 'POST' }, token);
      onRefresh();
    } catch (e: any) {
      setErr(e.message);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Client Project & Lead Tracking CRM</h2>
          <p className="text-xs text-slate-500">
            Track inbound leads from 0106128242, quicknetdigitalservices@gmail.com, walk-ins, and website enquiries through to active projects.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Client Lead
        </button>
      </div>

      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">{err}</div>
      )}

      {/* Pipeline Summary */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total Active Leads</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {leads.filter((l) => l.stage !== 'Lost' && l.stage !== 'Won').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Pipeline Value</div>
          <div className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {formatKes(pipelineTotal)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Converted Projects</div>
          <div className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {leads.filter((l) => l.stage === 'Won').length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Quotation / Negotiation</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {leads.filter((l) => ['Quotation Sent', 'Negotiation'].includes(l.stage)).length}
          </div>
        </div>
      </div>

      {/* Stage Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-lg bg-slate-100 p-1.5">
        {(['All', ...STAGES] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStageFilter(st)}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              stageFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Leads Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Lead</th>
              <th className="px-4 py-3 font-medium">Client & Contact</th>
              <th className="px-4 py-3 font-medium">Project / Service</th>
              <th className="px-4 py-3 font-medium">Source & Follow-Up</th>
              <th className="px-4 py-3 text-right font-medium">Est. Value</th>
              <th className="px-4 py-3 font-medium">Stage</th>
              <th className="px-4 py-3 font-medium">Owner</th>
              <th className="px-4 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((lead) => (
              <tr key={lead.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 font-mono font-semibold text-slate-900">{lead.lead_code}</td>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{lead.client_name}</div>
                  <div className="text-slate-500">{lead.company || 'Individual'}</div>
                  <div className="mt-0.5 flex flex-wrap gap-2 font-mono text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{lead.phone}</span>
                    {lead.email && <span className="inline-flex items-center gap-1"><Mail className="h-3 w-3" />{lead.email}</span>}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{lead.project_title}</div>
                  <div className="text-slate-500">{lead.service_name}</div>
                  {lead.notes && <div className="mt-0.5 max-w-xs truncate text-slate-500">{lead.notes}</div>}
                </td>
                <td className="px-4 py-3">
                  <div className="text-slate-700">{lead.source}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {lead.follow_up_date ? `Follow-up: ${lead.follow_up_date}` : 'No date set'}
                  </div>
                </td>
                <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                  {formatKes(lead.estimated_value)}
                </td>
                <td className="px-4 py-3">
                  <select
                    value={lead.stage}
                    onChange={(e) => updateStage(lead.id, e.target.value as LeadStage)}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium"
                  >
                    {STAGES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  <select
                    value={lead.assigned_staff_id || ''}
                    onChange={(e) => assignStaff(lead.id, e.target.value ? Number(e.target.value) : null)}
                    className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs"
                  >
                    <option value="">Unassigned</option>
                    {staffUsers.map((st) => (
                      <option key={st.id} value={st.id}>{st.full_name}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3 text-right">
                  {lead.converted_task_id ? (
                    <span className="font-semibold text-emerald-700">Project Active</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => convertToProject(lead.id)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
                    >
                      <ArrowRightCircle className="h-3.5 w-3.5" />
                      Convert to Project
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Log New Client Lead</h3>
            <form onSubmit={handleAddLead} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Client Name</label>
                  <input type="text" required value={clientName} onChange={(e) => setClientName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Phone</label>
                  <input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Email</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Company</label>
                  <input type="text" value={company} onChange={(e) => setCompany(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Project Title</label>
                <input type="text" required value={projectTitle} onChange={(e) => setProjectTitle(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Service</label>
                  <select value={serviceId} onChange={(e) => setServiceId(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                    {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Est. Value (KES)</label>
                  <input type="number" value={estimatedValue} onChange={(e) => setEstimatedValue(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Source</label>
                  <select value={source} onChange={(e) => setSource(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs">
                    <option value="Phone 0106128242">Phone 0106128242</option>
                    <option value="Email">Email (quicknetdigitalservices@gmail.com)</option>
                    <option value="Walk-in">Walk-in</option>
                    <option value="Website">Website</option>
                    <option value="Referral">Referral</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Follow-up Date</label>
                <input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Notes</label>
                <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium">Cancel</button>
                <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800">Save Lead</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
