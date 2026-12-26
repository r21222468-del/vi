import React from 'react';
import { Inbox, X } from 'lucide-react';
import { useWorkspace } from '../contexts/WorkspaceContext';

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">{title}</h1>
        <p className="mt-1 text-sm text-slate-600 max-w-3xl leading-relaxed">{description}</p>
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  tone = 'neutral',
  metaLabel,
  deltaPositive,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'neutral' | 'actual' | 'projected' | 'warning' | 'danger';
  metaLabel?: string;
  deltaPositive?: boolean | null;
}) {
  const toneLabel =
    metaLabel ||
    (tone === 'actual'
      ? 'Actual'
      : tone === 'projected'
        ? 'Projected'
        : tone === 'warning'
          ? 'Watch'
          : tone === 'danger'
            ? 'Alert'
            : undefined);

  const toneText =
    tone === 'actual'
      ? 'text-emerald-700'
      : tone === 'projected'
        ? 'text-blue-700'
        : tone === 'warning'
          ? 'text-amber-700'
          : tone === 'danger'
            ? 'text-red-700'
            : 'text-slate-500';

  const valueColor =
    tone === 'danger' ? 'text-red-800' : 'text-slate-950';

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between transition-colors hover:border-slate-300 min-w-0">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-600 truncate">{label}</span>
        {toneLabel && (
          <span className={`font-medium shrink-0 ${toneText}`}>{toneLabel}</span>
        )}
      </div>
      <div className={`mt-2.5 text-2xl font-semibold font-mono tabular-nums tracking-tight ${valueColor} truncate`}>
        {value}
      </div>
      {sub && (
        <div
          className={`mt-1.5 text-xs tabular-nums truncate ${
            deltaPositive === true
              ? 'text-emerald-700 font-medium'
              : deltaPositive === false
                ? 'text-amber-700 font-medium'
                : 'text-slate-500'
          }`}
        >
          {sub}
        </div>
      )}
    </div>
  );
}

export function TableScrollShell({
  children,
  className = '',
  hint = 'Swipe horizontally to view all columns',
}: {
  children: React.ReactNode;
  className?: string;
  hint?: string;
}) {
  return (
    <div className={`bg-white border border-slate-200 rounded-lg overflow-hidden ${className}`}>
      <div className="md:hidden px-3 py-1.5 bg-slate-50 border-b border-slate-100 text-[11px] text-slate-500">
        {hint}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}) {
  return (
    <div className="bg-white border border-dashed border-slate-300 rounded-lg px-6 py-11 text-center">
      <div className="mx-auto w-9 h-9 rounded-md bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
        <Inbox className="w-4 h-4" />
      </div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto leading-relaxed">{description}</p>
      {(actionLabel || secondaryLabel) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  tone = 'primary',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'primary' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="confirm-dialog-title" className="text-base font-semibold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close confirmation dialog"
            onClick={onCancel}
            className="p-1 text-slate-500 hover:text-slate-800 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">{message}</p>
        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-medium text-white rounded-md cursor-pointer ${
              tone === 'danger' ? 'bg-red-700 hover:bg-red-800' : 'bg-[#1d4ed8] hover:bg-blue-800'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToastStack() {
  const { toasts, dismissToast } = useWorkspace();
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0 no-print" role="status" aria-live="polite">
      {toasts.map((t) => {
        const cls =
          t.tone === 'success'
            ? 'bg-emerald-950 text-emerald-50 border-emerald-800'
            : t.tone === 'error'
              ? 'bg-red-950 text-red-50 border-red-800'
              : 'bg-[#0f1b2e] text-slate-50 border-slate-700';
        return (
          <div key={t.id} className={`flex items-start justify-between gap-3 px-4 py-3 text-sm border rounded-lg ${cls}`}>
            <span>{t.text}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(t.id)}
              className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
