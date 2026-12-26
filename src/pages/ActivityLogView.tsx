import React, { useMemo, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { ROLE_LABELS } from '../lib/constants';
import { activityLogsToCsv, downloadCsv } from '../lib/exports';
import { filterActivityLogs } from '../lib/workspaceInsights';
import { EmptyState, PageHeader, TableScrollShell } from '../components/ui';

export function ActivityLogView() {
  const { activityLogs, teamMembers, pushToast } = useWorkspace();
  const [search, setSearch] = useState('');
  const [actorUid, setActorUid] = useState('all');
  const [recordType, setRecordType] = useState('all');
  const [dateRange, setDateRange] = useState<'all' | 'today' | '7d' | '30d' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const recordTypes = useMemo(
    () => Array.from(new Set(activityLogs.map((l) => l.recordType))).sort(),
    [activityLogs]
  );

  const actorOptions = useMemo(() => {
    const map = new Map<string, string>();
    teamMembers.forEach((tm) => map.set(tm.uid, tm.displayName));
    activityLogs.forEach((l) => {
      if (!map.has(l.actorUid)) map.set(l.actorUid, l.actorName);
    });
    return Array.from(map.entries());
  }, [teamMembers, activityLogs]);

  const filtered = useMemo(
    () =>
      filterActivityLogs(activityLogs, {
        search,
        actorUid,
        recordType,
        dateRange,
        fromDate,
        toDate,
      }),
    [activityLogs, search, actorUid, recordType, dateRange, fromDate, toDate]
  );

  const hasFilters = search.trim() !== '' || actorUid !== 'all' || recordType !== 'all' || dateRange !== 'all';

  const resetFilters = () => {
    setSearch('');
    setActorUid('all');
    setRecordType('all');
    setDateRange('all');
    setFromDate('');
    setToDate('');
  };

  const handleExportCsv = () => {
    if (filtered.length === 0) return;
    downloadCsv(
      `medtravel-activity-log-${new Date().toISOString().slice(0, 10)}.csv`,
      activityLogsToCsv(filtered)
    );
    pushToast(`Exported ${filtered.length} audit log row${filtered.length === 1 ? '' : 's'} to CSV.`, 'success');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Activity & Audit Log"
        description="Immutable append-only history attributing every change to the authenticated team member, module, role, and timestamp."
        actions={
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" /> Export CSV ({filtered.length})
          </button>
        }
      />

      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          <input
            type="search"
            aria-label="Filter activity log"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by team member, action, record, or value..."
            className="lg:col-span-5 px-3 py-1.5 text-sm border border-slate-300 rounded-md"
          />

          <select
            aria-label="Filter by team member"
            value={actorUid}
            onChange={(e) => setActorUid(e.target.value)}
            className="lg:col-span-3 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-800"
          >
            <option value="all">All team members</option>
            {actorOptions.map(([uid, name]) => (
              <option key={uid} value={uid}>
                {name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by module"
            value={recordType}
            onChange={(e) => setRecordType(e.target.value)}
            className="lg:col-span-2 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-800"
          >
            <option value="all">All modules</option>
            {recordTypes.map((rt) => (
              <option key={rt} value={rt}>
                {rt}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by date range"
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as 'all' | 'today' | '7d' | '30d' | 'custom')}
            className="lg:col-span-2 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-800"
          >
            <option value="all">All time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="custom">Custom range</option>
          </select>
        </div>

        {(dateRange === 'custom' || hasFilters) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            {dateRange === 'custom' ? (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <label className="inline-flex items-center gap-1.5">
                  From
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5">
                  To
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                  />
                </label>
              </div>
            ) : (
              <span className="text-xs text-slate-500 tabular-nums">
                Showing {filtered.length} of {activityLogs.length} audit entries
              </span>
            )}
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title={hasFilters ? 'No matching activity records' : 'No activity recorded yet'}
          description={
            hasFilters
              ? 'Try widening your date range, switching modules, or clearing the search filter.'
              : 'Changes to financial assumptions, research entries, uploaded documents, providers, and roles appear here automatically.'
          }
          actionLabel={hasFilters ? 'Clear filters' : undefined}
          onAction={hasFilters ? resetFilters : undefined}
        />
      ) : (
        <TableScrollShell>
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
        </TableScrollShell>
      )}
    </div>
  );
}
