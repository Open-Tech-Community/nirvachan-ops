import React, { useState, useMemo } from 'react';
import {
  Building2,
  Receipt,
  ShieldCheck,
  PlusCircle,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  Download,
  LogOut,
  Globe,
  LayoutDashboard,
  MessageSquare,
  AlertTriangle,
  Search,
  Languages,
  DatabaseBackup,
  Send,
  XCircle,
  FileText,
  SlidersHorizontal,
  X,
  Printer,
} from 'lucide-react';
import { useCampaign } from '../context/CampaignContext';
import { formatNPR } from '../utils/bsDate';

export default function PlatformAdminScreen() {
  const {
    state,
    setLang,
    setPortalView,
    setPlatformSubTab,
    logout,
    createPlatformTenant,
    toggleTenantStatus,
    topUpTenantSms,
    markInvoicePaid,
    createPlatformInvoice,
    updateTenantPlan,
    updateTenantDetails,
    runTenantBackup,
    sendInvoiceReminder,
    voidInvoice,
    updatePlanDetails,
    notify,
  } = useCampaign();

  const lang = state.lang;
  const subTab = state.platformSubTab || 'customers';
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedTenantId, setSelectedTenantId] = useState(state.platformTenants[0]?.id || 'CMP-KTP-2084-01');
  const [showProvisionModal, setShowProvisionModal] = useState(false);

  // Invoice filters & modal
  const [invStatusFilter, setInvStatusFilter] = useState('ALL');
  const [invSearch, setInvSearch] = useState('');
  const [previewInvoice, setPreviewInvoice] = useState(null);
  const [payMethodChoice, setPayMethodChoice] = useState('ConnectIPS');

  // Provision new customer form
  const [campaignName, setCampaignName] = useState('');
  const [customerType, setCustomerType] = useState('Independent Candidate');
  const [localLevel, setLocalLevel] = useState('');
  const [levelTier, setLevelTier] = useState('municipality');
  const [province, setProvince] = useState('Bagmati');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [planId, setPlanId] = useState('municipality');

  // Create invoice form
  const [invTenantId, setInvTenantId] = useState(state.platformTenants[0]?.id || 'CMP-KTP-2084-01');
  const [invPeriod, setInvPeriod] = useState('2084 Jestha (May–Jun 2027)');
  const [invAmount, setInvAmount] = useState('14500');
  const [invMethod, setInvMethod] = useState('ConnectIPS');

  // Editable Plan state
  const [editingPlanId, setEditingPlanId] = useState(null);
  const [planFeeDraft, setPlanFeeDraft] = useState('');
  const [planVolDraft, setPlanVolDraft] = useState('');
  const [planSmsDraft, setPlanSmsDraft] = useState('');

  const billingMetrics = useMemo(() => {
    const activeCount = state.platformTenants.filter((tn) => tn.status === 'active').length;
    const suspendedCount = state.platformTenants.filter((tn) => tn.status === 'suspended').length;
    const mrr = state.platformTenants
      .filter((tn) => tn.status !== 'suspended')
      .reduce((s, tn) => s + tn.monthlyFeeNpr, 0);
    const collected = state.platformInvoices
      .filter((inv) => inv.status === 'paid')
      .reduce((s, inv) => s + inv.amountNpr, 0);
    const outstanding = state.platformInvoices
      .filter((inv) => inv.status === 'pending' || inv.status === 'overdue')
      .reduce((s, inv) => s + inv.amountNpr, 0);
    const overdueCount = state.platformInvoices.filter((inv) => inv.status === 'overdue').length;
    const totalVolunteers = state.platformTenants.reduce((s, tn) => s + tn.volunteersActive, 0);
    const totalSmsUsed = state.platformTenants.reduce((s, tn) => s + tn.smsUsed, 0);
    return { activeCount, suspendedCount, mrr, collected, outstanding, overdueCount, totalVolunteers, totalSmsUsed };
  }, [state.platformTenants, state.platformInvoices]);

  const filteredTenants = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return state.platformTenants.filter((tn) => {
      if (statusFilter !== 'ALL' && tn.status !== statusFilter) return false;
      if (!q) return true;
      return (
        tn.campaignName.toLowerCase().includes(q) ||
        tn.localLevel.toLowerCase().includes(q) ||
        tn.id.toLowerCase().includes(q) ||
        tn.contactName.toLowerCase().includes(q)
      );
    });
  }, [state.platformTenants, searchTerm, statusFilter]);

  const selectedTenant =
    state.platformTenants.find((tn) => tn.id === selectedTenantId) || state.platformTenants[0];

  const selectedTenantInvoices = useMemo(
    () => state.platformInvoices.filter((inv) => inv.tenantId === selectedTenant?.id),
    [state.platformInvoices, selectedTenant]
  );

  const filteredInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return state.platformInvoices.filter((inv) => {
      if (invStatusFilter !== 'ALL' && inv.status !== invStatusFilter) return false;
      if (!q) return true;
      return (
        inv.id.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.tenantId.toLowerCase().includes(q)
      );
    });
  }, [state.platformInvoices, invStatusFilter, invSearch]);

  const handleProvision = (e) => {
    e.preventDefault();
    if (!campaignName.trim() || !localLevel.trim() || !contactName.trim() || !contactEmail.trim()) return;
    createPlatformTenant({
      campaignName,
      customerType,
      localLevel,
      levelTier,
      province,
      contactName,
      contactEmail,
      planId,
    });
    setCampaignName('');
    setLocalLevel('');
    setContactName('');
    setContactEmail('');
    setShowProvisionModal(false);
  };

  const handleCreateInvoice = (e) => {
    e.preventDefault();
    const tn = state.platformTenants.find((x) => x.id === invTenantId);
    const plan = state.platformPlans.find((p) => p.id === tn?.planId);
    createPlatformInvoice({
      tenantId: invTenantId,
      planName: plan?.nameEn || 'Campaign Subscription',
      period: invPeriod,
      amountNpr: invAmount,
      method: invMethod,
    });
  };

  const handleExportBillingCsv = () => {
    const rows = [
      ['Invoice_ID', 'Tenant_ID', 'Customer', 'Plan', 'Period', 'Amount_NPR', 'Method', 'Status', 'Issued', 'Paid'],
      ...state.platformInvoices.map((inv) => [
        inv.id,
        inv.tenantId,
        inv.customerName,
        inv.planName,
        inv.period,
        inv.amountNpr,
        inv.method,
        inv.status,
        inv.issuedDate,
        inv.paidDate || '',
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nirvachanops_platform_billing_2084.csv';
    a.click();
    URL.revokeObjectURL(url);
    notify('Platform billing ledger CSV exported.', 'success');
  };

  return (
    <div className="min-h-screen bg-[#f5f5f2] text-[#14171a] flex flex-col">
      {/* Platform Header */}
      <header className="bg-[#162a45] text-white border-b border-[#0f1e33] sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-white/10 border border-white/15 text-[#f3d078] flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-semibold text-white">
                  NirvachanOps · Platform Operator Console
                </h1>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/10 text-[#f3d078]">
                  ROOT
                </span>
              </div>
              <p className="text-[11px] text-white/70">
                Signed in as {state.authUser?.nameEn} · Multi-tenant isolation & NPR billing
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowProvisionModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md btn-crimson text-white text-xs font-semibold cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              New Customer Tenant
            </button>
            <button
              type="button"
              onClick={() => setPortalView('private')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              Demo Campaign Workspace
            </button>
            <button
              type="button"
              onClick={() => setPortalView('public')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-medium cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              Public Site
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'ne' : 'en')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-xs cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5" />
              {lang === 'en' ? 'नेपाली' : 'EN'}
            </button>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#9e1b24] hover:bg-[#82141c] text-white text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Clean Underline Sub-Navigation */}
        <div className="bg-white text-[#14171a] border-b border-[#e5e5e0]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto">
            {[
              ['customers', 'Customer Campaigns (Tenants)'],
              ['billing', `Billing & Invoices (${billingMetrics.overdueCount} Overdue)`],
              ['plans', 'Subscription Plans & Quotas'],
              ['audit', 'Platform Audit & Gateway Health'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPlatformSubTab(id)}
                className={`px-3.5 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition cursor-pointer ${
                  subTab === id
                    ? 'border-[#9e1b24] text-[#111315]'
                    : 'border-transparent text-[#5b6168] hover:text-[#14171a]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="surface-card p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5b6168]">
              Active Campaign Tenants
            </p>
            <p className="text-2xl font-semibold text-[#111315] mt-1 tabular-nums">
              {billingMetrics.activeCount}{' '}
              <span className="text-xs font-normal text-[#5b6168]">
                / {state.platformTenants.length} total ({billingMetrics.suspendedCount} suspended)
              </span>
            </p>
            <p className="text-[11px] text-[#156f4b] mt-1">Isolated per-campaign schemas active</p>
          </div>

          <div className="surface-card p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5b6168]">
              Monthly Recurring Revenue
            </p>
            <p className="text-2xl font-semibold text-[#111315] mt-1 tabular-nums">
              {formatNPR(billingMetrics.mrr, lang)}
            </p>
            <p className="text-[11px] text-[#5b6168] mt-1">Active & trial municipal subscriptions</p>
          </div>

          <div className="surface-card p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5b6168]">
              Collected vs Receivable
            </p>
            <p className="text-2xl font-semibold text-[#156f4b] mt-1 tabular-nums">
              {formatNPR(billingMetrics.collected, lang)}
            </p>
            <p className="text-[11px] text-[#9e1b24] font-semibold mt-1">
              Pending / Overdue: {formatNPR(billingMetrics.outstanding, lang)}
            </p>
          </div>

          <div className="surface-card p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5b6168]">
              Platform Field & SMS Load
            </p>
            <p className="text-2xl font-semibold text-[#111315] mt-1 tabular-nums">
              {billingMetrics.totalVolunteers.toLocaleString()}{' '}
              <span className="text-xs font-normal text-[#5b6168]">volunteers</span>
            </p>
            <p className="text-[11px] text-[#5b6168] mt-1 tabular-nums">
              {billingMetrics.totalSmsUsed.toLocaleString()} SMS dispatched across tenants
            </p>
          </div>
        </div>

        {/* TAB 1: CUSTOMERS / TENANTS + LIVE TENANT INSPECTOR */}
        {subTab === 'customers' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Tenant Table (8 cols) */}
            <div className="lg:col-span-8 surface-card overflow-hidden">
              <div className="p-4 border-b border-[#eeeee9] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[#111315]">Customer Campaign Directory</h2>
                  <p className="text-xs text-[#5b6168]">
                    Select any customer row to inspect isolation, change plan, run backups, or manage quotas.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#7b8189] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Search campaign, city, ID..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-8 pr-3 py-1.5 text-xs border border-[#d6d6d0] rounded-md bg-[#fafaf8] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-[#d6d6d0] rounded-md bg-white"
                  >
                    <option value="ALL">All Status</option>
                    <option value="active">Active</option>
                    <option value="trial">Trial</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#fafaf8] text-[#5b6168] border-b border-[#e5e5e0]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Campaign & ID</th>
                      <th className="px-4 py-2.5 font-semibold">Local Level</th>
                      <th className="px-4 py-2.5 font-semibold">Plan & MRR</th>
                      <th className="px-4 py-2.5 font-semibold">Usage (Vol / SMS)</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eeeee9]">
                    {filteredTenants.map((tn) => {
                      const isSelected = selectedTenant?.id === tn.id;
                      const smsPct = tn.smsQuota > 0 ? Math.round((tn.smsUsed / tn.smsQuota) * 100) : 0;
                      return (
                        <tr
                          key={tn.id}
                          onClick={() => setSelectedTenantId(tn.id)}
                          className={`cursor-pointer transition ${
                            isSelected ? 'bg-[#f0f3f7]' : 'hover:bg-[#fafaf8]'
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#111315]">{tn.campaignName}</div>
                            <div className="text-[11px] font-mono text-[#5b6168]">
                              {tn.id} · {tn.contactName}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-[#14171a]">{tn.localLevel}</div>
                            <div className="text-[11px] text-[#5b6168]">{tn.province} · {tn.customerType}</div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-[#14171a] capitalize">
                              {tn.planId.replace('_', ' ')}
                            </div>
                            <div className="text-[11px] font-mono text-[#5b6168] tabular-nums">
                              {formatNPR(tn.monthlyFeeNpr, lang)}/mo
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[11px] tabular-nums">
                            <div>
                              Vol: <strong>{tn.volunteersActive}</strong>/{tn.volunteersMax}
                            </div>
                            <div className="text-[#5b6168]">
                              SMS: {tn.smsUsed.toLocaleString()}/{tn.smsQuota.toLocaleString()} ({smsPct}%)
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                                tn.status === 'active'
                                  ? 'bg-[#e8f3ec] text-[#14432d]'
                                  : tn.status === 'trial'
                                  ? 'bg-[#eef2f7] text-[#162a45]'
                                  : 'bg-[#fdf2f2] text-[#82141c]'
                              }`}
                            >
                              {tn.status}
                            </span>
                            <div
                              className={`text-[10px] font-semibold mt-0.5 uppercase ${
                                tn.billingStatus === 'paid'
                                  ? 'text-[#156f4b]'
                                  : tn.billingStatus === 'overdue'
                                  ? 'text-[#9e1b24]'
                                  : 'text-[#92400e]'
                              }`}
                            >
                              {tn.billingStatus}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tenant Inspector Drawer (4 cols) */}
            {selectedTenant && (
              <div className="lg:col-span-4 surface-card p-5 space-y-4 h-fit">
                <div className="border-b border-[#eeeee9] pb-3 flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[11px] font-semibold text-[#9e1b24]">
                      {selectedTenant.id}
                    </span>
                    <h3 className="text-sm font-semibold text-[#111315]">
                      {selectedTenant.campaignName}
                    </h3>
                    <p className="text-xs text-[#5b6168]">
                      {selectedTenant.contactName} · {selectedTenant.contactEmail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleTenantStatus(selectedTenant.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                      selectedTenant.status === 'suspended'
                        ? 'bg-[#e8f3ec] text-[#14432d] border border-[#cde3d5]'
                        : 'bg-[#fdf2f2] text-[#82141c] border border-[#f5c2c2]'
                    }`}
                  >
                    {selectedTenant.status === 'suspended' ? (
                      <>
                        <PlayCircle className="w-3.5 h-3.5" /> Reactivate
                      </>
                    ) : (
                      <>
                        <PauseCircle className="w-3.5 h-3.5" /> Suspend
                      </>
                    )}
                  </button>
                </div>

                {/* Isolation & Backup */}
                <div className="surface-subtle p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[#5b6168]">Isolation Schema</span>
                    <span className="font-mono text-[11px] text-[#156f4b] font-semibold">
                      {selectedTenant.isolationSchema}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#5b6168]">Last Verified Backup</span>
                    <span className="font-mono text-[11px] text-[#14171a]">{selectedTenant.lastBackup}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => runTenantBackup(selectedTenant.id)}
                    className="w-full mt-1 py-1.5 rounded bg-white hover:bg-[#f0f2f5] border border-[#d6d6d0] text-xs font-semibold text-[#162a45] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <DatabaseBackup className="w-3.5 h-3.5" />
                    Trigger Encrypted Backup & Restore Check
                  </button>
                </div>

                {/* Change Plan & Quotas */}
                <div className="space-y-2.5 text-xs pt-1">
                  <label className="block font-semibold text-[#2d3136]">
                    Subscription Plan & Seat Limit
                  </label>
                  <select
                    value={selectedTenant.planId}
                    onChange={(e) => updateTenantPlan(selectedTenant.id, e.target.value)}
                    className="w-full px-2.5 py-2 border border-[#d6d6d0] rounded-md bg-white font-medium"
                  >
                    {state.platformPlans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nameEn} — {formatNPR(p.monthlyNpr, lang)}/mo ({p.maxVolunteers} vol)
                      </option>
                    ))}
                  </select>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => topUpTenantSms(selectedTenant.id, 2000)}
                      className="py-1.5 px-2.5 rounded-md bg-[#fafaf8] hover:bg-[#eeeee9] border border-[#d6d6d0] font-semibold text-[#14171a] inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[#162a45]" /> +2,000 SMS
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateTenantDetails(selectedTenant.id, {
                          volunteersMax: selectedTenant.volunteersMax + 25,
                        })
                      }
                      className="py-1.5 px-2.5 rounded-md bg-[#fafaf8] hover:bg-[#eeeee9] border border-[#d6d6d0] font-semibold text-[#14171a] inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#162a45]" /> +25 Seats
                    </button>
                  </div>
                </div>

                {/* Tenant Invoices Snapshot */}
                <div className="pt-2 border-t border-[#eeeee9] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#111315]">
                      Tenant Invoices ({selectedTenantInvoices.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setInvTenantId(selectedTenant.id);
                        setInvAmount(String(selectedTenant.monthlyFeeNpr));
                        setPlatformSubTab('billing');
                      }}
                      className="text-[11px] font-semibold text-[#162a45] underline cursor-pointer"
                    >
                      Bill Now →
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {selectedTenantInvoices.map((inv) => (
                      <div
                        key={inv.id}
                        className="p-2 rounded bg-[#fafaf8] border border-[#eeeee9] text-[11px] flex items-center justify-between"
                      >
                        <div>
                          <span className="font-mono font-semibold text-[#162a45]">{inv.id}</span>
                          <span className="text-[#5b6168] ml-1.5">{inv.period}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold">{formatNPR(inv.amountNpr, lang)}</span>
                          <span
                            className={`uppercase text-[10px] font-bold ${
                              inv.status === 'paid'
                                ? 'text-[#156f4b]'
                                : inv.status === 'overdue'
                                ? 'text-[#9e1b24]'
                                : 'text-[#92400e]'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: BILLING & INVOICES */}
        {subTab === 'billing' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 surface-card overflow-hidden">
              <div className="p-4 border-b border-[#eeeee9] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#111315] flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-[#162a45]" />
                    Invoices & Collections (ConnectIPS / eSewa / Khalti)
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Filter invoice or customer..."
                    value={invSearch}
                    onChange={(e) => setInvSearch(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-[#d6d6d0] rounded-md bg-[#fafaf8]"
                  />
                  <select
                    value={invStatusFilter}
                    onChange={(e) => setInvStatusFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-[#d6d6d0] rounded-md bg-white"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                    <option value="overdue">Overdue</option>
                    <option value="void">Void</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleExportBillingCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md btn-primary text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Export CSV
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#fafaf8] text-[#5b6168] border-b border-[#e5e5e0]">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">Invoice #</th>
                      <th className="px-4 py-2.5 font-semibold">Customer & Period</th>
                      <th className="px-4 py-2.5 font-semibold">Method</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Amount</th>
                      <th className="px-4 py-2.5 font-semibold">Status</th>
                      <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eeeee9]">
                    {filteredInvoices.map((inv) => (
                      <tr
                        key={inv.id}
                        className={inv.status === 'overdue' ? 'bg-[#fdf6f6]' : 'hover:bg-[#fafaf8]'}
                      >
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            className="font-mono font-semibold text-[#162a45] underline cursor-pointer"
                          >
                            {inv.id}
                          </button>
                          <div className="text-[10px] text-[#5b6168]">Issued {inv.issuedDate}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#111315]">{inv.customerName}</div>
                          <div className="text-[11px] text-[#5b6168]">
                            {inv.planName} · {inv.period}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[#4a4f55]">{inv.method}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#111315]">
                          {formatNPR(inv.amountNpr, lang)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                              inv.status === 'paid'
                                ? 'bg-[#e8f3ec] text-[#14432d]'
                                : inv.status === 'overdue'
                                ? 'bg-[#fdf2f2] text-[#82141c]'
                                : inv.status === 'void'
                                ? 'bg-[#eeeee9] text-[#5b6168]'
                                : 'bg-[#fdf8ee] text-[#78490c]'
                            }`}
                          >
                            {inv.status === 'overdue' && <AlertTriangle className="w-3 h-3" />}
                            {inv.status}
                          </span>
                          {inv.lastRemindedAt && (
                            <div className="text-[10px] text-[#5b6168] mt-0.5">
                              Reminded {inv.lastRemindedAt}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {(inv.status === 'pending' || inv.status === 'overdue') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => markInvoicePaid(inv.id, payMethodChoice)}
                                  className="px-2 py-1 rounded bg-[#156f4b] hover:bg-[#115a3c] text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Mark Paid
                                </button>
                                <button
                                  type="button"
                                  onClick={() => sendInvoiceReminder(inv.id)}
                                  title="Send payment reminder"
                                  className="p-1 rounded bg-[#fafaf8] hover:bg-[#eeeee9] border border-[#d6d6d0] text-[#162a45] cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => voidInvoice(inv.id)}
                                  title="Void invoice"
                                  className="p-1 rounded bg-[#fafaf8] hover:bg-[#fdf2f2] border border-[#d6d6d0] text-[#9e1b24] cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {inv.status === 'paid' && (
                              <button
                                type="button"
                                onClick={() => setPreviewInvoice(inv)}
                                className="px-2 py-1 rounded bg-[#fafaf8] hover:bg-[#eeeee9] border border-[#d6d6d0] text-[11px] font-semibold text-[#162a45] cursor-pointer"
                              >
                                Receipt
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Issue Invoice + Settlement Gateway */}
            <div className="lg:col-span-4 space-y-4">
              <form onSubmit={handleCreateInvoice} className="surface-card p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[#111315]">Issue Subscription / Add-On Invoice</h3>
                <div>
                  <label className="block text-xs font-semibold text-[#2d3136] mb-1">Customer Tenant</label>
                  <select
                    value={invTenantId}
                    onChange={(e) => {
                      setInvTenantId(e.target.value);
                      const tn = state.platformTenants.find((tItem) => tItem.id === e.target.value);
                      if (tn) setInvAmount(String(tn.monthlyFeeNpr));
                    }}
                    className="w-full px-2.5 py-2 text-xs border border-[#d6d6d0] rounded-md bg-white"
                  >
                    {state.platformTenants.map((tn) => (
                      <option key={tn.id} value={tn.id}>
                        {tn.id} · {tn.campaignName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2d3136] mb-1">Billing Period</label>
                  <input
                    type="text"
                    required
                    value={invPeriod}
                    onChange={(e) => setInvPeriod(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#d6d6d0] rounded-md bg-[#fafaf8]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#2d3136] mb-1">Amount (NPR)</label>
                    <input
                      type="number"
                      required
                      min="500"
                      value={invAmount}
                      onChange={(e) => setInvAmount(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-[#d6d6d0] rounded-md font-mono bg-[#fafaf8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#2d3136] mb-1">Payment Rail</label>
                    <select
                      value={invMethod}
                      onChange={(e) => setInvMethod(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs border border-[#d6d6d0] rounded-md bg-white"
                    >
                      <option>ConnectIPS</option>
                      <option>eSewa Business</option>
                      <option>Khalti Invoice</option>
                      <option>Bank Transfer</option>
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-md btn-primary text-xs font-semibold cursor-pointer"
                >
                  Generate Invoice
                </button>
              </form>

              <div className="surface-card p-4 space-y-2 text-xs">
                <p className="font-semibold text-[#111315]">Settlement Default When Marking Paid</p>
                <select
                  value={payMethodChoice}
                  onChange={(e) => setPayMethodChoice(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-[#d6d6d0] rounded-md bg-white"
                >
                  <option>ConnectIPS</option>
                  <option>eSewa Business</option>
                  <option>Khalti Business</option>
                  <option>NIC Asia / Nabil Bank Deposit</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: SUBSCRIPTION PLANS & QUOTAS */}
        {subTab === 'plans' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {state.platformPlans.map((plan) => {
              const isEditing = editingPlanId === plan.id;
              return (
                <div key={plan.id} className="surface-card p-6 space-y-4 flex flex-col justify-between">
                  <div className="space-y-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="text-base font-semibold text-[#111315]">
                          {lang === 'ne' ? plan.nameNe : plan.nameEn}
                        </h3>
                        <p className="text-2xl font-semibold text-[#162a45] mt-1.5 tabular-nums font-mono">
                          {formatNPR(plan.monthlyNpr, lang)}
                          <span className="text-xs font-sans font-normal text-[#5b6168]"> / month</span>
                        </p>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="surface-subtle p-3 space-y-2 text-xs">
                        <div>
                          <label className="block font-semibold mb-0.5">Monthly Fee (NPR)</label>
                          <input
                            type="number"
                            value={planFeeDraft}
                            onChange={(e) => setPlanFeeDraft(e.target.value)}
                            className="w-full px-2 py-1 border border-[#d6d6d0] rounded bg-white font-mono"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block font-semibold mb-0.5">Max Volunteers</label>
                            <input
                              type="number"
                              value={planVolDraft}
                              onChange={(e) => setPlanVolDraft(e.target.value)}
                              className="w-full px-2 py-1 border border-[#d6d6d0] rounded bg-white font-mono"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold mb-0.5">SMS Quota</label>
                            <input
                              type="number"
                              value={planSmsDraft}
                              onChange={(e) => setPlanSmsDraft(e.target.value)}
                              className="w-full px-2 py-1 border border-[#d6d6d0] rounded bg-white font-mono"
                            />
                          </div>
                        </div>
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              updatePlanDetails(plan.id, {
                                monthlyNpr: Number(planFeeDraft),
                                maxVolunteers: Number(planVolDraft),
                                smsIncluded: Number(planSmsDraft),
                              });
                              setEditingPlanId(null);
                            }}
                            className="flex-1 py-1.5 rounded btn-primary text-xs font-semibold cursor-pointer"
                          >
                            Save Plan
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPlanId(null)}
                            className="px-3 py-1.5 rounded border border-[#d6d6d0] bg-white text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-[#4a4f55] space-y-1 border-y border-[#eeeee9] py-3">
                        <p>
                          Volunteer Seat Cap: <strong className="font-mono">{plan.maxVolunteers}</strong>
                        </p>
                        <p>
                          Included Team SMS: <strong className="font-mono">{plan.smsIncluded.toLocaleString()}</strong> / month
                        </p>
                      </div>
                    )}

                    <ul className="space-y-2 text-xs text-[#2d3136]">
                      {plan.features.map((f) => (
                        <li key={f} className="flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-[#156f4b] shrink-0" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPlanId(plan.id);
                        setPlanFeeDraft(String(plan.monthlyNpr));
                        setPlanVolDraft(String(plan.maxVolunteers));
                        setPlanSmsDraft(String(plan.smsIncluded));
                      }}
                      className="w-full py-2 rounded-md bg-[#fafaf8] hover:bg-[#eeeee9] border border-[#d6d6d0] text-xs font-semibold text-[#162a45] cursor-pointer"
                    >
                      Edit Pricing & Quotas
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 4: PLATFORM AUDIT & GATEWAY HEALTH */}
        {subTab === 'audit' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="surface-card p-5 space-y-3 h-fit">
              <h2 className="text-sm font-semibold text-[#111315] flex items-center gap-2 border-b border-[#eeeee9] pb-2.5">
                <ShieldCheck className="w-4 h-4 text-[#156f4b]" />
                Infrastructure & Gateway Health
              </h2>
              <div className="space-y-2.5 text-xs">
                {[
                  ['Tenant DB Isolation (PostGIS)', 'Operational · 5 schemas', 'ok'],
                  ['Nepal Local SMS Gateway (NTC/Ncell)', '99.4% delivery · 42ms', 'ok'],
                  ['ConnectIPS / eSewa Webhook', 'Synced · Last check 2m ago', 'ok'],
                  ['Automated Daily Encrypted Backups', '5/5 verified today', 'ok'],
                ].map(([label, val]) => (
                  <div key={label} className="surface-subtle p-3 flex items-center justify-between">
                    <span className="font-medium text-[#14171a]">{label}</span>
                    <span className="font-mono text-[11px] text-[#156f4b] font-semibold">{val}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 surface-card overflow-hidden">
              <div className="px-4 py-3 border-b border-[#eeeee9] flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#111315] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#5b6168]" />
                  Platform & Tenant Audit Trail ({state.auditLogs.length})
                </h3>
              </div>
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#fafaf8] text-[#5b6168] border-b border-[#e5e5e0] sticky top-0">
                    <tr>
                      <th className="px-4 py-2 font-semibold">Timestamp</th>
                      <th className="px-4 py-2 font-semibold">Actor</th>
                      <th className="px-4 py-2 font-semibold">Action</th>
                      <th className="px-4 py-2 font-semibold">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eeeee9]">
                    {state.auditLogs.map((a) => (
                      <tr key={a.id} className="hover:bg-[#fafaf8]">
                        <td className="px-4 py-2 font-mono text-[11px] text-[#5b6168]">{a.time}</td>
                        <td className="px-4 py-2 font-medium text-[#111315]">{a.user}</td>
                        <td className="px-4 py-2 font-mono text-[11px] text-[#162a45]">{a.action}</td>
                        <td className="px-4 py-2 text-[#4a4f55]">{a.record}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Provision New Customer Modal */}
      {showProvisionModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleProvision}
            className="bg-white rounded-lg border border-[#d6d6d0] shadow-xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#eeeee9] pb-3">
              <h2 className="text-base font-semibold text-[#111315]">Provision New Campaign Customer</h2>
              <button
                type="button"
                onClick={() => setShowProvisionModal(false)}
                className="text-[#5b6168] hover:text-[#111315] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#2d3136] mb-1">Campaign Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Biratnagar Ward 4 Civic Slate"
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  className="w-full px-3 py-2 border border-[#d6d6d0] rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#2d3136] mb-1">Customer Type</label>
                  <select
                    value={customerType}
                    onChange={(e) => setCustomerType(e.target.value)}
                    className="w-full px-2.5 py-2 border border-[#d6d6d0] rounded-md bg-white"
                  >
                    <option>Independent Candidate</option>
                    <option>Independent Slate</option>
                    <option>Party Ward Unit</option>
                    <option>Party Municipal Unit</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#2d3136] mb-1">Province</label>
                  <select
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                    className="w-full px-2.5 py-2 border border-[#d6d6d0] rounded-md bg-white"
                  >
                    <option>Koshi</option>
                    <option>Madhesh</option>
                    <option>Bagmati</option>
                    <option>Gandaki</option>
                    <option>Lumbini</option>
                    <option>Karnali</option>
                    <option>Sudurpashchim</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#2d3136] mb-1">Local Level Name</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Patan / Biratnagar"
                    value={localLevel}
                    onChange={(e) => setLocalLevel(e.target.value)}
                    className="w-full px-3 py-2 border border-[#d6d6d0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#2d3136] mb-1">Local Level Tier</label>
                  <select
                    value={levelTier}
                    onChange={(e) => setLevelTier(e.target.value)}
                    className="w-full px-2.5 py-2 border border-[#d6d6d0] rounded-md bg-white"
                  >
                    <option value="metropolitan">Metropolitan</option>
                    <option value="sub_metropolitan">Sub-Metropolitan</option>
                    <option value="municipality">Municipality</option>
                    <option value="rural_municipality">Rural Municipality</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#2d3136] mb-1">Primary Contact Name</label>
                  <input
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full px-3 py-2 border border-[#d6d6d0] rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#2d3136] mb-1">Admin Email</label>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-[#d6d6d0] rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#2d3136] mb-1">Subscription Plan</label>
                <select
                  value={planId}
                  onChange={(e) => setPlanId(e.target.value)}
                  className="w-full px-2.5 py-2 border border-[#d6d6d0] rounded-md bg-white"
                >
                  {state.platformPlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nameEn} ({formatNPR(p.monthlyNpr, lang)}/mo)
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#eeeee9]">
              <button
                type="button"
                onClick={() => setShowProvisionModal(false)}
                className="px-4 py-2 rounded-md border border-[#d6d6d0] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-md btn-primary text-xs font-semibold cursor-pointer"
              >
                Provision Isolated Tenant & Invoice
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Invoice Receipt Preview Modal */}
      {previewInvoice && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-[#d6d6d0] shadow-xl max-w-md w-full p-6 space-y-4 text-xs">
            <div className="flex items-start justify-between border-b border-[#eeeee9] pb-3">
              <div>
                <p className="font-mono text-[11px] text-[#9e1b24] font-semibold">TAX / SUBSCRIPTION INVOICE</p>
                <h3 className="text-base font-semibold text-[#111315] font-mono">{previewInvoice.id}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="text-[#5b6168] hover:text-[#111315] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between">
                <span className="text-[#5b6168]">Billed To</span>
                <span className="font-semibold text-[#111315] text-right">{previewInvoice.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5b6168]">Tenant ID</span>
                <span className="font-mono">{previewInvoice.tenantId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5b6168]">Plan / Item</span>
                <span className="font-medium">{previewInvoice.planName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5b6168]">Period</span>
                <span>{previewInvoice.period}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5b6168]">Payment Rail</span>
                <span>{previewInvoice.method}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5b6168]">Status</span>
                <span className="uppercase font-bold">{previewInvoice.status}</span>
              </div>
            </div>

            <div className="surface-subtle p-3 space-y-1.5 font-mono">
              <div className="flex justify-between text-[#5b6168]">
                <span>Subtotal (Excl. VAT)</span>
                <span>{formatNPR(Math.round(previewInvoice.amountNpr / 1.13), lang)}</span>
              </div>
              <div className="flex justify-between text-[#5b6168]">
                <span>Nepal VAT (13%)</span>
                <span>{formatNPR(previewInvoice.amountNpr - Math.round(previewInvoice.amountNpr / 1.13), lang)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm text-[#111315] border-t border-[#dcdcd6] pt-1.5">
                <span>Total NPR</span>
                <span>{formatNPR(previewInvoice.amountNpr, lang)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#d6d6d0] bg-white hover:bg-[#fafaf8] font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
              <button
                type="button"
                onClick={() => setPreviewInvoice(null)}
                className="px-4 py-1.5 rounded-md btn-primary font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
