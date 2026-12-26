import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { PROVIDER_STATUSES } from '../lib/constants';
import { downloadCsv, exportProvidersToExcel, providersToCsv } from '../lib/exports';
import { formatErrorMessage } from '../lib/firebase';
import { deleteProjectDoc, saveProviderProfile } from '../services/firestoreService';
import { ConfirmDialog, EmptyState, PageHeader } from '../components/ui';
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
  const { providers, teamMembers, canEditResearch, isFounder, pushToast } = useWorkspace();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ProviderProfile | null>(null);
  const [form, setForm] = useState(BLANK_PROVIDER);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProviderProfile | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return providers.filter((p) => {
      if (statusFilter !== 'All' && p.partnershipStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        (p.specialties || '').toLowerCase().includes(q)
      );
    });
  }, [providers, search, statusFilter]);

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

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap gap-3">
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

      {filtered.length === 0 ? (
        <EmptyState
          title="No provider records yet"
          description="Track Indian hospital international desks, published pricing, and partnership negotiations here."
          actionLabel={canEditResearch ? 'Add First Hospital' : undefined}
          onAction={canEditResearch ? () => { setEditing(null); setForm(BLANK_PROVIDER); setShowForm(true); } : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <th className="py-3 px-4 text-left font-medium">Hospital / Clinic</th>
                <th className="py-3 px-3 text-left font-medium">City</th>
                <th className="py-3 px-3 text-left font-medium">Specialties</th>
                <th className="py-3 px-3 text-left font-medium">Status</th>
                <th className="py-3 px-3 text-left font-medium">Owner</th>
                <th className="py-3 px-3 text-left font-medium">Follow-up</th>
                <th className="py-3 px-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-semibold text-slate-900">{p.name}</td>
                  <td className="py-3 px-3 text-xs text-slate-700">{p.city}</td>
                  <td className="py-3 px-3 text-xs text-slate-600">{p.specialties || '—'}</td>
                  <td className="py-3 px-3 text-xs font-medium text-slate-800">{p.partnershipStatus}</td>
                  <td className="py-3 px-3 text-xs text-slate-600">{p.assignedMemberName || '—'}</td>
                  <td className="py-3 px-3 text-xs font-mono text-slate-600">{p.followUpDate || '—'}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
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
              ))}
            </tbody>
          </table>
        </div>
      )}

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
