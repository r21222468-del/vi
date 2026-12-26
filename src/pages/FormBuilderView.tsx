import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bot,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FolderOpen,
  Pencil,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { formatErrorMessage, getAuthBearerToken } from '../lib/firebase';
import {
  createBlankForm,
  DEFAULT_ZERO_PHI_NOTICE,
  detectPotentialPhiFields,
  exportFormAsHtml,
  exportFormAsMarkdown,
  FORM_AGENT_STARTERS,
  FORM_AUDIENCES,
  FORM_FIELD_TYPES,
  makeFieldId,
  sanitizeAgentGeneratedForm,
  type CustomFormField,
  type CustomFormTemplate,
  type FormAudience,
  type FormFieldType,
} from '../lib/formBuilder';
import { saveWorkspaceConfig } from '../services/firestoreService';
import { EmptyState, PageHeader } from '../components/ui';

const CORRIDOR_OPTIONS = [
  'United States → India',
  'United Kingdom → India',
  'European Union → India',
  'Middle East → India',
  'Canada → India',
  'All Corridors → India',
];

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function FormBuilderView() {
  const { member } = useAuth();
  const { customForms, canEditResearch, isFounder, serverStatus, pushToast } = useWorkspace();

  const [draft, setDraft] = useState<CustomFormTemplate>(() => createBlankForm());
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');

  // Form-Create Agent state
  const [agentPrompt, setAgentPrompt] = useState('');
  const [agentAudience, setAgentAudience] = useState<FormAudience>('International Patient (Non-PHI)');
  const [agentCorridor, setAgentCorridor] = useState('United States → India');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);

  // Live preview test values
  const [previewValues, setPreviewValues] = useState<Record<string, string | boolean>>({});
  const [previewSubmitted, setPreviewSubmitted] = useState(false);

  useEffect(() => {
    setPreviewValues({});
    setPreviewSubmitted(false);
  }, [draft.id]);

  const phiFlags = useMemo(() => detectPotentialPhiFields(draft.fields), [draft.fields]);
  const isSavedInWorkspace = useMemo(
    () => customForms.some((f) => f.id === draft.id),
    [customForms, draft.id]
  );

  const handleGenerateWithAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (agentPrompt.trim().length < 8) {
      pushToast('Describe the form goal (at least 8 characters) before generating.', 'error');
      return;
    }
    setGenerating(true);
    try {
      const token = await getAuthBearerToken();
      const resp = await fetch('/api/forms/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt: agentPrompt.trim(),
          audience: agentAudience,
          corridor: agentCorridor,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Form-Create Agent failed to generate form.');
      }
      const generated = sanitizeAgentGeneratedForm({
        ...data.form,
        audience: agentAudience,
        corridor: agentCorridor,
        createdByAgent: true,
      });
      setDraft(generated);
      setMode('edit');
      pushToast(`Generated "${generated.title}" with ${generated.fields.length} fields. Review and save to workspace.`, 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveForm = async () => {
    if (!member || !canEditResearch) {
      pushToast('Only team researchers or founders can save forms.', 'error');
      return;
    }
    if (!draft.title.trim()) {
      pushToast('Form title is required before saving.', 'error');
      return;
    }
    if (draft.fields.length === 0) {
      pushToast('Add at least one field before saving.', 'error');
      return;
    }
    setSaving(true);
    try {
      const cleanForm = sanitizeAgentGeneratedForm({
        ...draft,
        id: draft.id,
        createdByAgent: draft.createdByAgent,
      });
      const nextList = isSavedInWorkspace
        ? customForms.map((f) => (f.id === cleanForm.id ? cleanForm : f))
        : [cleanForm, ...customForms];
      await saveWorkspaceConfig({
        actor: member,
        configType: 'custom_forms',
        payload: nextList,
      });
      setDraft(cleanForm);
      pushToast(`Saved "${cleanForm.title}" to workspace forms library.`, 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSavedForm = async (form: CustomFormTemplate) => {
    if (!member || !isFounder) {
      pushToast('Only founders can delete saved workspace forms.', 'error');
      return;
    }
    try {
      const nextList = customForms.filter((f) => f.id !== form.id);
      await saveWorkspaceConfig({
        actor: member,
        configType: 'custom_forms',
        payload: nextList,
      });
      if (draft.id === form.id) {
        setDraft(createBlankForm());
      }
      pushToast(`Removed "${form.title}" from saved forms.`, 'info');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    }
  };

  const handleDuplicateForm = (source: CustomFormTemplate) => {
    const copy: CustomFormTemplate = {
      ...source,
      id: `frm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${source.title} (Copy)`.slice(0, 140),
      updatedAtIso: new Date().toISOString(),
    };
    setDraft(copy);
    setMode('edit');
    pushToast('Loaded duplicate copy into editor. Save to add it to your library.', 'info');
  };

  const updateField = (idx: number, patch: Partial<CustomFormField>) => {
    setDraft((prev) => {
      const nextFields = prev.fields.map((f, i) => {
        if (i !== idx) return f;
        const merged = { ...f, ...patch };
        if ((merged.type === 'select' || merged.type === 'radio') && (!merged.options || merged.options.length === 0)) {
          merged.options = ['Option 1', 'Option 2'];
        }
        return merged;
      });
      return { ...prev, fields: nextFields };
    });
  };

  const moveField = (idx: number, direction: -1 | 1) => {
    setDraft((prev) => {
      const target = idx + direction;
      if (target < 0 || target >= prev.fields.length) return prev;
      const copy = [...prev.fields];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return { ...prev, fields: copy };
    });
  };

  const removeField = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      fields: prev.fields.filter((_, i) => i !== idx),
    }));
  };

  const addField = () => {
    setDraft((prev) => {
      const idx = prev.fields.length;
      const newField: CustomFormField = {
        id: makeFieldId('new_question', idx),
        label: `Question ${idx + 1}`,
        type: 'text',
        required: false,
        placeholder: '',
        helperText: '',
      };
      return { ...prev, fields: [...prev.fields, newField] };
    });
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(exportFormAsMarkdown(draft));
      pushToast('Copied form specification as Markdown.', 'success');
    } catch {
      pushToast('Clipboard unavailable in this browser context.', 'error');
    }
  };

  const handlePreviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPreviewSubmitted(true);
    pushToast('Form preview validated cleanly (test submission is not persisted for zero-PHI safety).', 'success');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Form Builder &amp; Form-Create Agent"
        description="Design non-PHI patient coordination intake, hospital SLA onboarding, and post-trip feedback forms manually or with the AI Form-Create Agent."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setDraft(createBlankForm());
                setMode('edit');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              New Blank Form
            </button>
            {canEditResearch && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveForm()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : isSavedInWorkspace ? 'Save Changes' : 'Save to Workspace'}
              </button>
            )}
          </>
        }
      />

      {/* Form-Create Agent Card */}
      <section aria-labelledby="form-agent-heading" className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-md bg-blue-50 text-[#1d4ed8] shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h2 id="form-agent-heading" className="text-sm font-semibold text-slate-900">
                AI Form-Create Agent
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Describe the intake or survey you need. The agent generates structured, zero-PHI fields ready to customize and export.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center px-2.5 py-0.5 text-[11px] font-medium rounded border ${
              serverStatus.geminiConfigured
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {serverStatus.geminiConfigured ? 'Agent Ready' : 'Server API Key Needed'}
          </span>
        </div>

        {!serverStatus.geminiConfigured && (
          <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
            AI generation requires <code className="font-mono">GEMINI_API_KEY</code> in server environment secrets. You can still build, customize, preview, and export forms manually below.
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-slate-500">Quick starters:</span>
          {FORM_AGENT_STARTERS.map((starter) => (
            <button
              key={starter.id}
              type="button"
              onClick={() => {
                setAgentPrompt(starter.prompt);
                setAgentAudience(starter.audience);
                setAgentCorridor(starter.corridor);
              }}
              className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded hover:bg-slate-200/70 cursor-pointer"
            >
              {starter.label}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => void handleGenerateWithAgent(e)} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block text-xs text-slate-700">
              <span className="font-medium">Target Audience</span>
              <select
                value={agentAudience}
                onChange={(e) => setAgentAudience(e.target.value as FormAudience)}
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
              >
                {FORM_AUDIENCES.map((aud) => (
                  <option key={aud} value={aud}>
                    {aud}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs text-slate-700">
              <span className="font-medium">Corridor Focus</span>
              <select
                value={agentCorridor}
                onChange={(e) => setAgentCorridor(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
              >
                {CORRIDOR_OPTIONS.map((cor) => (
                  <option key={cor} value={cor}>
                    {cor}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block text-xs text-slate-700">
            <span className="font-medium">Describe the form you want the agent to create</span>
            <textarea
              rows={3}
              value={agentPrompt}
              onChange={(e) => setAgentPrompt(e.target.value)}
              placeholder="Example: Build a non-PHI pre-screening intake for UK orthopedic patients considering Chennai or Delhi hospitals, capturing specialty interest, budget band, passport readiness, and travel window."
              className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400"
            />
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              Zero-PHI guardrail automatically excludes medical records and government IDs.
            </span>
            <button
              type="submit"
              disabled={generating || !serverStatus.geminiConfigured}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0b1528] rounded-md hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {generating ? 'Generating Form...' : 'Generate Form with Agent'}
            </button>
          </div>
        </form>
      </section>

      {/* Main Split: Saved Library + Active Editor/Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Saved Library */}
        <aside aria-label="Saved workspace forms" className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Saved Workspace Forms</h2>
            <span className="font-mono text-xs text-slate-500">{customForms.length}</span>
          </div>

          {customForms.length === 0 ? (
            <EmptyState
              title="No saved forms yet"
              description="Generate a form with the Form-Create Agent or customize the blank draft, then click Save to Workspace."
            />
          ) : (
            <div className="space-y-2">
              {customForms.map((form) => {
                const selected = form.id === draft.id;
                return (
                  <div
                    key={form.id}
                    className={`p-3 rounded-md border transition-colors ${
                      selected ? 'border-[#1d4ed8] bg-blue-50/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">{form.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {form.audience} · {form.fields.length} fields
                        </div>
                      </div>
                      {form.createdByAgent && (
                        <span className="text-[10px] font-medium text-[#1d4ed8] bg-blue-50 border border-blue-200 rounded px-1.5 py-0.5 shrink-0">
                          Agent
                        </span>
                      )}
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(form);
                          setMode('edit');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                      >
                        <FolderOpen className="w-3 h-3" />
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateForm(form)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        Duplicate
                      </button>
                      {isFounder && (
                        <button
                          type="button"
                          aria-label={`Delete ${form.title}`}
                          onClick={() => void handleDeleteSavedForm(form)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50 cursor-pointer ml-auto"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* Active Form Editor & Preview */}
        <section aria-label="Form editor and preview" className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setMode('edit')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
                  mode === 'edit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
                Build &amp; Edit
              </button>
              <button
                type="button"
                onClick={() => setMode('preview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
                  mode === 'preview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Live Preview &amp; Export
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyMarkdown()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Markdown
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    `${draft.id}.html`,
                    exportFormAsHtml(draft),
                    'text/html;charset=utf-8'
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export HTML Form
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    `${draft.id}.json`,
                    JSON.stringify(draft, null, 2),
                    'application/json'
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                Export JSON
              </button>
            </div>
          </div>

          {phiFlags.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-md p-3 flex items-start gap-2.5 text-xs text-red-900">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Potential PHI / Sensitive Field Warning</div>
                <p className="mt-0.5 text-red-800">
                  Keep public pilot forms free of protected health info or sensitive IDs. Review flagged fields:{' '}
                  {phiFlags.map((f) => `"${f.label}" (${f.reason})`).join('; ')}.
                </p>
              </div>
            </div>
          )}

          {mode === 'edit' ? (
            <div className="space-y-5">
              {/* Form Metadata */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="block text-xs text-slate-700 md:col-span-2">
                  <span className="font-medium">Form Title</span>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900 font-medium"
                  />
                </label>

                <label className="block text-xs text-slate-700 md:col-span-2">
                  <span className="font-medium">Description</span>
                  <textarea
                    rows={2}
                    value={draft.description}
                    onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900"
                  />
                </label>

                <label className="block text-xs text-slate-700">
                  <span className="font-medium">Audience</span>
                  <select
                    value={draft.audience}
                    onChange={(e) => setDraft((prev) => ({ ...prev, audience: e.target.value as FormAudience }))}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {FORM_AUDIENCES.map((aud) => (
                      <option key={aud} value={aud}>
                        {aud}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs text-slate-700">
                  <span className="font-medium">Corridor</span>
                  <select
                    value={draft.corridor}
                    onChange={(e) => setDraft((prev) => ({ ...prev, corridor: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {CORRIDOR_OPTIONS.map((cor) => (
                      <option key={cor} value={cor}>
                        {cor}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs text-slate-700 md:col-span-2">
                  <span className="font-medium">Zero-PHI Notice Banner</span>
                  <input
                    type="text"
                    value={draft.zeroPhiNotice || DEFAULT_ZERO_PHI_NOTICE}
                    onChange={(e) => setDraft((prev) => ({ ...prev, zeroPhiNotice: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-amber-50/40 text-slate-800"
                  />
                </label>
              </div>

              {/* Fields List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Form Fields ({draft.fields.length})
                  </h3>
                  <button
                    type="button"
                    onClick={addField}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1d4ed8] bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Field
                  </button>
                </div>

                {draft.fields.map((field, idx) => (
                  <div key={`${field.id}-${idx}`} className="p-3.5 border border-slate-200 rounded-md bg-slate-50/60 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-500">
                        Field {idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Move field ${idx + 1} up`}
                          disabled={idx === 0}
                          onClick={() => moveField(idx, -1)}
                          className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move field ${idx + 1} down`}
                          disabled={idx === draft.fields.length - 1}
                          onClick={() => moveField(idx, 1)}
                          className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove field ${field.label}`}
                          disabled={draft.fields.length <= 1}
                          onClick={() => removeField(idx)}
                          className="p-1 text-red-600 hover:text-red-800 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                      <label className="block text-xs text-slate-700 md:col-span-6">
                        <span className="font-medium">Question / Field Label</span>
                        <input
                          type="text"
                          value={field.label}
                          onChange={(e) => updateField(idx, { label: e.target.value })}
                          className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                        />
                      </label>

                      <label className="block text-xs text-slate-700 md:col-span-4">
                        <span className="font-medium">Input Type</span>
                        <select
                          value={field.type}
                          onChange={(e) => updateField(idx, { type: e.target.value as FormFieldType })}
                          className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                        >
                          {FORM_FIELD_TYPES.map((t) => (
                            <option key={t.value} value={t.value}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex items-center gap-2 text-xs text-slate-700 md:col-span-2 md:pt-5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={field.required}
                          onChange={(e) => updateField(idx, { required: e.target.checked })}
                        />
                        <span className="font-medium">Required</span>
                      </label>

                      <label className="block text-xs text-slate-700 md:col-span-6">
                        <span className="font-medium">Placeholder</span>
                        <input
                          type="text"
                          value={field.placeholder || ''}
                          onChange={(e) => updateField(idx, { placeholder: e.target.value })}
                          className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                        />
                      </label>

                      <label className="block text-xs text-slate-700 md:col-span-6">
                        <span className="font-medium">Helper Text</span>
                        <input
                          type="text"
                          value={field.helperText || ''}
                          onChange={(e) => updateField(idx, { helperText: e.target.value })}
                          className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                        />
                      </label>

                      {(field.type === 'select' || field.type === 'radio') && (
                        <label className="block text-xs text-slate-700 md:col-span-12">
                          <span className="font-medium">Choices (comma-separated)</span>
                          <input
                            type="text"
                            value={(field.options || []).join(', ')}
                            onChange={(e) =>
                              updateField(idx, {
                                options: e.target.value
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                            className="mt-1 w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                          />
                        </label>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Live Preview */
            <form onSubmit={handlePreviewSubmit} className="max-w-2xl mx-auto border border-slate-200 rounded-lg p-6 space-y-4 bg-slate-50/40">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500">
                {draft.audience} · {draft.corridor}
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-900">{draft.title}</h3>
                {draft.description && <p className="text-xs text-slate-600 mt-1">{draft.description}</p>}
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-md p-3 text-xs text-amber-900">
                <strong>Zero-PHI Notice:</strong> {draft.zeroPhiNotice}
              </div>

              <div className="space-y-4">
                {draft.fields.map((field, idx) => {
                  const key = `${field.id}_${idx}`;
                  const val = previewValues[key];
                  return (
                    <div key={key} className="space-y-1">
                      {field.type !== 'checkbox' && (
                        <label className="block text-xs font-semibold text-slate-800">
                          {field.label}
                          {field.required && <span className="text-red-600 ml-1">*</span>}
                        </label>
                      )}

                      {field.type === 'textarea' ? (
                        <textarea
                          rows={3}
                          required={field.required}
                          placeholder={field.placeholder}
                          value={String(val || '')}
                          onChange={(e) => setPreviewValues((prev) => ({ ...prev, [key]: e.target.value }))}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                        />
                      ) : field.type === 'select' ? (
                        <select
                          required={field.required}
                          value={String(val || '')}
                          onChange={(e) => setPreviewValues((prev) => ({ ...prev, [key]: e.target.value }))}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                        >
                          <option value="">Select an option...</option>
                          {(field.options || []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'radio' ? (
                        <div className="space-y-1.5 pt-1">
                          {(field.options || []).map((opt) => (
                            <label key={opt} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                              <input
                                type="radio"
                                name={key}
                                required={field.required}
                                checked={val === opt}
                                onChange={() => setPreviewValues((prev) => ({ ...prev, [key]: opt }))}
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      ) : field.type === 'checkbox' ? (
                        <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            required={field.required}
                            checked={Boolean(val)}
                            onChange={(e) => setPreviewValues((prev) => ({ ...prev, [key]: e.target.checked }))}
                          />
                          <span>
                            {field.label}
                            {field.required && <span className="text-red-600 ml-1">*</span>}
                          </span>
                        </label>
                      ) : (
                        <input
                          type={field.type}
                          required={field.required}
                          placeholder={field.placeholder}
                          value={String(val || '')}
                          onChange={(e) => setPreviewValues((prev) => ({ ...prev, [key]: e.target.value }))}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                        />
                      )}

                      {field.helperText && <p className="text-[11px] text-slate-500">{field.helperText}</p>}
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer"
                >
                  Test Form Validation
                </button>
                {previewSubmitted && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    All required fields validated cleanly
                  </span>
                )}
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
