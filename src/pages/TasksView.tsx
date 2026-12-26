import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { formatErrorMessage } from '../lib/firebase';
import { deleteProjectDoc, saveTaskItem } from '../services/firestoreService';
import { CommentThread } from '../components/CommentThread';
import { EmptyState, PageHeader } from '../components/ui';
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
    if (!member || !canEditResearch) return;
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tasks & Collaboration"
        description="Assign validation actions across founders and researchers with real-time status updates and inline comments."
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
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STATUSES.map((status) => {
              const col = tasks.filter((t) => t.status === status);
              return (
                <div key={status} className="bg-slate-100/80 border border-slate-200 rounded-lg p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700 px-1">
                    <span>{status}</span>
                    <span className="font-mono text-slate-500">{col.length}</span>
                  </div>
                  {col.map((task) => (
                    <div
                      key={task.id}
                      onClick={() => setSelected(task)}
                      className={`bg-white border rounded-md p-3 cursor-pointer ${
                        selected?.id === task.id ? 'border-[#1d4ed8]' : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs text-slate-500">
                        {task.priority} · {task.assigneeName || 'Unassigned'} {task.dueDate ? `· ${task.dueDate}` : ''}
                      </div>
                      <div className="mt-1 text-sm font-medium text-slate-900">{task.title}</div>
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
                          {isFounder && member && (
                            <button
                              type="button"
                              aria-label={`Delete task ${task.title}`}
                              onClick={() => void deleteProjectDoc(member, 'tasks', task.id, task.title).then(() => pushToast('Task deleted.', 'success'))}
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
    </div>
  );
}
