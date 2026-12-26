import React, { useMemo, useState } from 'react';
import { Copy, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { ROLE_LABELS } from '../lib/constants';
import { formatErrorMessage } from '../lib/firebase';
import {
  buildRolePermissionMatrix,
  computeMemberWorkloads,
  filterRoleChangeLogs,
} from '../lib/workspaceInsights';
import {
  createTeamInvite,
  revokeInvite,
  updateMemberRoleAdmin,
} from '../services/firestoreService';
import { KpiCard, PageHeader, TableScrollShell } from '../components/ui';
import type { AccountStatus, UserRole } from '../types/models';

export function TeamManagementView() {
  const { member: actor } = useAuth();
  const {
    teamMembers,
    invites,
    tasks,
    stepWorkflows,
    providers,
    activityLogs,
    isFounder1,
    pushToast,
  } = useWorkspace();

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Exclude<UserRole, 'pending'>>('researcher');
  const [inviteResp, setInviteResp] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const workloads = useMemo(
    () =>
      computeMemberWorkloads({
        teamMembers,
        tasks,
        stepWorkflows,
        providers,
      }),
    [teamMembers, tasks, stepWorkflows, providers]
  );

  const permissionMatrix = useMemo(() => buildRolePermissionMatrix(), []);
  const roleHistory = useMemo(() => filterRoleChangeLogs(activityLogs).slice(0, 12), [activityLogs]);

  const activeCount = teamMembers.filter((tm) => tm.status === 'active' && tm.role !== 'pending').length;
  const pendingCount = teamMembers.filter((tm) => tm.role === 'pending').length;
  const openTasksTotal = workloads.reduce((acc, w) => acc + w.activeTasks, 0);
  const overdueStepsTotal = workloads.reduce((acc, w) => acc + w.overdueSteps, 0);

  const handleCopyInviteLink = async (email?: string, role?: string) => {
    const url = window.location.origin;
    const message = email
      ? `You have been invited to MedTravel Intelligence (${ROLE_LABELS[(role || 'researcher') as UserRole] || role}). Sign in with ${email} at ${url}`
      : url;
    try {
      await navigator.clipboard.writeText(message);
      pushToast('Invite link copied to clipboard.', 'success');
    } catch {
      pushToast('Could not access clipboard. Share your workspace URL manually.', 'error');
    }
  };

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
      pushToast('Team invitation recorded. Copy the invite link to share access.', 'success');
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
        description="Assign permissions, track member workload across steps and tasks, copy invite links, and audit role changes."
        actions={
          <button
            type="button"
            onClick={() => void handleCopyInviteLink()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-4 h-4" /> Copy Workspace Link
          </button>
        }
      />

      {/* Team Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Active Members" value={String(activeCount)} sub={`${teamMembers.length} total registered`} />
        <KpiCard
          label="Pending Approval"
          value={String(pendingCount)}
          sub={pendingCount > 0 ? 'Assign role below' : 'All accounts reviewed'}
          tone={pendingCount > 0 ? 'warning' : 'neutral'}
          metaLabel="Access"
        />
        <KpiCard label="Open Assigned Tasks" value={String(openTasksTotal)} sub="Across active members" />
        <KpiCard
          label="Overdue Guided Steps"
          value={String(overdueStepsTotal)}
          sub={overdueStepsTotal > 0 ? 'Needs founder follow-up' : 'All steps on schedule'}
          tone={overdueStepsTotal > 0 ? 'danger' : 'actual'}
          metaLabel="Schedule"
        />
      </div>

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
            After inviting, copy the invite link below and ask the member to sign in with Google (or verified email), then activate their role.
          </p>
        </form>
      )}

      {/* Member Workload & Directory Table */}
      <TableScrollShell>
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Member Directory &amp; Live Workload ({teamMembers.length})</h2>
        </div>
        <table className="w-full text-sm border-collapse min-w-[880px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
              <th className="py-3 px-4 text-left font-medium">Name</th>
              <th className="py-3 px-3 text-left font-medium">Role</th>
              <th className="py-3 px-3 text-left font-medium">Status</th>
              <th className="py-3 px-3 text-right font-medium">Open Tasks</th>
              <th className="py-3 px-3 text-right font-medium">Done</th>
              <th className="py-3 px-3 text-right font-medium">Steps Owned</th>
              <th className="py-3 px-3 text-right font-medium">Hospitals</th>
              <th className="py-3 px-4 text-left font-medium">Last Login</th>
            </tr>
          </thead>
          <tbody>
            {teamMembers.map((tm) => {
              const wl = workloads.find((w) => w.uid === tm.uid);
              return (
                <tr key={tm.uid} className="border-b border-slate-100 hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{tm.displayName}</div>
                    {tm.responsibilities && (
                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">{tm.responsibilities}</div>
                    )}
                  </td>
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
                  <td className="py-3 px-3 text-xs font-mono tabular-nums text-right text-slate-900">
                    {wl?.activeTasks ?? 0}
                  </td>
                  <td className="py-3 px-3 text-xs font-mono tabular-nums text-right text-emerald-700">
                    {wl?.completedTasks ?? 0}
                  </td>
                  <td className="py-3 px-3 text-xs font-mono tabular-nums text-right">
                    <span className="text-slate-900">{wl?.assignedSteps ?? 0}</span>
                    {(wl?.overdueSteps ?? 0) > 0 && (
                      <span className="ml-1 text-red-700 font-semibold">({wl?.overdueSteps} late)</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-xs font-mono tabular-nums text-right text-slate-700">
                    {wl?.assignedHospitals ?? 0}
                  </td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">
                    {tm.lastLoginAt?.toDate ? tm.lastLoginAt.toDate().toLocaleString() : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableScrollShell>

      {/* Pending Invites */}
      {isFounder1 && invites.length > 0 && (
        <TableScrollShell>
          <div className="px-5 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Recorded Invitations</h2>
          </div>
          <table className="w-full text-sm border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <th className="py-3 px-4 text-left font-medium">Email</th>
                <th className="py-3 px-3 text-left font-medium">Intended Role</th>
                <th className="py-3 px-3 text-left font-medium">Status</th>
                <th className="py-3 px-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {invites.map((inv) => (
                <tr key={inv.id} className="border-b border-slate-100">
                  <td className="py-3 px-4 text-xs font-mono text-slate-800">{inv.email}</td>
                  <td className="py-3 px-3 text-xs text-slate-700">{ROLE_LABELS[inv.role]}</td>
                  <td className="py-3 px-3 text-xs text-slate-600 capitalize">{inv.status}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                    {inv.status === 'invited' && (
                      <button
                        type="button"
                        onClick={() => void handleCopyInviteLink(inv.email, inv.role)}
                        className="text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer"
                      >
                        Copy Invite Link
                      </button>
                    )}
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
        </TableScrollShell>
      )}

      {/* Role Permission Matrix */}
      <TableScrollShell>
        <div className="px-5 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Role Permission Matrix</h2>
          <p className="text-xs text-slate-500 mt-0.5">Matches live Firestore security rules and investor privacy blocks.</p>
        </div>
        <table className="w-full text-xs border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="py-3 px-4 text-left font-medium">Capability</th>
              <th className="py-3 px-3 text-left font-medium">Founder 1</th>
              <th className="py-3 px-3 text-left font-medium">Founder 2</th>
              <th className="py-3 px-3 text-left font-medium">Co-founder</th>
              <th className="py-3 px-3 text-left font-medium">Researcher</th>
              <th className="py-3 px-4 text-left font-medium">Investor</th>
            </tr>
          </thead>
          <tbody>
            {permissionMatrix.map((row) => (
              <tr key={row.capability} className="border-b border-slate-100">
                <td className="py-2.5 px-4 font-medium text-slate-800">{row.capability}</td>
                <td className="py-2.5 px-3 text-slate-700">{row.founder_1}</td>
                <td className="py-2.5 px-3 text-slate-700">{row.founder_2}</td>
                <td className="py-2.5 px-3 text-slate-700">{row.co_founder}</td>
                <td className="py-2.5 px-3 text-slate-700">{row.researcher}</td>
                <td className="py-2.5 px-4 text-slate-500">{row.investor}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScrollShell>

      {/* Role Change History */}
      <TableScrollShell>
        <div className="px-5 py-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Recent Role &amp; Invitation History</h2>
        </div>
        {roleHistory.length === 0 ? (
          <div className="p-5 text-xs text-slate-500">No role updates or invitations recorded yet.</div>
        ) : (
          <table className="w-full text-xs border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 text-left font-medium">Timestamp</th>
                <th className="py-2.5 px-3 text-left font-medium">By</th>
                <th className="py-2.5 px-3 text-left font-medium">Action</th>
                <th className="py-2.5 px-3 text-left font-medium">Target</th>
                <th className="py-2.5 px-4 text-left font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {roleHistory.map((log) => (
                <tr key={log.id} className="border-b border-slate-100">
                  <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                    {log.createdAt?.toDate ? log.createdAt.toDate().toLocaleString() : 'Pending...'}
                  </td>
                  <td className="py-2.5 px-3 text-slate-800 font-medium">{log.actorName}</td>
                  <td className="py-2.5 px-3 text-slate-700">{log.action}</td>
                  <td className="py-2.5 px-3 text-slate-600">{log.recordName}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600">{log.newValue || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableScrollShell>
    </div>
  );
}
