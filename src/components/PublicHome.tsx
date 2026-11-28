import React, { useMemo, useState } from 'react';
import {
  Search,
  Clock,
  Smartphone,
  FileCheck2,
  ArrowRight,
  Calculator,
  CheckCircle2,
  AlertCircle,
  Download,
  Phone,
  Mail,
  MessageCircle,
  LogOut,
} from 'lucide-react';
import { BusinessSettings, Holiday, Receipt, ServiceItem, Task, User, WorkingHour } from '../types';
import { apiFetch, formatDateTime, formatDurationMinutes, formatKes, pricingMethodLabel } from '../utils/api';
import { downloadReceiptPdf } from '../utils/pdf';

interface Props {
  settings: BusinessSettings;
  workingHours: WorkingHour[];
  holidays: Holiday[];
  services: ServiceItem[];
  isOpenNow: boolean;
  user: User | null;
  token: string | null;
  needsAdminSetup: boolean;
  onOpenAuth: (tab?: 'login' | 'register' | 'claim') => void;
  onEnterWorkspace: () => void;
  onLogout: () => void;
  onOpenPaymentModal: (task: Task) => void;
}

export const PublicHome: React.FC<Props> = ({
  settings,
  workingHours,
  services,
  isOpenNow,
  user,
  token,
  needsAdminSetup,
  onOpenAuth,
  onEnterWorkspace,
  onLogout,
  onOpenPaymentModal,
}) => {
  const whatsappUrl = settings.whatsapp_url || 'https://wa.me/254106128242';
  const categories = useMemo(() => {
    const set = Array.from(new Set(services.map((s) => s.category)));
    return ['All Services', ...set];
  }, [services]);

  const [selectedCategory, setSelectedCategory] = useState('All Services');
  const [searchQuery, setSearchQuery] = useState('');

  // Calculator & Quick Service Request state
  const [calcServiceId, setCalcServiceId] = useState<number>(services[0]?.id || 1);
  const [calcQty, setCalcQty] = useState<number>(1);
  const [calcUrgent, setCalcUrgent] = useState<boolean>(false);
  const [calcResult, setCalcResult] = useState<any>(null);
  const [reqName, setReqName] = useState(user?.full_name || '');
  const [reqPhone, setReqPhone] = useState(user?.phone || '');
  const [reqEmail, setReqEmail] = useState(user?.email || '');
  const [reqInstructions, setReqInstructions] = useState('');
  const [requestQuote, setRequestQuote] = useState(false);
  const [createdTask, setCreatedTask] = useState<Task | null>(null);
  const [reqError, setReqError] = useState('');
  const [reqLoading, setReqLoading] = useState(false);

  // Public Task & Receipt Lookup
  const [trackCode, setTrackCode] = useState('');
  const [trackResult, setTrackResult] = useState<any>(null);
  const [trackError, setTrackError] = useState('');
  const [receiptQuery, setReceiptQuery] = useState('');
  const [receiptResult, setReceiptResult] = useState<Receipt | null>(null);
  const [receiptError, setReceiptError] = useState('');

  // Project & Lead Enquiry Form
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadCompany, setLeadCompany] = useState('');
  const [leadTitle, setLeadTitle] = useState('');
  const [leadBudget, setLeadBudget] = useState('');
  const [leadNotes, setLeadNotes] = useState('');
  const [leadSubmitted, setLeadSubmitted] = useState<string | null>(null);
  const [leadError, setLeadError] = useState('');

  const filteredServices = useMemo(() => {
    return services.filter((s) => {
      const catOk = selectedCategory === 'All Services' || s.category === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const qOk =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [services, selectedCategory, searchQuery]);

  const activeCalcService = useMemo(
    () => services.find((s) => s.id === calcServiceId) || services[0],
    [services, calcServiceId]
  );

  async function runPriceCalculation(svcId = calcServiceId, qty = calcQty, urgent = calcUrgent) {
    try {
      const res = await apiFetch('/api/public/calculate-price', {
        method: 'POST',
        body: JSON.stringify({ service_id: svcId, quantity: qty, is_urgent: urgent }),
      });
      setCalcResult(res);
    } catch {
      // ignore
    }
  }

  function handleSelectServiceForOrder(svc: ServiceItem) {
    setCalcServiceId(svc.id);
    setCalcQty(1);
    runPriceCalculation(svc.id, 1, calcUrgent);
    document.getElementById('calculator')?.scrollIntoView({ behavior: 'smooth' });
  }

  async function handleSubmitServiceRequest(e: React.FormEvent) {
    e.preventDefault();
    setReqError('');
    setReqLoading(true);
    try {
      const res = await apiFetch<{ task: Task }>(
        '/api/public/walkin-request',
        {
          method: 'POST',
          body: JSON.stringify({
            customer_name: reqName || user?.full_name,
            customer_phone: reqPhone || user?.phone,
            customer_email: reqEmail || user?.email || '',
            service_id: calcServiceId,
            quantity: calcQty,
            is_urgent: calcUrgent,
            customer_instructions: reqInstructions,
            request_quote: requestQuote,
          }),
        },
        token
      );
      setCreatedTask(res.task);
    } catch (err: any) {
      setReqError(err.message);
    } finally {
      setReqLoading(false);
    }
  }

  async function handleTrackTask(e: React.FormEvent) {
    e.preventDefault();
    setTrackError('');
    setTrackResult(null);
    try {
      const res = await apiFetch(`/api/public/track-task?taskNumber=${encodeURIComponent(trackCode)}`);
      setTrackResult(res);
    } catch (err: any) {
      setTrackError(err.message);
    }
  }

  async function handleLookupReceipt(e: React.FormEvent) {
    e.preventDefault();
    setReceiptError('');
    setReceiptResult(null);
    try {
      const res = await apiFetch<{ receipt: Receipt }>(
        `/api/public/receipt-lookup?query=${encodeURIComponent(receiptQuery)}`,
        {},
        token
      );
      setReceiptResult(res.receipt);
    } catch (err: any) {
      setReceiptError(err.message);
    }
  }

  async function handleLeadSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLeadError('');
    try {
      const res = await apiFetch<{ lead: { lead_code: string } }>('/api/public/leads', {
        method: 'POST',
        body: JSON.stringify({
          client_name: leadName,
          phone: leadPhone,
          email: leadEmail,
          company: leadCompany,
          project_title: leadTitle,
          estimated_value: Number(leadBudget) || 0,
          notes: leadNotes,
        }),
      });
      setLeadSubmitted(res.lead.lead_code);
      setLeadName('');
      setLeadPhone('');
      setLeadEmail('');
      setLeadCompany('');
      setLeadTitle('');
      setLeadBudget('');
      setLeadNotes('');
    } catch (err: any) {
      setLeadError(err.message);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
          <a href="#top" className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            QuickNet Cyber
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#services" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Services
            </a>
            <a href="#calculator" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Calculator
            </a>
            <a href="#track" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Track Task
            </a>
            <a href="#projects" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Project Leads
            </a>
            <a href="#refund-policy" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Refund Policy
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={onEnterWorkspace}
                  className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
                >
                  Open Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Log Out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth(needsAdminSetup ? 'claim' : 'login')}
                className="whitespace-nowrap shrink-0 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
              >
                {needsAdminSetup ? 'Admin & Client Portal' : 'Client & Staff Portal'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Hero Split */}
      <section id="top" className="mx-auto max-w-7xl px-6 pt-12 pb-10">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <div className="text-xs font-medium text-slate-500">
                {settings.business_name} · {settings.location} · {settings.tagline}
              </div>
              <h1
                className="mt-4 font-bold tracking-tight text-slate-900"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', lineHeight: 1.08, textWrap: 'balance' }}
              >
                Complete Cyber Café, Digital Services & Client Project Delivery
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
                From high-speed printing, KRA & HELB portal guidance, and corporate branding to structured client project management, real-time M-PESA PayBill verification, and instant PDF receipts.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-5">
                <a
                  href="#calculator"
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
                >
                  Submit Service Request
                  <ArrowRight className="h-4 w-4" />
                </a>
                <a
                  href="#services"
                  className="text-sm font-semibold text-slate-700 underline-offset-4 hover:text-slate-900 hover:underline"
                >
                  Browse Full Price List
                </a>
              </div>
            </div>

            <div className="mt-10 border-t border-slate-200 pt-5 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-6">
                <span className="inline-flex items-center gap-1.5 font-mono font-medium text-slate-900">
                  <Phone className="h-3.5 w-3.5 text-emerald-700" />
                  {settings.phone}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
                  <Mail className="h-3.5 w-3.5 text-emerald-700" />
                  {settings.email}
                </span>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:underline"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp Admin
                </a>
                <span className="font-mono">
                  PayBill {settings.paybill_number} · Acc {settings.account_number}
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[320px] overflow-hidden rounded-xl border border-slate-200 bg-slate-200">
              <img
                src="/src/assets/images/hero_cyber_workspace_1795881956516.jpg"
                alt="QuickNet Cyber Digital Services Nairobi Studio Workspace"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Operational Strip Below Hero */}
        <div className="mt-10 grid grid-cols-1 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">
              Working Hours · {isOpenNow ? 'Open Now' : 'Currently Closed'}
            </div>
            <div className="mt-1.5 text-sm font-semibold text-slate-900 tabular-nums">
              Mon–Sat: 8:00 AM–8:00 PM
            </div>
            <div className="text-xs text-slate-600 tabular-nums">Sunday: 9:00 AM–5:00 PM</div>
          </div>

          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">M-PESA PayBill Details</div>
            <div className="mt-1.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
              PayBill: {settings.paybill_number}
            </div>
            <div className="font-mono text-xs text-slate-600 tabular-nums">
              Account: {settings.account_number}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">Direct Desk & Leads</div>
            <div className="mt-1.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {settings.phone}
            </div>
            <div className="truncate text-xs text-slate-600">{settings.email}</div>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline"
            >
              <MessageCircle className="h-3 w-3" />
              Chat Admin on WhatsApp
            </a>
          </div>

          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">Refund Policy Standard</div>
            <div className="mt-1.5 text-sm font-semibold text-slate-900 tabular-nums">
              90% Net (10% Fee)
            </div>
            <div className="text-xs text-slate-600">24h processing + up to 12h deposit</div>
          </div>
        </div>
      </section>

      {/* Featured Capabilities Visual Pair */}
      <section className="mx-auto max-w-7xl px-6 py-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-5">
            <div className="sm:col-span-2">
              <img
                src="/src/assets/images/service_office_docs_1795881956790.jpg"
                alt="Document preparation, printing, binding and corporate proposals"
                referrerPolicy="no-referrer"
                className="h-full min-h-[180px] w-full object-cover"
              />
            </div>
            <div className="flex flex-col justify-center p-6 sm:col-span-3">
              <div className="text-xs font-medium text-slate-500">01. Office, Academic & Business Docs</div>
              <h3 className="mt-1.5 text-lg font-bold text-slate-900">
                CVs, Proposals, Printing & Tender Profiles
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                ATS-ready CV writing, corporate proposal formatting, spiral binding, lamination, and bulk scanning with working-hours turnaround tracking.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-5">
            <div className="sm:col-span-2">
              <img
                src="/src/assets/images/service_creative_design_1795881956548.jpg"
                alt="Graphic design, posters, logos and business cards"
                referrerPolicy="no-referrer"
                className="h-full min-h-[180px] w-full object-cover"
              />
            </div>
            <div className="flex flex-col justify-center p-6 sm:col-span-3">
              <div className="text-xs font-medium text-slate-500">02. Creative Studio & Portal Assistance</div>
              <h3 className="mt-1.5 text-lg font-bold text-slate-900">
                Brand Design, KRA / eTIMS & HELB Guidance
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Logos, posters, business cards, and guided online portal navigation. Government statutory charges are always itemized separately from QuickNet fees.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Complete Digital Services Catalogue */}
      <section id="services" className="mx-auto max-w-7xl px-6 py-12">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-end">
          <div>
            <div className="text-xs font-medium text-slate-500">03. Complete Service Catalogue & Price List</div>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              Transparent KES Pricing Across 6 Service Divisions
            </h2>
          </div>
          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search KRA, CV, printing, logo..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm focus:border-emerald-600 focus:outline-hidden"
            />
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="mt-5 flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100 p-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                selectedCategory === cat
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {selectedCategory === 'Government & Online Application Services' && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <strong>Notice:</strong> QuickNet Cyber Digital Services is an independent digital solutions provider and is not an official government portal. Any statutory government charges are always displayed and settled separately from QuickNet service assistance charges.
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredServices.map((svc) => (
            <div
              key={svc.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300"
            >
              <div>
                <div className="text-xs text-slate-500">
                  {svc.category} · {formatDurationMinutes(svc.est_min_minutes)}–{formatDurationMinutes(svc.est_max_minutes)}
                </div>
                <h3 className="mt-1.5 text-base font-bold text-slate-900">{svc.name}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{svc.description}</p>
                {svc.required_documents && (
                  <p className="mt-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">Required:</span> {svc.required_documents}
                  </p>
                )}
                {svc.govt_fee_note && (
                  <p className="mt-1.5 text-xs text-amber-800">{svc.govt_fee_note}</p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5">
                <div>
                  <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {formatKes(svc.price_min)} – {formatKes(svc.price_max)}
                  </div>
                  <div className="text-[11px] text-slate-500">{pricingMethodLabel(svc.pricing_method)}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectServiceForOrder(svc)}
                  className="whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-emerald-700 hover:border-emerald-700 hover:text-white transition-colors"
                >
                  Calculate / Order
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Price & Working-Hours Calculator + Instant Service Request */}
      <section id="calculator" className="border-y border-slate-200 bg-white py-12">
        <div className="mx-auto max-w-7xl px-6">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            {/* Calculator Left */}
            <div className="lg:col-span-5">
              <div className="text-xs font-medium text-slate-500">04. Interactive Price & Working-Hours Estimator</div>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                Calculate Cost & Turnaround Time
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Completion periods automatically respect QuickNet opening hours, Sundays, and public holidays. Submissions after closing time begin at the next opening hour.
              </p>

              <div className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-5">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Select Service</label>
                  <select
                    value={calcServiceId}
                    onChange={(e) => {
                      const nextId = Number(e.target.value);
                      setCalcServiceId(nextId);
                      runPriceCalculation(nextId, calcQty, calcUrgent);
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({formatKes(s.price_min)}–{formatKes(s.price_max)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Quantity / Pages / Units
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={calcQty}
                      onChange={(e) => {
                        const q = Math.max(1, Number(e.target.value) || 1);
                        setCalcQty(q);
                        runPriceCalculation(calcServiceId, q, calcUrgent);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800">
                      <input
                        type="checkbox"
                        checked={calcUrgent}
                        onChange={(e) => {
                          setCalcUrgent(e.target.checked);
                          runPriceCalculation(calcServiceId, calcQty, e.target.checked);
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-emerald-700"
                      />
                      Urgent Priority (+{settings.urgent_surcharge_pct}%)
                    </label>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => runPriceCalculation()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  <Calculator className="h-4 w-4" />
                  Calculate Estimate
                </button>

                {calcResult && (
                  <div className="space-y-2 border-t border-slate-200 pt-4 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Standard Price Range</span>
                      <span className="font-mono font-medium text-slate-900">
                        {formatKes(calcResult.minEst)} – {formatKes(calcResult.maxEst)}
                      </span>
                    </div>
                    {calcResult.urgentFee > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-600">Urgent Surcharge</span>
                        <span className="font-mono font-medium text-amber-700">
                          +{formatKes(calcResult.urgentFee)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-bold text-slate-900">
                      <span>Estimated Total</span>
                      <span className="font-mono text-emerald-700">
                        {formatKes(calcResult.estimatedTotal)}
                      </span>
                    </div>
                    <div className="mt-2 rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-600">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <Clock className="h-3.5 w-3.5 text-emerald-700" />
                        Working-Hours Delivery Schedule
                      </div>
                      <div className="mt-1">Work Starts: {formatDateTime(calcResult.schedule.workStartAt)}</div>
                      <div>Est. Completion: {formatDateTime(calcResult.schedule.estimatedCompletionAt)}</div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Quick Service / Walk-in Order Submission Right */}
            <div className="lg:col-span-7">
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <h3 className="text-lg font-bold text-slate-900">
                  Submit Service Request or Request Custom Quotation
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Walk-in and express orders work immediately without requiring an online account. Selected service:{' '}
                  <strong className="text-slate-800">{activeCalcService?.name}</strong>.
                </p>

                {createdTask ? (
                  <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-5">
                    <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                      <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                      Task Created: <span className="font-mono">{createdTask.task_number}</span>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-3 text-xs text-slate-700 sm:grid-cols-3">
                      <div>
                        <span className="text-slate-500">Order No:</span>{' '}
                        <strong className="font-mono">{createdTask.order_number}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Status:</span>{' '}
                        <strong>{createdTask.status}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Total:</span>{' '}
                        <strong className="font-mono">
                          {createdTask.total_amount > 0 ? formatKes(createdTask.total_amount) : 'Pending Quote'}
                        </strong>
                      </div>
                      {createdTask.total_amount > 0 && (
                        <div>
                          <span className="text-slate-500">Mandatory 50% Deposit:</span>{' '}
                          <strong className="font-mono text-amber-800">
                            {formatKes(createdTask.deposit_required || Math.round(createdTask.total_amount * 0.5))}
                          </strong>
                        </div>
                      )}
                    </div>
                    <div className="mt-2 text-xs text-slate-600">
                      Estimated Completion: {formatDateTime(createdTask.estimated_completion_at)}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-3">
                      {createdTask.total_amount > 0 && (
                        <button
                          type="button"
                          onClick={() => onOpenPaymentModal(createdTask)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          <Smartphone className="h-3.5 w-3.5" />
                          Pay via M-PESA PayBill ({settings.paybill_number})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setCreatedTask(null)}
                        className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Submit Another Request
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitServiceRequest} className="mt-5 space-y-4">
                    {reqError && (
                      <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{reqError}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700">Customer Name</label>
                        <input
                          type="text"
                          required
                          value={reqName}
                          onChange={(e) => setReqName(e.target.value)}
                          placeholder="Full Name"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700">Phone Number</label>
                        <input
                          type="tel"
                          required
                          value={reqPhone}
                          onChange={(e) => setReqPhone(e.target.value)}
                          placeholder="0712345678"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700">Email (Optional)</label>
                        <input
                          type="email"
                          value={reqEmail}
                          onChange={(e) => setReqEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Task Instructions / Details
                      </label>
                      <textarea
                        rows={3}
                        value={reqInstructions}
                        onChange={(e) => setReqInstructions(e.target.value)}
                        placeholder="Describe pages, colors, deadline expectations, or specific portal details..."
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={requestQuote}
                          onChange={(e) => setRequestQuote(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        Submit for custom Administrator quotation first (for variable-scope projects)
                      </label>

                      <button
                        type="submit"
                        disabled={reqLoading}
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        {reqLoading ? 'Creating Task...' : 'Generate Task & Payment Order'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Public Task Tracker & Verified Receipt Lookup */}
      <section id="track" className="mx-auto max-w-7xl px-6 py-12">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="text-xs font-medium text-slate-500">05. Live Task Status Tracker</div>
            <h3 className="mt-1 text-lg font-bold text-slate-900">Track Task or Order Progress</h3>
            <p className="mt-1 text-xs text-slate-500">
              Enter your Task Number (e.g. <span className="font-mono">QN-2026-00001</span>) or Order Number.
            </p>
            <form onSubmit={handleTrackTask} className="mt-4 flex gap-2">
              <input
                type="text"
                required
                value={trackCode}
                onChange={(e) => setTrackCode(e.target.value)}
                placeholder="QN-2026-00001"
                className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm uppercase"
              />
              <button
                type="submit"
                className="whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Track Task
              </button>
            </form>

            {trackError && <div className="mt-3 text-xs text-red-600">{trackError}</div>}
            {trackResult?.task && (
              <div className="mt-4 space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-slate-900">{trackResult.task.task_number}</span>
                  <span className="font-semibold text-emerald-700">{trackResult.task.status}</span>
                </div>
                <div className="font-medium text-slate-800">{trackResult.task.title}</div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${trackResult.task.progress_pct}%` }}
                  />
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Progress: {trackResult.task.progress_pct}%</span>
                  <span>Payment: {trackResult.task.payment_status}</span>
                </div>
                <div className="text-slate-600">
                  Est. Completion: {formatDateTime(trackResult.task.estimated_completion_at)}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="text-xs font-medium text-slate-500">06. Receipt Verification & PDF Download</div>
            <h3 className="mt-1 text-lg font-bold text-slate-900">Search Verified Receipts</h3>
            <p className="mt-1 text-xs text-slate-500">
              Search by Receipt Number (e.g. <span className="font-mono">RCP-2026-00001</span>) or M-PESA Code (e.g. <span className="font-mono">UAB9K7M2P1</span>).
            </p>
            <form onSubmit={handleLookupReceipt} className="mt-4 flex gap-2">
              <input
                type="text"
                required
                value={receiptQuery}
                onChange={(e) => setReceiptQuery(e.target.value)}
                placeholder="RCP-2026-00001 or UAB9K7M2P1"
                className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm uppercase"
              />
              <button
                type="submit"
                className="whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Find Receipt
              </button>
            </form>

            {receiptError && <div className="mt-3 text-xs text-red-600">{receiptError}</div>}
            {receiptResult && (
              <div className="mt-4 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-slate-900">{receiptResult.receipt_number}</span>
                  <span className="font-semibold text-emerald-700">{receiptResult.payment_status}</span>
                </div>
                <div className="text-slate-700">{receiptResult.service_description}</div>
                <div className="flex justify-between font-mono text-slate-700">
                  <span>Paid: {formatKes(receiptResult.amount_paid)}</span>
                  <span>Code: {receiptResult.mpesa_code || 'Cash'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => downloadReceiptPdf(receiptResult, settings)}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Official PDF Receipt
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Client Project Management & Lead Capture Section */}
      <section id="projects" className="border-t border-slate-200 bg-white py-12">
        <div className="mx-auto max-w-7xl px-6">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="text-xs font-medium text-slate-500">07. Client Project Management & Lead Intake</div>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
                Start a Managed Client Project
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                Need a corporate company profile, tender documentation package, multi-page thesis formatting, or complete brand identity? Submit your project brief here. Our project desk logs your lead immediately and follows up via <strong className="font-mono">{settings.phone}</strong> or <strong>{settings.email}</strong>.
              </p>
              <div className="mt-6 space-y-3 border-t border-slate-200 pt-5 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="h-4 w-4 text-emerald-700" />
                  <span>Structured milestone tracking & staff assignment</span>
                </div>
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-emerald-700" />
                  <span>Flexible deposit & balance M-PESA PayBill billing</span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-emerald-700" />
                  <span>Working-hours deadline guarantee & file delivery vault</span>
                </div>
              </div>
              <div className="mt-5">
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <MessageCircle className="h-4 w-4" />
                  Message Admin on WhatsApp ({settings.phone})
                </a>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-6">
                {leadSubmitted ? (
                  <div className="rounded-lg border border-emerald-200 bg-white p-5">
                    <div className="text-sm font-bold text-emerald-800">
                      Project Enquiry Logged: <span className="font-mono">{leadSubmitted}</span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600">
                      Your project brief is now in our Lead Tracking pipeline. Expect a quotation or discovery call from {settings.phone} ({settings.email}).
                    </p>
                    <button
                      type="button"
                      onClick={() => setLeadSubmitted(null)}
                      className="mt-4 rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Submit Another Project Brief
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleLeadSubmit} className="space-y-4">
                    {leadError && <div className="text-xs text-red-600">{leadError}</div>}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700">Your Full Name</label>
                        <input
                          type="text"
                          required
                          value={leadName}
                          onChange={(e) => setLeadName(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700">Phone Number</label>
                        <input
                          type="tel"
                          required
                          value={leadPhone}
                          onChange={(e) => setLeadPhone(e.target.value)}
                          placeholder="07..."
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700">Email Address</label>
                        <input
                          type="email"
                          value={leadEmail}
                          onChange={(e) => setLeadEmail(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700">Organization / Company</label>
                        <input
                          type="text"
                          value={leadCompany}
                          onChange={(e) => setLeadCompany(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-slate-700">Project Title</label>
                        <input
                          type="text"
                          required
                          value={leadTitle}
                          onChange={(e) => setLeadTitle(e.target.value)}
                          placeholder="e.g. Corporate Profile & Tender Pack"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700">Est. Budget (KES)</label>
                        <input
                          type="number"
                          value={leadBudget}
                          onChange={(e) => setLeadBudget(e.target.value)}
                          placeholder="2500"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700">Project Scope & Deadlines</label>
                      <textarea
                        rows={3}
                        value={leadNotes}
                        onChange={(e) => setLeadNotes(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Submit Project Lead
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* M-PESA PayBill & Mandatory Refund Policy Section */}
      <section id="refund-policy" className="mx-auto max-w-7xl px-6 py-12">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="text-xs font-medium text-slate-500">08. Payment Instructions</div>
            <h3 className="mt-1 text-lg font-bold text-slate-900">M-PESA PayBill Settlement</h3>
            <div className="mt-4 grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div>
                <div className="text-xs text-slate-500">PayBill Business No.</div>
                <div className="font-mono text-2xl font-bold text-slate-900">{settings.paybill_number}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Account Number</div>
                <div className="font-mono text-2xl font-bold text-slate-900">{settings.account_number}</div>
              </div>
            </div>
            <pre className="mt-4 whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-600">
              {settings.payment_instructions}
            </pre>
            <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">
              All M-PESA PayBill submissions are verified manually by our desk before an official receipt is issued.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="text-xs font-medium text-slate-500">09. Customer Protection</div>
            <h3 className="mt-1 text-lg font-bold text-slate-900">Official Refund Policy & Timeline</h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-700">{settings.refund_policy_text}</p>
            <div className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-200 pt-4 text-xs">
              <div>
                <div className="text-slate-500">Processing Fee</div>
                <div className="font-mono text-base font-bold text-slate-900">{settings.refund_fee_pct}%</div>
              </div>
              <div>
                <div className="text-slate-500">Stage 1: Process</div>
                <div className="font-mono text-base font-bold text-slate-900">Up to {settings.refund_processing_hours}h</div>
              </div>
              <div>
                <div className="text-slate-500">Stage 2: Deposit</div>
                <div className="font-mono text-base font-bold text-slate-900">+{settings.refund_deposit_hours}h (36h total)</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white py-8">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <div>
            <span className="font-semibold text-slate-900">{settings.business_name}</span> · {settings.location} · Reg: {settings.registration_no}
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <span className="font-mono">Tel: {settings.phone}</span>
            <span>{settings.email}</span>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-emerald-700 hover:underline"
            >
              WhatsApp Admin
            </a>
            <span>Working Hours: {workingHours.find((h) => h.day_of_week === 1)?.open_time || '08:00'}–{workingHours.find((h) => h.day_of_week === 1)?.close_time || '20:00'}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
