import React, { useMemo, useState } from 'react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { ROLE_LABELS } from '../lib/constants';
import { EmptyState, PageHeader } from '../components/ui';

export function ActivityLogView() {
  const { activityLogs } = useWorkspace();
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activityLogs;
    return activityLogs.filter(
      (l) =>
        l.actorName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.recordName.toLowerCase().includes(q) ||
        l.recordType.toLowerCase().includes(q)
    );
  }, [activityLogs, search]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity & Audit Log"
        description="Immutable append-only history attributing every change to the authenticated team member, role, and timestamp."
      />

      <div className="bg-white border border-slate-200 rounded-lg p-3">
        <input
          type="search"
          aria-label="Filter activity log"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by team member, action, or record..."
          className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No activity recorded yet"
          description="Changes to financial assumptions, research entries, uploaded documents, providers, and roles appear here automatically."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                <th className="py-3 px-4 text-left font-medium">Timestamp</th>
                <th className="py-3 px-3 text-left font-medium">Authenticated User</th>
                <th className="py-3 px-3 text-left font-medium">Action</th>
                <th className="py-3 px-3 text-left font-medium">Record</th>
                <th className="py-3 px-4 text-left font-medium">Previous → New Value</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((log) => (
                <tr key={log.id} className="border-b border-slate-100 hover:bg-slate-50/70 align-top">
                  <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">
                    {log.createdAt?.toDate ? log.createdAt.toDate().toLocaleString() : 'Pending...'}
                  </td>
                  <td className="py-3 px-3 text-xs">
                    <div className="font-semibold text-slate-900">{log.actorName}</div>
                    <div className="text-slate-500">
                      {ROLE_LABELS[log.actorRole as keyof typeof ROLE_LABELS] || log.actorRole}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-xs font-medium text-slate-800">{log.action}</td>
                  <td className="py-3 px-3 text-xs text-slate-600">
                    <div>{log.recordName}</div>
                    <div className="text-slate-400">{log.recordType}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 font-mono">
                    {log.previousValue || log.newValue
                      ? `${log.previousValue || '—'} → ${log.newValue || '—'}`
                      : '—'}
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
