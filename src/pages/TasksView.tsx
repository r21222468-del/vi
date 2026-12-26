import React, { useState } from 'react';
import { GripVertical, Kanban, List, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { formatErrorMessage } from '../lib/firebase';
import { deleteProjectDoc, saveTaskItem } from '../services/firestoreService';
import { CommentThread } from '../components/CommentThread';
import { ConfirmDialog, EmptyState, PageHeader } from '../components/ui';
import type { TaskItem, TaskPriority, TaskStatus } from '../types/models';

const STATUSES: TaskStatus[] = ['Todo', 'In Progress', 'In Review', 'Done'];

export function TasksView() {
  const { member } = useAuth();
  const { tasks, teamMembers, canEditResearch, isFounder, pushToast } = useWorkspace();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Medium');
  const [assigneeUid, setAssigneeUid] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [selected, setSelected] = useState<TaskItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [viewMode, setViewMode] = useState<'board' | 'table'>('board');
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [dropCol, setDropCol] = useState<TaskStatus | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !canEditResearch || !title.trim()) return;
    setSaving(true);
    try {
      const assigned = teamMembers.find((m) => m.uid === assigneeUid);
      await saveTaskItem(member, {
        title,
        description,
        priority,
        status: 'Todo',
        dueDate,
        assigneeUid: assigned?.uid || member.uid,
        assigneeName: assigned?.displayName || member.displayName,
      });
      setTitle('');
      setDescription('');
      setDueDate('');
      pushToast('Task created.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (task: TaskItem, status: TaskStatus) => {
    if (!member || !canEditResearch || task.status === status) return;
    try {
      await saveTaskItem(
        member,
        {
          title: task.title,
          description: task.description,
          priority: task.priority,
          status,
          dueDate: task.dueDate,
          assigneeUid: task.assigneeUid,
          assigneeName: task.assigneeName,
        },
        task.id
      );
      pushToast(`Task moved to ${status}.`, 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    }
  };

  const handleDropOnColumn = (status: TaskStatus) => {
    setDropCol(null);
    if (!dragTaskId) return;
    const task = tasks.find((t) => t.id === dragTaskId);
    setDragTaskId(null);
    if (task) void changeStatus(task, status);
  };

  const priorityTone = (p: TaskPriority) =>
    p === 'High'
      ? 'bg-red-50 text-red-800 border-red-200'
      : p === 'Medium'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-slate-50 text-slate-600 border-slate-200';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tasks & Collaboration"
        description="Drag tasks across Kanban stages or switch to table view. Real-time updates sync to the whole team."
        actions={
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'board' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" /> Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" /> Table
            </button>
          </div>
        }
      />

      {canEditResearch && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label htmlFor="tsk-title" className="block text-xs font-medium text-slate-700 mb-1">Task title</label>
            <input id="tsk-title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Interview 3 US self-insured patients..." className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="tsk-pri" className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
            <select id="tsk-pri" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label htmlFor="tsk-ass" className="block text-xs font-medium text-slate-700 mb-1">Assignee</label>
            <select id="tsk-ass" value={assigneeUid} onChange={(e) => setAssigneeUid(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white">
              <option value="">Me</option>
              {teamMembers.map((m) => <option key={m.uid} value={m.uid}>{m.displayName}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label htmlFor="tsk-due" className="block text-xs font-medium text-slate-700 mb-1">Due date</label>
            <input id="tsk-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
          </div>
          <div className="md:col-span-2">
            <button type="submit" disabled={saving} className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer">
              <Plus className="w-4 h-4" /> Add Task
            </button>
          </div>
        </form>
      )}

      {tasks.length === 0 ? (
        <EmptyState
          title="No collaboration tasks yet"
          description="Create tasks above to coordinate market interviews, legal reviews, and hospital outreach."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {viewMode === 'board' ? (
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STATUSES.map((status) => {
                const col = tasks.filter((t) => t.status === status);
                const isOver = dropCol === status;
                return (
                  <div
                    key={status}
                    onDragOver={(e) => {
                      if (!canEditResearch) return;
                      e.preventDefault();
                      setDropCol(status);
                    }}
                    onDragLeave={() => setDropCol((prev) => (prev === status ? null : prev))}
                    onDrop={() => handleDropOnColumn(status)}
                    className={`rounded-lg border p-3 space-y-2.5 min-h-[160px] transition-colors ${
                      isOver ? 'bg-blue-50 border-[#1d4ed8] border-dashed' : 'bg-slate-100/80 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700 px-1">
                      <span>{status}</span>
                      <span className="font-mono text-slate-500">{col.length}</span>
                    </div>
                    {col.map((task) => (
                      <div
                        key={task.id}
                        draggable={canEditResearch}
                        onDragStart={() => setDragTaskId(task.id)}
                        onDragEnd={() => {
                          setDragTaskId(null);
                          setDropCol(null);
                        }}
                        onClick={() => setSelected(task)}
                        className={`bg-white border rounded-md p-3 cursor-pointer ${
                          selected?.id === task.id ? 'border-[#1d4ed8] ring-1 ring-[#1d4ed8]/20' : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[10px] font-mono">
                            {canEditResearch && <GripVertical className="w-3.5 h-3.5 text-slate-300 cursor-grab shrink-0" />}
                            <span className={`px-1.5 py-0.5 rounded border font-semibold ${priorityTone(task.priority)}`}>
                              {task.priority}
                            </span>
                            <span className="text-slate-500 truncate">{task.assigneeName || 'Unassigned'}</span>
                          </div>
                          {task.dueDate && <span className="text-[10px] font-mono text-slate-400 shrink-0">{task.dueDate}</span>}
                        </div>
                        <div className="mt-1.5 text-sm font-medium text-slate-900">{task.title}</div>
                        {canEditResearch && (
                          <div className="mt-2 flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
                            <select
                              aria-label={`Status for ${task.title}`}
                              value={task.status}
                              onChange={(e) => void changeStatus(task, e.target.value as TaskStatus)}
                              className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                            >
                              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                            {isFounder && (
                              <button
                                type="button"
                                aria-label={`Delete task ${task.title}`}
                                onClick={() => setDeleteTarget(task)}
                                className="text-slate-400 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[540px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-3 px-4 text-left font-medium">Task</th>
                    <th className="py-3 px-3 text-left font-medium">Priority</th>
                    <th className="py-3 px-3 text-left font-medium">Status</th>
                    <th className="py-3 px-3 text-left font-medium">Assignee</th>
                    <th className="py-3 px-3 text-left font-medium">Due</th>
                    <th className="py-3 px-4 text-right font-medium">Delete</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((task) => (
                    <tr
                      key={task.id}
                      onClick={() => setSelected(task)}
                      className={`border-b border-slate-100 cursor-pointer ${selected?.id === task.id ? 'bg-blue-50/50' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-3 px-4 font-semibold text-slate-900">{task.title}</td>
                      <td className="py-3 px-3">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${priorityTone(task.priority)}`}>
                          {task.priority}
                        </span>
                      </td>
                      <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                        <select
                          aria-label={`Status for ${task.title}`}
                          disabled={!canEditResearch}
                          value={task.status}
                          onChange={(e) => void changeStatus(task, e.target.value as TaskStatus)}
                          className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                        >
                          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </td>
                      <td className="py-3 px-3 text-slate-600">{task.assigneeName || '—'}</td>
                      <td className="py-3 px-3 font-mono text-slate-600">{task.dueDate || '—'}</td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        {isFounder && (
                          <button type="button" aria-label={`Delete task ${task.title}`} onClick={() => setDeleteTarget(task)} className="text-slate-400 hover:text-red-700 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="lg:col-span-4">
            {selected ? (
              <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <div className="text-xs text-slate-500">{selected.status} · {selected.priority} priority</div>
                <h3 className="text-base font-semibold text-slate-900">{selected.title}</h3>
                {selected.description && <p className="text-sm text-slate-700">{selected.description}</p>}
                <CommentThread targetType="task" targetId={selected.id} />
              </div>
            ) : (
              <div className="bg-white border border-dashed border-slate-300 rounded-lg p-8 text-center text-sm text-slate-500">
                Select a task to view details and discussion comments.
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete task?"
        message={`Remove "${deleteTarget?.title}" from Tasks & Collaboration?`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={async () => {
          if (!member || !deleteTarget) return;
          try {
            await deleteProjectDoc(member, 'tasks', deleteTarget.id, deleteTarget.title);
            if (selected?.id === deleteTarget.id) setSelected(null);
            pushToast('Task deleted.', 'success');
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

