import React, { useMemo, useState } from 'react';
import { BarChart3, Calendar, Check, Clock, Columns2, Copy, Download, FileSpreadsheet, Mail, Plus, ShieldCheck, Star, Table2, Trash2, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { PROVIDER_STATUSES } from '../lib/constants';
import { downloadCsv, exportProvidersToExcel, providersToCsv } from '../lib/exports';
import { formatErrorMessage } from '../lib/firebase';
import {
  buildHospitalOutreachTemplates,
  evaluateHospitalSla,
  type HospitalSlaRecord,
} from '../lib/pilotTools';
import {
  computeHospitalScorecard,
  HOSPITAL_SCORECARD_CRITERIA,
  type HospitalCriterionKey,
  type HospitalScorecardRatings,
} from '../lib/selectionTools';
import { buildHospitalPartnershipFunnel, groupHospitalFollowUps } from '../lib/workspaceOps';
import { deleteProjectDoc, saveProviderProfile, saveWorkspaceConfig } from '../services/firestoreService';
import { LeadScreenerModal } from '../components/LeadScreenerModal';
import { ConfirmDialog, EmptyState, KpiCard, PageHeader, TableScrollShell } from '../components/ui';
import type { ProviderProfile, ProviderStatus } from '../types/models';

const BLANK_PROVIDER = {
  name: '',
  city: '',
  specialties: '',
  website: '',
  publishedContact: '',
  partnershipContact: '',
  partnershipStatus: 'Discovered' as ProviderStatus,
  pricingInfo: '',
  leadAcceptanceProcess: '',
  partnershipModel: '',
  assignedMemberUid: '',
  assignedMemberName: '',
  source: '',
  followUpDate: '',
  internalNotes: '',
};

export function ProviderCrmView() {
  const { member } = useAuth();
  const { providers, teamMembers, hospitalScorecards, hospitalSlas, canEditResearch, isFounder, pushToast } = useWorkspace();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ProviderProfile | null>(null);
  const [form, setForm] = useState(BLANK_PROVIDER);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProviderProfile | null>(null);
  const [scoringTarget, setScoringTarget] = useState<ProviderProfile | null>(null);
  const [savingScore, setSavingScore] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompare, setShowCompare] = useState(false);
  const [slaTarget, setSlaTarget] = useState<ProviderProfile | null>(null);
  const [slaForm, setSlaForm] = useState<HospitalSlaRecord>({
    targetSlaHrs: 48,
    quotesSent: 0,
    avgTurnaroundHrs: 0,
    lastQuoteDate: '',
  });
  const [savingSla, setSavingSla] = useState(false);
  const [templateTarget, setTemplateTarget] = useState<ProviderProfile | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScreener, setShowScreener] = useState(false);
  const [viewMode, setViewMode] = useState<'table' | 'funnel' | 'calendar'>('table');

  const funnel = useMemo(() => buildHospitalPartnershipFunnel(providers), [providers]);
  const followUpGroups = useMemo(() => groupHospitalFollowUps(providers), [providers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return providers
      .filter((p) => {
        if (statusFilter !== 'All' && p.partnershipStatus !== statusFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q) ||
          (p.specialties || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const sa = computeHospitalScorecard(hospitalScorecards[a.id]).weightedScore;
        const sb = computeHospitalScorecard(hospitalScorecards[b.id]).weightedScore;
        return sb - sa;
      });
  }, [providers, search, statusFilter, hospitalScorecards]);

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) {
        pushToast('Select up to 3 hospitals to compare side by side.', 'info');
        return prev;
      }
      return [...prev, id];
    });
  };

  const setCriterionRating = async (providerId: string, key: HospitalCriterionKey, value: number) => {
    if (!member || !canEditResearch) return;
    setSavingScore(true);
    try {
      const current: HospitalScorecardRatings = hospitalScorecards[providerId] || {};
      const nextAll = {
        ...hospitalScorecards,
        [providerId]: { ...current, [key]: value },
      };
      await saveWorkspaceConfig({
        actor: member,
        configType: 'hospital_scorecards',
        payload: nextAll,
      });
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingScore(false);
    }
  };

  const comparedProviders = useMemo(
    () => providers.filter((p) => compareIds.includes(p.id)),
    [providers, compareIds]
  );

  const openSlaModal = (p: ProviderProfile) => {
    const existing = hospitalSlas[p.id];
    setSlaForm({
      targetSlaHrs: existing?.targetSlaHrs ?? 48,
      quotesSent: existing?.quotesSent ?? 0,
      avgTurnaroundHrs: existing?.avgTurnaroundHrs ?? 0,
      lastQuoteDate: existing?.lastQuoteDate ?? new Date().toISOString().slice(0, 10),
    });
    setSlaTarget(p);
  };

  const handleSaveSla = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !canEditResearch || !slaTarget) return;
    setSavingSla(true);
    try {
      const nextSlas: Record<string, HospitalSlaRecord> = {
        ...hospitalSlas,
        [slaTarget.id]: {
          targetSlaHrs: Math.max(1, Number(slaForm.targetSlaHrs) || 48),
          quotesSent: Math.max(0, Number(slaForm.quotesSent) || 0),
          avgTurnaroundHrs: Math.max(0, Number(slaForm.avgTurnaroundHrs) || 0),
          lastQuoteDate: slaForm.lastQuoteDate || '',
        },
      };
      await saveWorkspaceConfig({
        actor: member,
        configType: 'hospital_slas',
        payload: nextSlas,
      });
      pushToast(`Quote SLA updated for ${slaTarget.name}.`, 'success');
      setSlaTarget(null);
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingSla(false);
    }
  };

  const copyTemplate = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      pushToast('Template copied to clipboard.', 'success');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      pushToast('Could not copy automatically — select and copy the text.', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !canEditResearch) return;
    setSaving(true);
    try {
      const assigned = teamMembers.find((m) => m.uid === form.assignedMemberUid);
      await saveProviderProfile(
        member,
        {
          ...form,
          assignedMemberUid: assigned?.uid || member.uid,
          assignedMemberName: assigned?.displayName || member.displayName,
        },
        editing?.id
      );
      pushToast(editing ? 'Provider updated.' : 'Hospital prospect added.', 'success');
      setShowForm(false);
      setEditing(null);
      setForm(BLANK_PROVIDER);
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (p: ProviderProfile) => {
    setEditing(p);
    setForm({
      name: p.name,
      city: p.city,
      specialties: p.specialties || '',
      website: p.website || '',
      publishedContact: p.publishedContact || '',
      partnershipContact: p.partnershipContact || '',
      partnershipStatus: p.partnershipStatus,
      pricingInfo: p.pricingInfo || '',
      leadAcceptanceProcess: p.leadAcceptanceProcess || '',
      partnershipModel: p.partnershipModel || '',
      assignedMemberUid: p.assignedMemberUid || '',
      assignedMemberName: p.assignedMemberName || '',
      source: p.source || '',
      followUpDate: p.followUpDate || '',
      internalNotes: p.internalNotes || '',
    });
    setShowForm(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hospital & Provider CRM"
        description="Manage Indian hospital, clinic, and specialist partnership outreach with CSV and Excel export."
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowScreener(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" /> Lead Screener
            </button>
            <button
              type="button"
              disabled={providers.length === 0}
              onClick={() => downloadCsv('medtravel-providers.csv', providersToCsv(filtered))}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-4 h-4" /> CSV
            </button>
            <button
              type="button"
              disabled={providers.length === 0}
              onClick={() => exportProvidersToExcel(filtered)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" /> Excel
            </button>
            {canEditResearch && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setForm(BLANK_PROVIDER);
                  setShowForm(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" /> Add Provider
              </button>
            )}
          </>
        }
      />

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md" role="tablist" aria-label="CRM view mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'table'}
            onClick={() => setViewMode('table')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
              viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" /> Table
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'funnel'}
            onClick={() => setViewMode('funnel')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
              viewMode === 'funnel' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" /> Funnel
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'calendar'}
            onClick={() => setViewMode('calendar')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
              viewMode === 'calendar' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" /> Follow-Ups
            {followUpGroups.overdue.length > 0 && (
              <span className="font-mono text-[10px] font-semibold text-red-700">({followUpGroups.overdue.length})</span>
            )}
          </button>
        </div>

        {viewMode === 'table' && (
          <>
            <input
              type="search"
              aria-label="Search providers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search hospital, city, or specialty..."
              className="flex-1 min-w-[200px] px-3 py-1.5 text-sm border border-slate-300 rounded-md"
            />
            <select
              aria-label="Filter by partnership status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white"
            >
              <option value="All">All Statuses</option>
              {PROVIDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">{editing ? 'Edit Provider' : 'Add Hospital / Clinic'}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="prv-name" className="block text-xs font-medium text-slate-700 mb-1">Hospital / clinic name *</label>
              <input id="prv-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label htmlFor="prv-city" className="block text-xs font-medium text-slate-700 mb-1">City *</label>
              <input id="prv-city" required value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} placeholder="Chennai, Delhi NCR, Bengaluru..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label htmlFor="prv-status" className="block text-xs font-medium text-slate-700 mb-1">Partnership status</label>
              <select id="prv-status" value={form.partnershipStatus} onChange={(e) => setForm((f) => ({ ...f, partnershipStatus: e.target.value as ProviderStatus }))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                {PROVIDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            {(
              [
                ['specialties', 'Treatment specialties'],
                ['website', 'Website URL'],
                ['publishedContact', 'Published contact info'],
                ['partnershipContact', 'Partnership contact'],
                ['pricingInfo', 'Pricing information'],
                ['leadAcceptanceProcess', 'Lead acceptance process'],
                ['partnershipModel', 'Partnership model'],
                ['source', 'Source citation'],
                ['followUpDate', 'Follow-up date'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label htmlFor={`prv-${key}`} className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
                <input
                  id={`prv-${key}`}
                  type={key === 'followUpDate' ? 'date' : 'text'}
                  value={form[key]}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            ))}
            <div>
              <label htmlFor="prv-owner" className="block text-xs font-medium text-slate-700 mb-1">Assigned team member</label>
              <select
                id="prv-owner"
                value={form.assignedMemberUid}
                onChange={(e) => setForm((f) => ({ ...f, assignedMemberUid: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Default (me)</option>
                {teamMembers.map((m) => (
                  <option key={m.uid} value={m.uid}>{m.displayName}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="prv-notes" className="block text-xs font-medium text-slate-700 mb-1">Internal notes</label>
            <textarea id="prv-notes" rows={2} value={form.internalNotes} onChange={(e) => setForm((f) => ({ ...f, internalNotes: e.target.value }))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md cursor-pointer">
              {saving ? 'Saving...' : 'Save Provider'}
            </button>
          </div>
        </form>
      )}

      {viewMode === 'funnel' ? (
        providers.length === 0 ? (
          <EmptyState
            title="No hospitals in funnel yet"
            description="Add hospital prospects to see stage progression and conversion rates from discovery to signed partnership."
            actionLabel={canEditResearch ? 'Add First Hospital' : undefined}
            onAction={canEditResearch ? () => { setEditing(null); setForm(BLANK_PROVIDER); setShowForm(true); } : undefined}
          />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard label="Active Pipeline" value={String(funnel.activeProviders)} sub={`${funnel.totalProviders} total incl. rejected`} />
              <KpiCard label="Contacted or Further" value={String(funnel.contactedPlusCount)} sub="Active outreach stage+" tone="projected" />
              <KpiCard
                label="Partnered Hospitals"
                value={String(funnel.partneredCount)}
                sub={funnel.overallConversionPct !== null ? `${funnel.overallConversionPct}% of active pipeline` : 'No active hospitals'}
                tone="actual"
              />
              <KpiCard label="Rejected / Closed" value={String(funnel.rejectedCount)} sub="Excluded from funnel math" tone={funnel.rejectedCount > 0 ? 'warning' : 'neutral'} />
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <h2 className="text-sm font-semibold text-slate-900">Partnership Stage Progression</h2>
              <p className="text-xs text-slate-500 mt-0.5">Cumulative count of hospitals reaching each stage vs. currently sitting there.</p>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={funnel.stages} margin={{ top: 8, right: 16, left: 0, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#475569' }} interval={0} angle={-12} textAnchor="end" height={48} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip
                      contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#cbd5e1' }}
                    />
                    <Bar dataKey="reachedCount" name="Reached Stage" fill="#1d4ed8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="currentCount" name="Currently Here" fill="#059669" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <TableScrollShell hint="Swipe to inspect funnel conversion metrics">
              <table className="w-full text-sm border-collapse min-w-[520px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                    <th className="py-3 px-4 text-left font-medium">Stage</th>
                    <th className="py-3 px-3 text-right font-medium">Currently Here</th>
                    <th className="py-3 px-3 text-right font-medium">Reached Stage</th>
                    <th className="py-3 px-4 text-right font-medium">Conversion from Prior</th>
                  </tr>
                </thead>
                <tbody>
                  {funnel.stages.map((st, idx) => (
                    <tr key={st.stage} className="border-b border-slate-100">
                      <td className="py-3 px-4 font-medium text-slate-900">{idx + 1}. {st.stage}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">{st.currentCount}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">{st.reachedCount}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {idx === 0 ? 'Baseline' : st.stepConversionPct !== null ? `${st.stepConversionPct}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScrollShell>
          </div>
        )
      ) : viewMode === 'calendar' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Overdue" value={String(followUpGroups.overdue.length)} sub="Past follow-up date" tone={followUpGroups.overdue.length > 0 ? 'danger' : 'neutral'} />
            <KpiCard label="Next 7 Days" value={String(followUpGroups.thisWeek.length)} sub="Due this week" tone={followUpGroups.thisWeek.length > 0 ? 'warning' : 'neutral'} />
            <KpiCard label="Days 8–30" value={String(followUpGroups.next30Days.length)} sub="Upcoming this month" tone="projected" />
            <KpiCard label="Unscheduled" value={String(followUpGroups.unscheduled.length)} sub="Active hospitals with no date" />
          </div>

          {(
            [
              { key: 'overdue', title: 'Overdue Follow-Ups', items: followUpGroups.overdue, tone: 'text-red-700' },
              { key: 'thisWeek', title: 'Due Next 7 Days', items: followUpGroups.thisWeek, tone: 'text-amber-700' },
              { key: 'next30Days', title: 'Due in Days 8–30', items: followUpGroups.next30Days, tone: 'text-blue-700' },
              { key: 'later', title: 'Later (30+ Days)', items: followUpGroups.later, tone: 'text-slate-700' },
              { key: 'unscheduled', title: 'No Follow-Up Date Set', items: followUpGroups.unscheduled, tone: 'text-slate-500' },
            ] as const
          ).map((section) => (
            <section key={section.key} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <h2 className={`font-semibold ${section.tone}`}>{section.title}</h2>
                <span className="font-mono tabular-nums text-slate-500">{section.items.length}</span>
              </div>
              {section.items.length === 0 ? (
                <div className="px-4 py-4 text-xs text-slate-500">No hospitals in this window.</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {section.items.map(({ provider: p, daysDelta }) => (
                    <div key={p.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900">{p.name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {p.city} · {p.partnershipStatus}
                          {p.assignedMemberName ? ` · Owner: ${p.assignedMemberName}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right text-xs font-mono tabular-nums">
                          <div className="text-slate-800">{p.followUpDate || 'Unscheduled'}</div>
                          {daysDelta !== null && (
                            <div className={daysDelta < 0 ? 'text-red-700 font-semibold' : daysDelta <= 7 ? 'text-amber-700 font-semibold' : 'text-slate-500'}>
                              {daysDelta < 0 ? `${Math.abs(daysDelta)}d overdue` : daysDelta === 0 ? 'Due today' : `In ${daysDelta}d`}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setTemplateTarget(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-slate-700 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5" /> Templates
                        </button>
                        {canEditResearch && (
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No provider records yet"
          description="Track Indian hospital international desks, published pricing, and partnership negotiations here."
          actionLabel={canEditResearch ? 'Add First Hospital' : undefined}
          onAction={canEditResearch ? () => { setEditing(null); setForm(BLANK_PROVIDER); setShowForm(true); } : undefined}
        />
      ) : (
        <div className="space-y-3">
          {/* Compare Selection Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              Auto-ranked by weighted Hospital Scorecard (JCI/NABH, Quote SLA, Pricing, Intl Desk, Specialty Fit). Select 2–3 to compare.
            </span>
            {compareIds.length >= 2 && (
              <button
                type="button"
                onClick={() => setShowCompare(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer"
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>Compare Selected ({compareIds.length})</span>
              </button>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[1040px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="py-3 px-3 text-center font-medium w-10">Cmp</th>
                  <th className="py-3 px-3 text-left font-medium">Hospital / Clinic</th>
                  <th className="py-3 px-3 text-left font-medium">Scorecard</th>
                  <th className="py-3 px-3 text-left font-medium">Quote SLA</th>
                  <th className="py-3 px-3 text-left font-medium">City</th>
                  <th className="py-3 px-3 text-left font-medium">Specialties</th>
                  <th className="py-3 px-3 text-left font-medium">Status</th>
                  <th className="py-3 px-3 text-left font-medium">Follow-up</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => {
                  const sc = computeHospitalScorecard(hospitalScorecards[p.id]);
                  const slaRecord = hospitalSlas[p.id];
                  const slaBadge = evaluateHospitalSla(slaRecord);
                  const tierClass =
                    sc.tier === 'Top Pick'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : sc.tier === 'Consider'
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : sc.tier === 'Needs Review'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-slate-50 text-slate-500 border-slate-200';
                  return (
                    <tr key={p.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Select ${p.name} to compare`}
                          checked={compareIds.includes(p.id)}
                          onChange={() => toggleCompare(p.id)}
                          className="accent-[#1d4ed8] cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-900">{p.name}</td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setScoringTarget(p)}
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold rounded border cursor-pointer hover:opacity-85 ${tierClass}`}
                        >
                          <Star className="w-3 h-3" />
                          <span>{sc.ratedCount > 0 ? `${sc.weightedScore}/100 · ${sc.tier}` : 'Score Hospital'}</span>
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openSlaModal(p)}
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold rounded border cursor-pointer hover:opacity-85 ${slaBadge.cls}`}
                        >
                          <Clock className="w-3 h-3" />
                          <span className="font-mono tabular-nums">
                            {slaRecord && slaRecord.quotesSent > 0
                              ? `${slaRecord.avgTurnaroundHrs}h · ${slaBadge.status}`
                              : 'Log SLA'}
                          </span>
                        </button>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700">{p.city}</td>
                      <td className="py-3 px-3 text-xs text-slate-600">{p.specialties || '—'}</td>
                      <td className="py-3 px-3 text-xs font-medium text-slate-800">{p.partnershipStatus}</td>
                      <td className="py-3 px-3 text-xs font-mono text-slate-600">{p.followUpDate || '—'}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setTemplateTarget(p)}
                          className="inline-flex items-center gap-1 text-xs text-slate-700 hover:text-[#1d4ed8] mr-3 cursor-pointer"
                        >
                          <Mail className="w-3.5 h-3.5" /> Templates
                        </button>
                        {canEditResearch && (
                          <button type="button" onClick={() => openEdit(p)} className="text-xs text-blue-700 hover:underline cursor-pointer">Edit</button>
                        )}
                        {isFounder && (
                          <button type="button" aria-label={`Delete ${p.name}`} onClick={() => setDeleteTarget(p)} className="p-1 ml-2 text-slate-400 hover:text-red-700 cursor-pointer">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Weighted Hospital Scorecard Modal */}
      {scoringTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl border border-slate-200 max-w-xl w-full shadow-xl">
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">Weighted Hospital Scorecard</div>
                <h2 className="text-base font-semibold text-slate-900 mt-0.5">{scoringTarget.name}</h2>
                <p className="text-xs text-slate-500">{scoringTarget.city} · Synced live for the team</p>
              </div>
              <button type="button" aria-label="Close scorecard" onClick={() => setScoringTarget(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {(() => {
                const current = hospitalScorecards[scoringTarget.id] || {};
                const summary = computeHospitalScorecard(current);
                return (
                  <>
                    <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                      <span className="font-medium text-slate-700">Weighted Scope Score ({summary.ratedCount}/5 criteria rated)</span>
                      <span className="font-mono text-base font-semibold text-[#1d4ed8] tabular-nums">
                        {summary.weightedScore}/100 · {summary.tier}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {HOSPITAL_SCORECARD_CRITERIA.map((c) => {
                        const val = current[c.key] ?? 0;
                        return (
                          <div key={c.key} className="border border-slate-200 rounded-lg p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <div className="text-xs font-semibold text-slate-900">
                                  {c.label} <span className="font-mono text-slate-500">({Math.round(c.weight * 100)}%)</span>
                                </div>
                                <div className="text-[11px] text-slate-500">{c.guidance}</div>
                              </div>
                              <div className="flex items-center gap-1">
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    disabled={!canEditResearch || savingScore}
                                    onClick={() => void setCriterionRating(scoringTarget.id, c.key, n)}
                                    className={`w-7 h-7 rounded text-xs font-mono font-semibold border cursor-pointer disabled:opacity-50 ${
                                      val === n
                                        ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                    }`}
                                  >
                                    {n}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                );
              })()}
            </div>
            <div className="p-4 border-t border-slate-200 flex justify-end">
              <button type="button" onClick={() => setScoringTarget(null)} className="px-4 py-2 text-xs font-medium text-white bg-[#0b1528] rounded-md cursor-pointer">
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Side-by-Side Hospital Compare Modal */}
      {showCompare && comparedProviders.length >= 2 && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full max-h-[90vh] flex flex-col shadow-xl">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Side-by-Side Hospital Comparison</h2>
                <p className="text-xs text-slate-500">Comparing {comparedProviders.length} shortlisted hospitals. Highest score is highlighted.</p>
              </div>
              <button type="button" aria-label="Close comparison" onClick={() => setShowCompare(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-auto">
              {(() => {
                const maxScore = Math.max(...comparedProviders.map((p) => computeHospitalScorecard(hospitalScorecards[p.id]).weightedScore));
                const rows: Array<{ label: string; render: (p: ProviderProfile) => React.ReactNode }> = [
                  {
                    label: 'Scorecard Rank',
                    render: (p) => {
                      const sc = computeHospitalScorecard(hospitalScorecards[p.id]);
                      const winner = sc.weightedScore === maxScore && maxScore > 0;
                      return (
                        <span className={`font-mono font-semibold ${winner ? 'text-emerald-700' : 'text-slate-900'}`}>
                          {sc.weightedScore}/100 ({sc.tier}){winner ? ' ★ Best' : ''}
                        </span>
                      );
                    },
                  },
                  { label: 'City', render: (p) => p.city || '—' },
                  { label: 'Status', render: (p) => p.partnershipStatus },
                  { label: 'Specialties', render: (p) => p.specialties || '—' },
                  { label: 'Pricing Info', render: (p) => p.pricingInfo || 'Not provided' },
                  { label: 'Lead Acceptance Process', render: (p) => p.leadAcceptanceProcess || 'Not provided' },
                  { label: 'Partnership Model', render: (p) => p.partnershipModel || 'Not provided' },
                  ...HOSPITAL_SCORECARD_CRITERIA.map((c) => ({
                    label: `${c.label} (${Math.round(c.weight * 100)}%)`,
                    render: (p: ProviderProfile) => {
                      const v = hospitalScorecards[p.id]?.[c.key];
                      return <span className="font-mono">{v ? `${v} / 5` : 'Unrated'}</span>;
                    },
                  })),
                ];
                return (
                  <table className="w-full text-xs border-collapse min-w-[540px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50">
                        <th className="py-2.5 px-3 text-left font-medium text-slate-600 w-44">Attribute</th>
                        {comparedProviders.map((p) => (
                          <th key={p.id} className="py-2.5 px-3 text-left font-semibold text-slate-900">{p.name}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.label} className="border-b border-slate-100 align-top">
                          <td className="py-2.5 px-3 font-medium text-slate-600 bg-slate-50/40">{r.label}</td>
                          {comparedProviders.map((p) => (
                            <td key={p.id} className="py-2.5 px-3 text-slate-800">{r.render(p)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
            </div>
            <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setCompareIds([])} className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer">
                Clear Selection
              </button>
              <button type="button" onClick={() => setShowCompare(false)} className="px-4 py-1.5 text-xs font-medium text-white bg-[#0b1528] rounded-md cursor-pointer">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quote SLA Editor Modal */}
      {slaTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveSla} className="bg-white rounded-xl border border-slate-200 max-w-md w-full shadow-xl">
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">Quote SLA Tracker</div>
                <h2 className="text-base font-semibold text-slate-900 mt-0.5">{slaTarget.name}</h2>
                <p className="text-xs text-slate-500">Breached SLAs automatically surface in the Founder Daily Review Queue.</p>
              </div>
              <button type="button" aria-label="Close SLA editor" onClick={() => setSlaTarget(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sla-target" className="block text-xs font-medium text-slate-700 mb-1">Target SLA (hrs)</label>
                  <input
                    id="sla-target"
                    type="number"
                    min={1}
                    max={720}
                    value={slaForm.targetSlaHrs}
                    onChange={(e) => setSlaForm((s) => ({ ...s, targetSlaHrs: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="sla-quotes" className="block text-xs font-medium text-slate-700 mb-1">Quotes Requested</label>
                  <input
                    id="sla-quotes"
                    type="number"
                    min={0}
                    value={slaForm.quotesSent}
                    onChange={(e) => setSlaForm((s) => ({ ...s, quotesSent: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="sla-avg" className="block text-xs font-medium text-slate-700 mb-1">Avg Turnaround (hrs)</label>
                  <input
                    id="sla-avg"
                    type="number"
                    min={0}
                    step="0.5"
                    value={slaForm.avgTurnaroundHrs}
                    onChange={(e) => setSlaForm((s) => ({ ...s, avgTurnaroundHrs: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="sla-date" className="block text-xs font-medium text-slate-700 mb-1">Last Quote Date</label>
                  <input
                    id="sla-date"
                    type="date"
                    value={slaForm.lastQuoteDate || ''}
                    onChange={(e) => setSlaForm((s) => ({ ...s, lastQuoteDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              {(() => {
                const preview = evaluateHospitalSla(slaForm);
                return (
                  <div className="flex items-center justify-between px-3 py-2 rounded-md border border-slate-200 bg-slate-50 text-xs">
                    <span className="text-slate-600">Evaluated status</span>
                    <span className={`px-2 py-0.5 rounded border font-semibold ${preview.cls}`}>{preview.status}</span>
                  </div>
                );
              })()}
            </div>
            <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setSlaTarget(null)} className="px-4 py-2 text-xs border border-slate-300 rounded-md cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={!canEditResearch || savingSla} className="px-4 py-2 text-xs font-medium text-white bg-[#1d4ed8] rounded-md disabled:opacity-50 cursor-pointer">
                {savingSla ? 'Saving...' : 'Save SLA'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Hospital Outreach Templates Modal */}
      {templateTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl">
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">Outreach Templates</div>
                <h2 className="text-base font-semibold text-slate-900 mt-0.5">{templateTarget.name}</h2>
                <p className="text-xs text-slate-500">Ready-to-send international desk Email &amp; WhatsApp templates with no patient PHI.</p>
              </div>
              <button type="button" aria-label="Close templates" onClick={() => setTemplateTarget(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              {buildHospitalOutreachTemplates(templateTarget).map((tpl) => {
                const fullText = tpl.subject ? `Subject: ${tpl.subject}\n\n${tpl.body}` : tpl.body;
                const isCopied = copiedId === tpl.id;
                return (
                  <div key={tpl.id} className="border border-slate-200 rounded-lg p-4 space-y-2 bg-slate-50/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">{tpl.label}</span>
                        <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded border border-slate-200 bg-white text-slate-600">
                          {tpl.channel}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyTemplate(tpl.id, fullText)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#1d4ed8] bg-white border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
                      >
                        {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{isCopied ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    {tpl.subject && (
                      <div className="text-xs text-slate-700">
                        <span className="font-semibold">Subject:</span> {tpl.subject}
                      </div>
                    )}
                    <pre className="text-xs text-slate-700 whitespace-pre-wrap font-sans bg-white border border-slate-200 rounded p-3 leading-relaxed">
                      {tpl.body}
                    </pre>
                  </div>
                );
              })}
            </div>
            <div className="p-4 border-t border-slate-200 flex justify-end">
              <button type="button" onClick={() => setTemplateTarget(null)} className="px-4 py-2 text-xs font-medium text-white bg-[#0b1528] rounded-md cursor-pointer">
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      <LeadScreenerModal open={showScreener} onClose={() => setShowScreener(false)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete provider record?"
        message={`Remove ${deleteTarget?.name} from the Provider CRM?`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={async () => {
          if (!member || !deleteTarget) return;
          try {
            await deleteProjectDoc(member, 'providerProfiles', deleteTarget.id, deleteTarget.name);
            pushToast('Provider deleted.', 'success');
          } catch (err) {
            pushToast(formatErrorMessage(err), 'error');
          } finally {
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
