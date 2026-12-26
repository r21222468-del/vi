import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, FileDown, FileText, Plus, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { DEFAULT_INVESTOR_VISIBILITY } from '../lib/constants';
import { exportInvestorOnePagerHtml, exportInvestorReportPdf } from '../lib/exports';
import { calculateFinancialModel, formatCurrency, formatNumber } from '../lib/financialModel';
import { formatErrorMessage } from '../lib/firebase';
import { aggregateWeeklyMetrics } from '../lib/metrics';
import {
  autoDraftQuarterlyInvestorReport,
  buildInvestorSafeMilestones,
  DEFAULT_REPORT_SECTION_VISIBILITY,
  type InvestorSectionVisibility,
} from '../lib/workspaceInsights';
import { saveInvestorReport, saveInvestorVisibility } from '../services/firestoreService';
import { EmptyState, KpiCard, PageHeader } from '../components/ui';
import type { InvestorReport, InvestorVisibility } from '../types/models';

const SECTION_TOGGLE_LABELS: Array<[keyof InvestorSectionVisibility, string]> = [
  ['summary', 'Overview'],
  ['problemStatement', 'Problem'],
  ['marketOpportunity', 'Market'],
  ['competitiveLandscape', 'Competitors'],
  ['businessModel', 'Business Model'],
  ['capitalRequirements', 'Capital'],
  ['outstandingQuestions', 'Open Questions'],
  ['actualMetrics', 'Actual Metrics'],
  ['baseProjection', 'Base Projection'],
  ['riskSummary', 'Risk Summary'],
];

const VISIBILITY_STORAGE_KEY = 'medtravel_investor_section_prefs_v1';

