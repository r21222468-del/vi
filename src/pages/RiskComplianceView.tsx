import React, { useMemo, useState } from 'react';
import { CheckSquare, Download, FileText, Plus, Square, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { RISK_DOMAINS, TARGET_COUNTRIES } from '../lib/constants';
import { downloadCsv, exportRisksPdf, risksToCsv } from '../lib/exports';
import { formatErrorMessage } from '../lib/firebase';
import {
  buildRiskHeatmap,
  isRiskReviewOverdue,
  JURISDICTION_COMPLIANCE_CHECKLIST,
  type RiskLevel,
} from '../lib/pilotAnalytics';
import { deleteProjectDoc, saveRiskEntry, saveWorkspaceConfig } from '../services/firestoreService';
import { ConfirmDialog, EmptyState, PageHeader } from '../components/ui';
import type { RiskEntry, RiskVerificationStatus } from '../types/models';

const LEVELS: RiskLevel[] = ['High', 'Medium', 'Low'];
const JURISDICTIONS = ['All', 'United States', 'United Kingdom', 'Canada', 'UAE / Middle East', 'India'];

export function RiskComplianceView() {
  const { member } = useAuth();
  const { risks, complianceChecks, canEditResearch, isFounder, pushToast } = useWorkspace();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<RiskEntry | null>(null);
  const [domain, setDomain] = useState<string>(RISK_DOMAINS[0]);
  const [country, setCountry] = useState<string>('United States');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [likelihood, setLikelihood] = useState<RiskLevel>('Medium');
  const [impact, setImpact] = useState<RiskLevel>('High');
  const [mitigationPlan, setMitigationPlan] = useState('');
  const [sourceCitation, setSourceCitation] = useState('');
  const [verificationStatus, setVerificationStatus] = useState<RiskVerificationStatus>('Unverified');
  const [saving, setSaving] = useState(false);

  const [heatFilter, setHeatFilter] = useState<string | null>(null);
  const [domainFilter, setDomainFilter] = useState('All');
  const [countryFilter, setCountryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [jurisdictionTab, setJurisdictionTab] = useState('All');
  const [deleteTarget, setDeleteTarget] = useState<RiskEntry | null>(null);
  const [savingCheck, setSavingCheck] = useState(false);

  const heatmap = useMemo(() => buildRiskHeatmap(risks), [risks]);

  const filteredRisks = useMemo(() => {
    return risks.filter((r) => {
      if (heatFilter && `${r.likelihood}_${r.impact}` !== heatFilter) return false;
      if (domainFilter !== 'All' && r.domain !== domainFilter) return false;
      if (countryFilter !== 'All' && r.country !== countryFilter) return false;
      if (statusFilter !== 'All' && r.verificationStatus !== statusFilter) return false;
      return true;
    });
  }, [risks, heatFilter, domainFilter, countryFilter, statusFilter]);

  const visibleChecks = useMemo(
    () =>
      JURISDICTION_COMPLIANCE_CHECKLIST.filter(
        (c) => jurisdictionTab === 'All' || c.jurisdiction === jurisdictionTab
      ),
    [jurisdictionTab]
  );

  const checkedCount = JURISDICTION_COMPLIANCE_CHECKLIST.filter((c) => Boolean(complianceChecks[c.id])).length;

  const toggleComplianceCheck = async (checkId: string) => {
    if (!member || !canEditResearch) return;
    setSavingCheck(true);
    try {
      const next = { ...complianceChecks, [checkId]: !complianceChecks[checkId] };
      await saveWorkspaceConfig({ actor: member, configType: 'compliance_checks', payload: next });
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSavingCheck(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !canEditResearch) return;
    setSaving(true);
    try {
      await saveRiskEntry(
        member,
        {
          domain,
          country,
          title,
          description,
          likelihood,
          impact,
          mitigationPlan,
          sourceCitation,
          verificationStatus,
        },
        editing?.id
      );
      pushToast(editing ? 'Risk updated.' : 'Risk logged.', 'success');
      setShowForm(false);
      setEditing(null);
      setTitle('');
      setDescription('');
      setMitigationPlan('');
      setSourceCitation('');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const cellTone = (l: RiskLevel, i: RiskLevel) => {
    if (l === 'High' && i === 'High') return 'bg-red-100 border-red-300 text-red-950';
    if ((l === 'High' && i === 'Medium') || (l === 'Medium' && i === 'High')) return 'bg-amber-100 border-amber-300 text-amber-950';
    if (l === 'Low' && i === 'Low') return 'bg-emerald-50 border-emerald-200 text-emerald-900';
    return 'bg-slate-50 border-slate-200 text-slate-800';
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Risk & Compliance Register"
        description="Interactive 3×3 heatmap, jurisdiction checklists, overdue review flags, and exportable compliance reports."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={filteredRisks.length === 0}
              onClick={() => downloadCsv('medtravel-risk-register.csv', risksToCsv(filteredRisks))}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              disabled={filteredRisks.length === 0}
              onClick={() => exportRisksPdf(filteredRisks)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" /> PDF
            </button>
            {canEditResearch && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setTitle('');
                  setDescription('');
                  setMitigationPlan('');
                  setSourceCitation('');
                  setShowForm(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" /> Log Risk
              </button>
            )}
          </div>
        }
      />

      <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-xs text-amber-950 leading-relaxed">
        <strong>Scope &amp; Legal Notice:</strong> Legal findings and checklists recorded here are research notes, not verified legal
        advice. Confirm cross-border referral rules, medical advertising restrictions, and data protection laws with
        qualified counsel. Do not collect patient diagnoses, medical records, or PHI in this platform.
      </div>

      {/* Interactive 3x3 Risk Heatmap + Jurisdiction Compliance Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Likelihood × Impact Heatmap</h2>
              <p className="text-[11px] text-slate-500">Click any cell to filter the register below.</p>
            </div>
            {heatFilter && (
              <button
                type="button"
                onClick={() => setHeatFilter(null)}
                className="text-xs text-blue-700 hover:underline cursor-pointer"
              >
                Clear ({heatFilter.replace('_', ' / ')})
              </button>
            )}
          </div>

          <div className="grid grid-cols-4 gap-2 text-xs">
            <div className="flex items-end justify-end pr-1 text-[10px] font-mono uppercase text-slate-400">L \ I</div>
            {(['Low', 'Medium', 'High'] as RiskLevel[]).map((imp) => (
              <div key={imp} className="text-center font-semibold text-slate-600 text-[11px]">{imp}</div>
            ))}
            {LEVELS.map((like) => (
              <React.Fragment key={like}>
                <div className="flex items-center justify-end pr-2 font-semibold text-slate-600 text-[11px]">{like}</div>
                {(['Low', 'Medium', 'High'] as RiskLevel[]).map((imp) => {
                  const key = `${like}_${imp}`;
                  const count = heatmap[key]?.length ?? 0;
                  const active = heatFilter === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setHeatFilter((prev) => (prev === key ? null : key))}
                      className={`h-14 rounded-md border flex flex-col items-center justify-center transition-all cursor-pointer ${cellTone(like, imp)} ${
                        active ? 'ring-2 ring-[#1d4ed8] ring-offset-1' : 'hover:opacity-90'
                      }`}
                    >
                      <span className="font-mono text-lg font-bold tabular-nums">{count}</span>
                      <span className="text-[10px] opacity-80">{count === 1 ? 'risk' : 'risks'}</span>
                    </button>
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Jurisdiction Compliance Checklists</h2>
              <p className="text-[11px] text-slate-500">Team-synced research reminders across pilot source &amp; destination countries.</p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#1d4ed8] tabular-nums">
              {checkedCount}/{JURISDICTION_COMPLIANCE_CHECKLIST.length} checked
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {JURISDICTIONS.map((j) => (
              <button
                key={j}
                type="button"
                onClick={() => setJurisdictionTab(j)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded border cursor-pointer ${
                  jurisdictionTab === j
                    ? 'bg-[#0b1528] text-white border-[#0b1528]'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {j}
              </button>
            ))}
          </div>

          <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
            {visibleChecks.map((item) => {
              const checked = Boolean(complianceChecks[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!canEditResearch || savingCheck}
                  onClick={() => void toggleComplianceCheck(item.id)}
                  className={`w-full text-left p-2.5 rounded-md border flex items-start gap-2.5 transition-colors cursor-pointer disabled:opacity-60 ${
                    checked ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50/50 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-xs font-semibold ${checked ? 'text-emerald-950' : 'text-slate-900'}`}>
                        {item.label}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">{item.jurisdiction}</span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">{item.note}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">{editing ? 'Update Risk Item' : 'Add Risk Entry'}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="rsk-domain" className="block text-xs font-medium text-slate-700 mb-1">Risk domain</label>
              <select id="rsk-domain" value={domain} onChange={(e) => setDomain(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                {RISK_DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="rsk-country" className="block text-xs font-medium text-slate-700 mb-1">Jurisdiction / Country</label>
              <select id="rsk-country" value={country} onChange={(e) => setCountry(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                {TARGET_COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="rsk-title" className="block text-xs font-medium text-slate-700 mb-1">Risk title *</label>
              <input id="rsk-title" required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label htmlFor="rsk-like" className="block text-xs font-medium text-slate-700 mb-1">Likelihood</label>
              <select id="rsk-like" value={likelihood} onChange={(e) => setLikelihood(e.target.value as RiskLevel)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option>
              </select>
            </div>
            <div>
              <label htmlFor="rsk-imp" className="block text-xs font-medium text-slate-700 mb-1">Impact</label>
              <select id="rsk-imp" value={impact} onChange={(e) => setImpact(e.target.value as RiskLevel)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option>
              </select>
            </div>
            <div>
              <label htmlFor="rsk-ver" className="block text-xs font-medium text-slate-700 mb-1">Verification status</label>
              <select id="rsk-ver" value={verificationStatus} onChange={(e) => setVerificationStatus(e.target.value as RiskVerificationStatus)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                <option value="Unverified">Unverified</option>
                <option value="Under legal review">Under legal review</option>
                <option value="Verified with source">Verified with source</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="rsk-desc" className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <textarea id="rsk-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label htmlFor="rsk-mit" className="block text-xs font-medium text-slate-700 mb-1">Mitigation plan</label>
              <textarea id="rsk-mit" rows={2} value={mitigationPlan} onChange={(e) => setMitigationPlan(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
          </div>
          <div>
            <label htmlFor="rsk-cite" className="block text-xs font-medium text-slate-700 mb-1">Authoritative source citation</label>
            <input id="rsk-cite" value={sourceCitation} onChange={(e) => setSourceCitation(e.target.value)} placeholder="Regulation name, issuing agency, URL..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md cursor-pointer">
              {saving ? 'Saving...' : 'Save Risk'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-3 text-xs">
        <select aria-label="Filter by domain" value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-md bg-white">
          <option value="All">All Domains</option>
          {RISK_DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select aria-label="Filter by country" value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-md bg-white">
          <option value="All">All Countries</option>
          {TARGET_COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select aria-label="Filter by verification status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-md bg-white">
          <option value="All">All Statuses</option>
          <option value="Unverified">Unverified</option>
          <option value="Under legal review">Under legal review</option>
          <option value="Verified with source">Verified with source</option>
        </select>
        <span className="ml-auto font-mono text-slate-500">
          Showing {filteredRisks.length} of {risks.length}
        </span>
      </div>

      {filteredRisks.length === 0 ? (
        <EmptyState
          title={risks.length === 0 ? 'No risk entries logged yet' : 'No risks match your active filters'}
          description="Document country-specific regulatory, liability, privacy, refund, and hospital credentialing risks before scaling."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <th className="py-3 px-4 text-left font-medium">Risk</th>
                <th className="py-3 px-3 text-left font-medium">Domain</th>
                <th className="py-3 px-3 text-left font-medium">Country</th>
                <th className="py-3 px-3 text-left font-medium">Likelihood / Impact</th>
                <th className="py-3 px-3 text-left font-medium">Verification</th>
                <th className="py-3 px-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRisks.map((r) => {
                const overdue = isRiskReviewOverdue(r);
                return (
                  <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{r.title}</span>
                        {overdue && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-amber-100 text-amber-900 border border-amber-200">
                            Review overdue (90d+)
                          </span>
                        )}
                      </div>
                      {r.mitigationPlan && <div className="text-xs text-slate-600 mt-0.5">Mitigation: {r.mitigationPlan}</div>}
                      {r.sourceCitation && <div className="text-xs text-slate-400 mt-0.5">{r.sourceCitation}</div>}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600">{r.domain}</td>
                    <td className="py-3 px-3 text-xs text-slate-600">{r.country}</td>
                    <td className="py-3 px-3 text-xs font-medium text-slate-800">{r.likelihood} / {r.impact}</td>
                    <td className="py-3 px-3 text-xs text-slate-600">{r.verificationStatus}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canEditResearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(r);
                            setDomain(r.domain);
                            setCountry(r.country);
                            setTitle(r.title);
                            setDescription(r.description || '');
                            setLikelihood(r.likelihood);
                            setImpact(r.impact);
                            setMitigationPlan(r.mitigationPlan || '');
                            setSourceCitation(r.sourceCitation || '');
                            setVerificationStatus(r.verificationStatus);
                            setShowForm(true);
                          }}
                          className="text-xs text-blue-700 hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                      {isFounder && (
                        <button
                          type="button"
                          aria-label={`Delete ${r.title}`}
                          onClick={() => setDeleteTarget(r)}
                          className="p-1 ml-2 text-slate-400 hover:text-red-700 cursor-pointer"
                        >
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
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete risk entry?"
        message={`Permanently remove "${deleteTarget?.title}" from the Risk & Compliance Register?`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={async () => {
          if (!member || !deleteTarget) return;
          try {
            await deleteProjectDoc(member, 'riskRegister', deleteTarget.id, deleteTarget.title);
            pushToast('Risk deleted.', 'success');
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

