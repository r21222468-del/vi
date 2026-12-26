import React, { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { ROLE_LABELS } from '../lib/constants';
import { formatErrorMessage } from '../lib/firebase';
import {
  createTeamInvite,
  revokeInvite,
  updateMemberRoleAdmin,
} from '../services/firestoreService';
import { PageHeader } from '../components/ui';
import type { AccountStatus, UserRole } from '../types/models';

export function TeamManagementView() {
  const { member: actor } = useAuth();
  const { teamMembers, invites, isFounder1, pushToast } = useWorkspace();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<UserRole, 'pending'>>('researcher');
  const [inviteResp, setInviteResp] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor || !isFounder1 || !inviteEmail.trim()) return;
    setSubmitting(true);
    try {
      await createTeamInvite({
        actor,
        email: inviteEmail,
        role: inviteRole,
        responsibilities: inviteResp,
      });
      setInviteEmail('');
      setInviteResp('');
      pushToast('Team invitation recorded. Share the workspace URL so they can register and verify their email.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleUpdate = async (
    targetUid: string,
    targetName: string,
    role: UserRole,
    status: AccountStatus,
    responsibilities: string
  ) => {
    if (!actor || !isFounder1) return;
    try {
      await updateMemberRoleAdmin({ actor, targetUid, targetName, role, status, responsibilities });
      pushToast(`Updated ${targetName} (${ROLE_LABELS[role]}, ${status}).`, 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team Management & Roles"
        description="Assign Founder 1, Founder 2, Co-founder, Researcher, or Investor permissions. All edits are strictly attributed to authenticated accounts."
      />

      {isFounder1 && (
        <form onSubmit={handleInvite} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Invite Team Member</h2>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label htmlFor="inv-email" className="block text-xs font-medium text-slate-700 mb-1">Email address</label>
              <input id="inv-email" type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="founder2@company.com" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div className="md:col-span-3">
              <label htmlFor="inv-role" className="block text-xs font-medium text-slate-700 mb-1">Role</label>
              <select id="inv-role" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as Exclude<UserRole, 'pending'>)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
                <option value="founder_1">Founder 1 (Admin)</option>
                <option value="founder_2">Founder 2</option>
                <option value="co_founder">Co-founder</option>
                <option value="researcher">Researcher</option>
                <option value="investor">Investor (Read-only)</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label htmlFor="inv-resp" className="block text-xs font-medium text-slate-700 mb-1">Assigned responsibilities</label>
              <input id="inv-resp" value={inviteResp} onChange={(e) => setInviteResp(e.target.value)} placeholder="Hospital partnerships, India..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
            </div>
            <div className="md:col-span-2">
              <button type="submit" disabled={submitting} className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer">
                <UserPlus className="w-4 h-4" /> Invite
              </button>
            </div>
          </div>
          <p className="text-xs text-slate-500">
            After inviting, ask the member to sign in with Google (or register with a verified email), then approve their role in the table below.
          </p>
        </form>
      )}

      {/* Team Directory Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Registered Workspace Members ({teamMembers.length})</h2>
        </div>
        <table className="w-full text-sm border-collapse min-w-[740px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
              <th className="py-3 px-4 text-left font-medium">Name</th>
              <th className="py-3 px-3 text-left font-medium">Role</th>
              <th className="py-3 px-3 text-left font-medium">Status</th>
              <th className="py-3 px-3 text-left font-medium">Responsibilities</th>
              <th className="py-3 px-4 text-left font-medium">Last Login</th>
            </tr>
          </thead>
          <tbody>
            {teamMembers.map((tm) => (
              <tr key={tm.uid} className="border-b border-slate-100 hover:bg-slate-50/70">
                <td className="py-3 px-4 font-semibold text-slate-900">{tm.displayName}</td>
                <td className="py-3 px-3 text-xs">
                  {isFounder1 ? (
                    <select
                      aria-label={`Role for ${tm.displayName}`}
                      value={tm.role}
                      onChange={(e) =>
                        void handleRoleUpdate(tm.uid, tm.displayName, e.target.value as UserRole, tm.status, tm.responsibilities || '')
                      }
                      className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                    >
                      <option value="pending">Pending Approval</option>
                      <option value="founder_1">Founder 1 (Admin)</option>
                      <option value="founder_2">Founder 2</option>
                      <option value="co_founder">Co-founder</option>
                      <option value="researcher">Researcher</option>
                      <option value="investor">Investor (Read-only)</option>
                    </select>
                  ) : (
                    <span>{ROLE_LABELS[tm.role]}</span>
                  )}
                </td>
                <td className="py-3 px-3 text-xs">
                  {isFounder1 && tm.uid !== actor?.uid ? (
                    <select
                      aria-label={`Account status for ${tm.displayName}`}
                      value={tm.status}
                      onChange={(e) =>
                        void handleRoleUpdate(tm.uid, tm.displayName, tm.role, e.target.value as AccountStatus, tm.responsibilities || '')
                      }
                      className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                    >
                      <option value="active">Active</option>
                      <option value="deactivated">Deactivated</option>
                    </select>
                  ) : (
                    <span className={tm.status === 'active' ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                      {tm.status}
                    </span>
                  )}
                </td>
                <td className="py-3 px-3 text-xs text-slate-600">{tm.responsibilities || '—'}</td>
                <td className="py-3 px-4 text-xs font-mono text-slate-500">
                  {tm.lastLoginAt?.toDate ? tm.lastLoginAt.toDate().toLocaleString() : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pending Invites */}
      {isFounder1 && invites.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <div className="px-5 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Recorded Invitations</h2>
          </div>
          <table className="w-full text-sm border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <th className="py-3 px-4 text-left font-medium">Email</th>
                <th className="py-3 px-3 text-left font-medium">Intended Role</th>
                <th className="py-3 px-3 text-left font-medium">Status</th>
                <th className="py-3 px-4 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {invites.map((inv) => (
                <tr key={inv.id} className="border-b border-slate-100">
                  <td className="py-3 px-4 text-xs font-mono text-slate-800">{inv.email}</td>
                  <td className="py-3 px-3 text-xs text-slate-700">{ROLE_LABELS[inv.role]}</td>
                  <td className="py-3 px-3 text-xs text-slate-600">{inv.status}</td>
                  <td className="py-3 px-4 text-right">
                    {inv.status === 'invited' && actor && (
                      <button
                        type="button"
                        onClick={() => void revokeInvite(actor, inv.id, inv.email).then(() => pushToast('Invite revoked.', 'info'))}
                        className="text-xs text-red-700 hover:underline cursor-pointer"
                      >
                        Revoke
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