export function InvestorReportsView() {
  const { member } = useAuth();
  const {
    project,
    investorReports,
    weeklyMetrics,
    assumptions,
    risks,
    researchEntries,
    competitors,
    isFounder,
    isFounder1,
    pushToast,
  } = useWorkspace();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<InvestorReport | null>(null);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [problemStatement, setProblemStatement] = useState('');
  const [marketOpportunity, setMarketOpportunity] = useState('');
  const [competitiveLandscape, setCompetitiveLandscape] = useState('');
  const [businessModel, setBusinessModel] = useState('');
  const [capitalRequirements, setCapitalRequirements] = useState('');
  const [outstandingQuestions, setOutstandingQuestions] = useState('');
  const [published, setPublished] = useState(false);
  const [saving, setSaving] = useState(false);

  const [sectionVis, setSectionVis] = useState<InvestorSectionVisibility>(() => {
    try {
      const raw = window.localStorage.getItem(VISIBILITY_STORAGE_KEY);
      if (raw) return { ...DEFAULT_REPORT_SECTION_VISIBILITY, ...JSON.parse(raw) };
    } catch {
      // ignore
    }
    return DEFAULT_REPORT_SECTION_VISIBILITY;
  });

  const toggleSectionVis = (key: keyof InvestorSectionVisibility) => {
    setSectionVis((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(VISIBILITY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const actualKpis = useMemo(() => aggregateWeeklyMetrics(weeklyMetrics), [weeklyMetrics]);
  const baseProjection = useMemo(
    () => (assumptions.base ? calculateFinancialModel(assumptions.base) : null),
    [assumptions.base]
  );

  const readiness = useMemo(
    () =>
      buildInvestorSafeMilestones({
        researchEntries,
        competitors,
        assumptions,
        weeklyMetrics,
        investorReports,
      }),
    [researchEntries, competitors, assumptions, weeklyMetrics, investorReports]
  );

  const vis: InvestorVisibility = project?.investorVisibility || DEFAULT_INVESTOR_VISIBILITY;

  const toggleVisibility = async (key: keyof InvestorVisibility) => {
    if (!member || !isFounder1) return;
    try {
      await saveInvestorVisibility(member, { ...vis, [key]: !vis[key] });
      pushToast('Investor visibility updated.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    }
  };

  const handleAutoDraft = () => {
    const draft = autoDraftQuarterlyInvestorReport({
      weeklyMetrics,
      assumptions,
      researchEntries,
      competitors,
      risks,
    });
    setEditing(null);
    setTitle(draft.title);
    setSummary(draft.summary);
    setProblemStatement(draft.problemStatement);
    setMarketOpportunity(draft.marketOpportunity);
    setCompetitiveLandscape(draft.competitiveLandscape);
    setBusinessModel(draft.businessModel);
    setCapitalRequirements(draft.capitalRequirements);
    setOutstandingQuestions(draft.outstandingQuestions);
    setPublished(false);
    setShowForm(true);
    pushToast('Draft populated from real workspace records. Review before saving or publishing.', 'info');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !isFounder) return;
    setSaving(true);
    try {
      await saveInvestorReport(
        member,
        {
          title,
          summary,
          problemStatement,
          marketOpportunity,
          competitiveLandscape,
          businessModel,
          capitalRequirements,
          outstandingQuestions,
          published,
        },
        editing?.id
      );
      pushToast(published ? 'Investor report published.' : 'Draft saved.', 'success');
      setShowForm(false);
      setEditing(null);
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (r: InvestorReport) => {
    setEditing(r);
    setTitle(r.title);
    setSummary(r.summary || '');
    setProblemStatement(r.problemStatement || '');
    setMarketOpportunity(r.marketOpportunity || '');
    setCompetitiveLandscape(r.competitiveLandscape || '');
    setBusinessModel(r.businessModel || '');
    setCapitalRequirements(r.capitalRequirements || '');
    setOutstandingQuestions(r.outstandingQuestions || '');
    setPublished(r.published);
    setShowForm(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Investor Reports"
        description="Founder-curated read-only investor area with milestone readiness, auto-drafted quarterly memos, section controls, and PDF / One-Pager exports."
        actions={
          isFounder && (
            <>
              <button
                type="button"
                onClick={handleAutoDraft}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4" /> Auto-Draft Quarterly Update
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setTitle('');
                  setSummary('');
                  setProblemStatement('');
                  setMarketOpportunity('');
                  setCompetitiveLandscape('');
                  setBusinessModel('');
                  setCapitalRequirements('');
                  setOutstandingQuestions('');
                  setPublished(false);
                  setShowForm(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" /> New Report
              </button>
            </>
          )
        }
      />

      {isFounder1 && (
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900">Investor Role Visibility Controls</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">
            Choose which workspace summaries read-only Investor accounts may review. Internal hospital pipelines, tasks, and Value Chain diagnostics remain permanently hidden.
          </p>
          <div className="flex flex-wrap gap-4">
            {(
              [
                ['showDashboard', 'Dashboard KPIs'],
                ['showFinancials', 'Financial Model'],
                ['showResearch', 'Research Summary'],
                ['showCompetitors', 'Competitor Landscape'],
                ['showAgentAnalyses', 'Five-Agent Memos'],
                ['showRiskRegister', 'Risk Register'],
              ] as Array<[keyof InvestorVisibility, string]>
            ).map(([k, label]) => (
              <label key={k} className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(vis[k])}
                  onChange={() => void toggleVisibility(k)}
                  className="rounded border-slate-300 text-blue-700"
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Investor-Safe KPI Snapshot */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          label="Actual Revenue Logged"
          value={formatCurrency(actualKpis.actualRevenue)}
          sub={`${formatNumber(actualKpis.weekCount)} week(s) logged`}
          tone="actual"
        />
        <KpiCard
          label="Projected Monthly Rev (Base)"
          value={baseProjection ? formatCurrency(baseProjection.grossRevenue) : '—'}
          sub="Modeled assumptions"
          tone="projected"
        />
        <KpiCard
          label="Evidence Validated"
          value={`${researchEntries.filter((r) => r.reviewStatus === 'Validated').length} / ${researchEntries.length}`}
          sub="Cited & reviewed research"
        />
        <KpiCard
          label="Pilot Readiness Stage"
          value={`${readiness.completedCount} / ${readiness.totalCount}`}
          sub={readiness.readinessLabel}
          tone={readiness.completedCount >= 4 ? 'actual' : readiness.completedCount >= 2 ? 'warning' : 'neutral'}
          metaLabel="Milestones"
        />
      </div>

      {/* Investor-Safe Milestone Timeline */}
      <section aria-labelledby="milestones-heading" className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="milestones-heading" className="text-sm font-semibold text-slate-900">
              Investor-Safe Milestone Timeline
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              High-level validation milestones derived strictly from approved investor-visible data.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-800">{readiness.readinessLabel}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {readiness.milestones.map((m) => (
            <div key={m.id} className="border border-slate-200 rounded-md p-3 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-medium">
                {m.status === 'Verified' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span className={m.status === 'Verified' ? 'text-emerald-700' : 'text-slate-600'}>
                  {m.status}
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-900 leading-snug">{m.label}</div>
              <div className="text-[11px] text-slate-500 leading-snug">{m.detail}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Per-Section Export & Display Toggles */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-xs font-semibold text-slate-900">Included Report Sections (Preview, PDF &amp; One-Pager)</h2>
          <span className="text-[11px] text-slate-500">Toggle sections off before exporting or printing</span>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {SECTION_TOGGLE_LABELS.map(([key, label]) => (
            <label key={key} className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={sectionVis[key]}
                onChange={() => toggleSectionVis(key)}
                className="rounded border-slate-300 text-blue-700"
              />
              {label}
            </label>
          ))}
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              {editing ? 'Edit Investor Report' : 'Create Investor Report'}
            </h2>
            <button
              type="button"
              onClick={handleAutoDraft}
              className="text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer"
            >
              Re-populate from live workspace data
            </button>
          </div>
          <div>
            <label htmlFor="rep-title" className="block text-xs font-medium text-slate-700 mb-1">Report title</label>
            <input
              id="rep-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Q4 2026 Validation Memo"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(
              [
                ['summary', 'Business overview / Executive summary', summary, setSummary],
                ['problemStatement', 'Problem statement', problemStatement, setProblemStatement],
                ['marketOpportunity', 'Market opportunity', marketOpportunity, setMarketOpportunity],
                ['competitiveLandscape', 'Competitive landscape', competitiveLandscape, setCompetitiveLandscape],
                ['businessModel', 'Business model & unit economics', businessModel, setBusinessModel],
                ['capitalRequirements', 'Capital requirements', capitalRequirements, setCapitalRequirements],
                ['outstandingQuestions', 'Outstanding questions & open risks', outstandingQuestions, setOutstandingQuestions],
              ] as const
            ).map(([id, label, value, setter]) => (
              <div key={id}>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor={`rep-${id}`} className="block text-xs font-medium text-slate-700">
                    {label}
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sectionVis[id]}
                      onChange={() => toggleSectionVis(id)}
                      className="rounded border-slate-300 text-blue-700"
                    />
                    Include
                  </label>
                </div>
                <textarea
                  id={`rep-${id}`}
                  rows={3}
                  value={value}
                  onChange={(e) => setter(e.target.value)}
                  className={`w-full px-3 py-2 text-sm border border-slate-300 rounded-md ${
                    sectionVis[id] ? '' : 'bg-slate-50 opacity-60'
                  }`}
                />
              </div>
            ))}
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
            Publish for read-only Investor accounts
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Report'}
            </button>
          </div>
        </form>
      )}

      {investorReports.length === 0 ? (
        <EmptyState
          title="No investor reports published yet"
          description="Auto-draft an evidence-backed quarterly update from real logged weeks and validated research, or create a custom memo from scratch."
          actionLabel={isFounder ? 'Auto-Draft Quarterly Update' : undefined}
          onAction={isFounder ? handleAutoDraft : undefined}
          secondaryLabel={isFounder ? 'Blank Report' : undefined}
          onSecondaryAction={isFounder ? () => setShowForm(true) : undefined}
        />
      ) : (
        <div className="space-y-4">
          {investorReports.map((r) => (
            <div key={r.id} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="text-xs text-slate-500">
                    {r.published ? 'Published to Investors' : 'Draft (Founders only)'} · Prepared by {r.createdByName}
                  </div>
                  <h3 className="mt-1 text-lg font-semibold text-slate-900">{r.title}</h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportInvestorOnePagerHtml({
                        report: r,
                        actualKpis,
                        baseProjection,
                        readinessLabel: readiness.readinessLabel,
                        milestones: readiness.milestones,
                        risks,
                        visibleSections: sectionVis,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" /> Executive One-Pager
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportInvestorReportPdf({
                        report: r,
                        actualKpis,
                        baseProjection,
                        risks,
                        weeklyMetrics,
                        visibleSections: sectionVis,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0f1b2e] rounded hover:bg-[#16253e] cursor-pointer whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" /> Export PDF
                  </button>
                  {isFounder && (
                    <button
                      type="button"
                      onClick={() => openEdit(r)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-slate-700">
                {sectionVis.summary && r.summary && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 mb-1">Overview</h4>
                    <p className="whitespace-pre-wrap">{r.summary}</p>
                  </div>
                )}
                {sectionVis.problemStatement && r.problemStatement && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 mb-1">Problem Statement</h4>
                    <p className="whitespace-pre-wrap">{r.problemStatement}</p>
                  </div>
                )}
                {sectionVis.marketOpportunity && r.marketOpportunity && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 mb-1">Market Opportunity</h4>
                    <p className="whitespace-pre-wrap">{r.marketOpportunity}</p>
                  </div>
                )}
                {sectionVis.competitiveLandscape && r.competitiveLandscape && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 mb-1">Competitive Landscape</h4>
                    <p className="whitespace-pre-wrap">{r.competitiveLandscape}</p>
                  </div>
                )}
                {sectionVis.businessModel && r.businessModel && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 mb-1">Business Model</h4>
                    <p className="whitespace-pre-wrap">{r.businessModel}</p>
                  </div>
                )}
                {sectionVis.capitalRequirements && r.capitalRequirements && (
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 mb-1">Capital Requirements</h4>
                    <p className="whitespace-pre-wrap">{r.capitalRequirements}</p>
                  </div>
                )}
                {sectionVis.outstandingQuestions && r.outstandingQuestions && (
                  <div className="md:col-span-2">
                    <h4 className="text-xs font-semibold text-slate-900 mb-1">Outstanding Questions</h4>
                    <p className="whitespace-pre-wrap">{r.outstandingQuestions}</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
