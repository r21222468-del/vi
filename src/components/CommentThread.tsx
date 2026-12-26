import React, { useEffect, useState } from 'react';
import { addComment, fetchCommentsForTarget } from '../services/firestoreService';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { ROLE_LABELS } from '../lib/constants';
import { formatErrorMessage } from '../lib/firebase';
import type { CommentRecord, CommentTargetType } from '../types/models';

export function CommentThread({
  targetType,
  targetId,
}: {
  targetType: CommentTargetType;
  targetId: string;
}) {
  const { member } = useAuth();
  const { canEditResearch, pushToast } = useWorkspace();
  const [comments, setComments] = useState<CommentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchCommentsForTarget(targetType, targetId);
      setComments(list);
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (targetId) void load();
  }, [targetType, targetId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !body.trim()) return;
    setSubmitting(true);
    try {
      await addComment({ actor: member, targetType, targetId, body: body.trim() });
      setBody('');
      await load();
      pushToast('Comment added.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pt-4 border-t border-slate-200">
      <h4 className="text-xs font-semibold text-slate-700 mb-3">Team Comments</h4>
      {loading ? (
        <p className="text-xs text-slate-500">Loading comments...</p>
      ) : comments.length === 0 ? (
        <p className="text-xs text-slate-500">No comments yet.</p>
      ) : (
        <div className="space-y-3 mb-4 max-h-56 overflow-y-auto pr-1">
          {comments.map((c) => (
            <div key={c.id} className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <span className="font-semibold text-slate-800">{c.authorName}</span>
                <span aria-hidden="true">·</span>
                <span>{ROLE_LABELS[c.authorRole as keyof typeof ROLE_LABELS] || c.authorRole}</span>
                {c.createdAt?.toDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{c.createdAt.toDate().toLocaleDateString()}</span>
                  </>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-800 whitespace-pre-wrap">{c.body}</p>
            </div>
          ))}
        </div>
      )}

      {canEditResearch && (
        <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
          <input
            type="text"
            aria-label="Add comment"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write a review comment or follow-up question..."
            maxLength={2000}
            className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={submitting || !body.trim()}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0f1b2e] rounded-md hover:bg-[#16253e] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            Post
          </button>
        </form>
      )}
    </div>
  );
}
