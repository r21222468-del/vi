import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { usePreferences } from '../contexts/PreferencesContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { ROLE_LABELS } from '../lib/constants';
import { firebasePublicConfig, formatErrorMessage } from '../lib/firebase';
import { updateOwnProfile } from '../services/firestoreService';
import { DataImportBackupPanel } from '../components/DataImportBackupPanel';
import { PageHeader } from '../components/ui';

export function SettingsView() {
  const { user, profile, member, refreshProfile } = useAuth();
  const { density, setDensity } = usePreferences();
  const { serverStatus, pushToast } = useWorkspace();
  const [displayName, setDisplayName] = useState(member?.displayName || '');
  const [responsibilities, setResponsibilities] = useState(member?.responsibilities || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !displayName.trim()) return;
    setSaving(true);
    try {
      await updateOwnProfile(user.uid, { displayName, responsibilities });
      await refreshProfile();
      pushToast('Profile updated.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & Integrations"
        description="Manage your authenticated profile and inspect Firebase, Vercel, Gemini, and Firecrawl integration readiness."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Your Profile</h2>
          <div className="text-xs text-slate-500">
            Email: <span className="font-mono text-slate-800">{profile?.email || user?.email}</span> · Role:{' '}
            <span className="font-medium text-slate-800">{member ? ROLE_LABELS[member.role] : '—'}</span>
          </div>
          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 mb-1">Display name</label>
            <input id="prof-name" required value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={120} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div>
            <label htmlFor="prof-resp" className="block text-xs font-medium text-slate-700 mb-1">Responsibilities</label>
            <textarea id="prof-resp" rows={3} value={responsibilities} onChange={(e) => setResponsibilities(e.target.value)} maxLength={400} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer">
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>

        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Firebase Project Configuration</h2>
            <div className="font-mono text-xs bg-slate-50 border border-slate-200 rounded-md p-3 space-y-1.5 text-slate-700 break-all">
              <div>projectId: {firebasePublicConfig.projectId}</div>
              <div>authDomain: {firebasePublicConfig.authDomain}</div>
              <div>firestoreDatabaseId: {firebasePublicConfig.firestoreDatabaseId}</div>
              <div>storageBucket: {firebasePublicConfig.storageBucket}</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Display Density</h2>
            <p className="text-xs text-slate-600">
              Choose how tightly data tables and audit logs are spaced in this browser.
            </p>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-md" role="group" aria-label="Table density preference">
              {(['comfortable', 'compact'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setDensity(mode);
                    pushToast(`Switched tables to ${mode} view.`, 'info');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded capitalize cursor-pointer transition-colors ${
                    density === mode ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">Server-Side Research Integrations</h2>
            <p className="text-xs text-slate-600">
              API credentials remain exclusively in server-side environment variables and are never sent to the browser.
            </p>
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between py-2 border-b border-slate-100">
                <span className="text-slate-700">Google Gemini API (Five-Agent Analysis)</span>
                <span className={`text-xs font-medium ${serverStatus.geminiConfigured ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {serverStatus.geminiConfigured ? 'Configured on server' : 'Add GEMINI_API_KEY in Secrets'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-700">Firecrawl API (Research Queue Extraction)</span>
                <span className={`text-xs font-medium ${serverStatus.firecrawlConfigured ? 'text-emerald-700' : 'text-slate-500'}`}>
                  {serverStatus.firecrawlConfigured ? 'Configured on server' : 'Optional · FIRECRAWL_API_KEY'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <DataImportBackupPanel />
    </div>
  );
}
