import React, { useMemo, useState } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { formatErrorMessage } from '../lib/firebase';
import { sanitizeExternalUrl } from '../lib/metrics';
import {
  deleteProjectDoc,
  saveCompetitorProfile,
  seedInitialCompetitorTargets,
} from '../services/firestoreService';
import { ConfirmDialog, EmptyState, PageHeader } from '../components/ui';
import type { CompetitorProfile } from '../types/models';

const BLANK_COMP = {
  companyName: '',
  website: '',
  headquarters: 'Not publicly disclosed',
  targetMarkets: 'Not publicly disclosed',
  services: '',
  businessModel: 'Not publicly disclosed',
  hospitalNetwork: 'Not publicly disclosed',
  estimatedPricing: 'Not publicly disclosed',
  publicFunding: 'Not publicly disclosed',
  publicRevenue: 'Not publicly disclosed',
  marketingChannels: '',
  strengths: '',
  weaknesses: '',
  sourceCitations: '',
  lastResearchDate: new Date().toISOString().slice(0, 10),
};

export function CompetitorIntelView() {
  const { member } = useAuth();
  const { competitors, canEditResearch, isFounder, pushToast } = useWorkspace();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<CompetitorProfile | null>(null);
  const [form, setForm] = useState(BLANK_COMP);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CompetitorProfile | null>(null);

  const completenessData = useMemo(() => {
    const fields: Array<keyof CompetitorProfile> = [
      'headquarters',
      'targetMarkets',
      'services',
      'businessModel',
      'hospitalNetwork',
      'estimatedPricing',
      'publicFunding',
      'publicRevenue',
      'marketingChannels',
      'strengths',
      'weaknesses',
      'sourceCitations',
    ];
    return competitors.map((c) => {
      const filled = fields.filter((f) => {
        const val = String(c[f] || '').trim();
        return val && val !== 'Not publicly disclosed' && val !== 'Requires research verification';
      }).length;
      return { name: c.companyName, researchedFields: filled, totalFields: fields.length };
    });
  }, [competitors]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !canEditResearch) return;
    setSaving(true);
    try {
      await saveCompetitorProfile(member, form, editing?.id);
      pushToast(editing ? 'Competitor updated.' : 'Competitor added.', 'success');
      setShowForm(false);
      setEditing(null);
      setForm(BLANK_COMP);
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (c: CompetitorProfile) => {
    setEditing(c);
    setForm({
      companyName: c.companyName,
      website: c.website || '',
      headquarters: c.headquarters || 'Not publicly disclosed',
      targetMarkets: c.targetMarkets || 'Not publicly disclosed',
      services: c.services || '',
      businessModel: c.businessModel || 'Not publicly disclosed',
      hospitalNetwork: c.hospitalNetwork || 'Not publicly disclosed',
      estimatedPricing: c.estimatedPricing || 'Not publicly disclosed',
      publicFunding: c.publicFunding || 'Not publicly disclosed',
      publicRevenue: c.publicRevenue || 'Not publicly disclosed',
      marketingChannels: c.marketingChannels || '',
      strengths: c.strengths || '',
      weaknesses: c.weaknesses || '',
      sourceCitations: c.sourceCitations || '',
      lastResearchDate: c.lastResearchDate || new Date().toISOString().slice(0, 10),
    });
    setShowForm(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Competitor Intelligence"
        description="Track verified competitor disclosures. Unverified revenue, funding, or market share figures remain marked Not publicly disclosed."
        actions={
          canEditResearch && (
            <>
              {competitors.length === 0 && member && (
                <button
                  type="button"
                  onClick={() => void seedInitialCompetitorTargets(member).then(() => pushToast('Added 5 initial research targets (unverified placeholders).', 'success')).catch((e) => pushToast(formatErrorMessage(e), 'error'))}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  Load 5 Research Targets
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setForm(BLANK_COMP);
                  setShowForm(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add Competitor
              </button>
            </>
          )
        }
      />

      {showForm && (
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">{editing ? 'Update Competitor Profile' : 'Add Competitor'}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(
              [
                ['companyName', 'Company name *'],
                ['website', 'Website URL'],
                ['headquarters', 'Headquarters'],
                ['targetMarkets', 'Target markets'],
                ['businessModel', 'Business model'],
                ['hospitalNetwork', 'Hospital network'],
                ['estimatedPricing', 'Estimated pricing (when sourced)'],
                ['publicFunding', 'Public funding disclosure'],
                ['publicRevenue', 'Public revenue disclosure'],
                ['marketingChannels', 'Marketing channels'],
                ['lastResearchDate', 'Last research date'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label htmlFor={`cmp-${key}`} className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
                <input
                  id={`cmp-${key}`}
                  type={key === 'lastResearchDate' ? 'date' : 'text'}
                  required={key === 'companyName'}
                  value={form[key]}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cmp-services" className="block text-xs font-medium text-slate-700 mb-1">Services offered</label>
              <textarea id="cmp-services" rows={2} value={form.services} onChange={(e) => setForm((f) => ({ ...f, services: e.target.value }))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label htmlFor="cmp-cite" className="block text-xs font-medium text-slate-700 mb-1">Source citations</label>
              <textarea id="cmp-cite" rows={2} value={form.sourceCitations} onChange={(e) => setForm((f) => ({ ...f, sourceCitations: e.target.value }))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label htmlFor="cmp-str" className="block text-xs font-medium text-slate-700 mb-1">Strengths</label>
              <textarea id="cmp-str" rows={2} value={form.strengths} onChange={(e) => setForm((f) => ({ ...f, strengths: e.target.value }))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div>
              <label htmlFor="cmp-wk" className="block text-xs font-medium text-slate-700 mb-1">Weaknesses</label>
              <textarea id="cmp-wk" rows={2} value={form.weaknesses} onChange={(e) => setForm((f) => ({ ...f, weaknesses: e.target.value }))} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md cursor-pointer">
              {saving ? 'Saving...' : 'Save Competitor'}
            </button>
          </div>
        </form>
      )}

      {competitors.length === 0 ? (
        <EmptyState
          title="No competitor profiles tracked yet"
          description="Load the 5 suggested initial research targets (Vaidam Health, Medical Tourism Corporation, Bookimed, PlacidWay, MediGence) or add your own."
        />
      ) : (
        <>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h3 className="text-sm font-semibold text-slate-900">Research Completeness Map</h3>
            <p className="text-xs text-slate-500 mt-0.5">Verified fields documented per competitor out of 12 profile attributes</p>
            <div className="h-56 mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={completenessData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 12]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="researchedFields" name="Verified Fields" fill="#1d4ed8" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="py-3 px-4 text-left font-medium">Company</th>
                  <th className="py-3 px-3 text-left font-medium">HQ &amp; Markets</th>
                  <th className="py-3 px-3 text-left font-medium">Business Model</th>
                  <th className="py-3 px-3 text-left font-medium">Public Funding</th>
                  <th className="py-3 px-3 text-left font-medium">Public Revenue</th>
                  <th className="py-3 px-3 text-left font-medium">Last Researched</th>
                  <th className="py-3 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {competitors.map((c) => {
                  const safe = sanitizeExternalUrl(c.website);
                  return (
                    <tr key={c.id} className="border-b border-slate-100 hover:bg-slate-50/70 align-top">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{c.companyName}</div>
                        {safe && (
                          <a href={safe} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-700 hover:underline inline-flex items-center gap-1 mt-0.5">
                            Website <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        <div>{c.headquarters || 'Not publicly disclosed'}</div>
                        <div className="text-slate-400 mt-0.5">{c.targetMarkets || '—'}</div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700">{c.businessModel || 'Not publicly disclosed'}</td>
                      <td className="py-3 px-3 text-xs text-slate-700">{c.publicFunding || 'Not publicly disclosed'}</td>
                      <td className="py-3 px-3 text-xs text-slate-700">{c.publicRevenue || 'Not publicly disclosed'}</td>
                      <td className="py-3 px-3 text-xs font-mono text-slate-600">{c.lastResearchDate || 'Pending'}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canEditResearch && (
                          <button type="button" onClick={() => openEdit(c)} className="text-xs text-blue-700 hover:underline cursor-pointer">Edit</button>
                        )}
                        {isFounder && (
                          <button type="button" aria-label={`Delete ${c.companyName}`} onClick={() => setDeleteTarget(c)} className="p-1 ml-2 text-slate-400 hover:text-red-700 cursor-pointer">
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
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete competitor profile?"
        message={`Remove ${deleteTarget?.companyName} from the competitor database?`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={async () => {
          if (!member || !deleteTarget) return;
          try {
            await deleteProjectDoc(member, 'competitorProfiles', deleteTarget.id, deleteTarget.companyName);
            pushToast('Competitor removed.', 'success');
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
