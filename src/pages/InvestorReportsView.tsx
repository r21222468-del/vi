import React, { useMemo, useState } from 'react';
import { FileDown, Plus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { DEFAULT_INVESTOR_VISIBILITY } from '../lib/constants';
import { exportInvestorReportPdf } from '../lib/exports';
import { calculateFinancialModel, formatCurrency, formatNumber } from '../lib/financialModel';
import { formatErrorMessage } from '../lib/firebase';
import { aggregateWeeklyMetrics } from '../lib/metrics';
import { saveInvestorReport, saveInvestorVisibility } from '../services/firestoreService';
import { EmptyState, PageHeader } from '../components/ui';
import type { InvestorReport, InvestorVisibility } from '../types/models';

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

  const actualKpis = useMemo(() => aggregateWeeklyMetrics(weeklyMetrics), [weeklyMetrics]);
  const baseProjection = useMemo(
    () => (assumptions.base ? calculateFinancialModel(assumptions.base) : null),
    [assumptions.base]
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
        description="Founder-curated read-only investor area with visibility controls and downloadable PDF report exports."
        actions={
          isFounder && (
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
              <Plus className="w-4 h-4" /> New Investor Report
            </button>
          )
        }
      />

      {isFounder1 && (
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900">Investor Role Visibility Controls</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-3">Choose which workspace summaries read-only Investor accounts may review.</p>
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

      {/* Live Snapshot Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-2 md:grid-cols-4 gap-4">
        <div>
          <div className="text-xs text-slate-500">Actual Revenue Logged</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-emerald-700">
            {formatCurrency(actualKpis.actualRevenue)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Projected Monthly Revenue (Base)</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-blue-700">
            {baseProjection ? formatCurrency(baseProjection.grossRevenue) : '—'}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Evidence Entries Validated</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
            {researchEntries.filter((r) => r.reviewStatus === 'Validated').length} / {researchEntries.length}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Competitors / Risks Logged</div>
          <div className="mt-1 font-mono tabular-nums text-lg font-semibold text-slate-900">
            {formatNumber(competitors.length)} / {formatNumber(risks.length)}
          </div>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">{editing ? 'Edit Investor Report' : 'Create Investor Report'}</h2>
          <div>
            <label htmlFor="rep-title" className="block text-xs font-medium text-slate-700 mb-1">Report title</label>
            <input id="rep-title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Q4 2026 Validation Memo" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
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
                <label htmlFor={`rep-${id}`} className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
                <textarea id={`rep-${id}`} rows={3} value={value} onChange={(e) => setter(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
            ))}
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
            Publish for read-only Investor accounts
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">Cancel</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#1d4ed8] rounded-md cursor-pointer">
              {saving ? 'Saving...' : 'Save Report'}
            </button>
          </div>
        </form>
      )}

      {investorReports.length === 0 ? (
        <EmptyState
          title="No investor reports published yet"
          description="Draft an evidence-backed memo summarizing problem validation, actual metrics, unit economics, risks, and open questions, then export it as PDF."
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
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportInvestorReportPdf({
                        report: r,
                        actualKpis,
                        baseProjection,
                        risks,
                        weeklyMetrics,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0f1b2e] rounded hover:bg-[#16253e] cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5" /> Export PDF
                  </button>
                  {isFounder && (
                    <button type="button" onClick={() => openEdit(r)} className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer">
                      Edit
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-slate-700">
                {r.summary && <div><h4 className="text-xs font-semibold text-slate-900 mb-1">Overview</h4><p className="whitespace-pre-wrap">{r.summary}</p></div>}
                {r.problemStatement && <div><h4 className="text-xs font-semibold text-slate-900 mb-1">Problem Statement</h4><p className="whitespace-pre-wrap">{r.problemStatement}</p></div>}
                {r.marketOpportunity && <div><h4 className="text-xs font-semibold text-slate-900 mb-1">Market Opportunity</h4><p className="whitespace-pre-wrap">{r.marketOpportunity}</p></div>}
                {r.competitiveLandscape && <div><h4 className="text-xs font-semibold text-slate-900 mb-1">Competitive Landscape</h4><p className="whitespace-pre-wrap">{r.competitiveLandscape}</p></div>}
                {r.businessModel && <div><h4 className="text-xs font-semibold text-slate-900 mb-1">Business Model</h4><p className="whitespace-pre-wrap">{r.businessModel}</p></div>}
                {r.capitalRequirements && <div><h4 className="text-xs font-semibold text-slate-900 mb-1">Capital Requirements</h4><p className="whitespace-pre-wrap">{r.capitalRequirements}</p></div>}
                {r.outstandingQuestions && <div className="md:col-span-2"><h4 className="text-xs font-semibold text-slate-900 mb-1">Outstanding Questions</h4><p className="whitespace-pre-wrap">{r.outstandingQuestions}</p></div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
