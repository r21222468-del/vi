import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { RISK_DOMAINS, TARGET_COUNTRIES } from '../lib/constants';
import { formatErrorMessage } from '../lib/firebase';
import { deleteProjectDoc, saveRiskEntry } from '../services/firestoreService';
import { EmptyState, PageHeader } from '../components/ui';
import type { RiskEntry, RiskVerificationStatus } from '../types/models';

export function RiskComplianceView() {
  const { member } = useAuth();
  const { risks, canEditResearch, isFounder, pushToast } = useWorkspace();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<RiskEntry | null>(null);
  const [domain, setDomain] = useState<string>(RISK_DOMAINS[0]);
  const [country, setCountry] = useState<string>('United States');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [likelihood, setLikelihood] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [impact, setImpact] = useState<'Low' | 'Medium' | 'High'>('High');
  const [mitigationPlan, setMitigationPlan] = useState('');
  const [sourceCitation, setSourceCitation] = useState('');
  const [verificationStatus, setVerificationStatus] = useState<RiskVerificationStatus>('Unverified');
  const [saving, setSaving] = useState(false);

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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Risk & Compliance Register"
        description="Track regulatory uncertainty, cross-border healthcare laws, liability, privacy, and credentialing risks with authoritative citations."
        actions={
          canEditResearch && (
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setTitle('');
                setShowForm(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" /> Log Risk
            </button>
          )
        }
      />

      <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-xs text-amber-950 leading-relaxed">
        <strong>Scope &amp; Legal Notice:</strong> Legal findings recorded here are research notes, not verified legal
        advice. Confirm cross-border referral rules, medical advertising restrictions, and data protection laws with
        qualified counsel. Do not collect patient diagnoses, medical records, or PHI in this platform.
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
              <select id="rsk-like" value={likelihood} onChange={(e) => setLikelihood(e.target.value as 'Low' | 'Medium' | 'High')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option>
              </select>
            </div>
            <div>
              <label htmlFor="rsk-imp" className="block text-xs font-medium text-slate-700 mb-1">Impact</label>
              <select id="rsk-imp" value={impact} onChange={(e) => setImpact(e.target.value as 'Low' | 'Medium' | 'High')} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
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
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md cursor-pointer">Save Risk</button>
          </div>
        </form>
      )}

      {risks.length === 0 ? (
        <EmptyState
          title="No risk entries logged yet"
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
              {risks.map((r) => (
                <tr key={r.id} className="border-b border-slate-100 hover:bg-slate-50/70 align-top">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{r.title}</div>
                    {r.sourceCitation && <div className="text-xs text-slate-500 mt-0.5">{r.sourceCitation}</div>}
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
                    {isFounder && member && (
                      <button
                        type="button"
                        aria-label={`Delete ${r.title}`}
                        onClick={() => void deleteProjectDoc(member, 'riskRegister', r.id, r.title).then(() => pushToast('Risk deleted.', 'success'))}
                        className="p-1 ml-2 text-slate-400 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
