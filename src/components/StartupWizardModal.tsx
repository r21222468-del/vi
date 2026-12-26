import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calculator,
  CheckCircle2,
  Circle,
  Compass,
  ExternalLink,
  Loader2,
  Rocket,
  SearchCheck,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import {
  INITIAL_COMPETITOR_TARGETS,
  RESEARCH_CATEGORIES,
  ROLE_LABELS,
  TARGET_COUNTRIES,
} from '../lib/constants';
import { calculateFinancialModel } from '../lib/financialModel';
import { formatErrorMessage } from '../lib/firebase';
import { evaluateEmployeeWorkflow, getWizardStorageKey } from '../lib/workflow';
import {
  saveFinancialScenario,
  saveProviderProfile,
  saveResearchEntry,
  seedInitialCompetitorTargets,
} from '../services/firestoreService';
import type { FinancialAssumptionInput, NavPageId } from '../types/models';

const TOTAL_SCREENS = 6; // 0 = Welcome, 1..5 = Steps 1..5

const fmtUsd = (n: number | null) =>
  n === null
    ? '—'
    : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n);

export function StartupWizardModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (page: NavPageId) => void;
}) {
  const { member, user } = useAuth();
  const {
    researchEntries,
    competitors,
    providers,
    assumptions,
    weeklyMetrics,
    canEditResearch,
    canEditFinancials,
    pushToast,
  } = useWorkspace();

  const [screen, setScreen] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState(true);
  const [busy, setBusy] = useState(false);

  // Step 1 Quick-Add Research
  const [resTitle, setResTitle] = useState('');
  const [resCategory, setResCategory] = useState<string>(RESEARCH_CATEGORIES[2]);
  const [resCountry, setResCountry] = useState<string>('United States');
  const [resUrl, setResUrl] = useState('');
  const [resFindings, setResFindings] = useState('');

  // Step 3 Quick-Add Provider
  const [provName, setProvName] = useState('');
  const [provCity, setProvCity] = useState('');
  const [provSpecialties, setProvSpecialties] = useState('');
  const [provWebsite, setProvWebsite] = useState('');

  // Step 4 Quick Base Financial Model
  const [fin, setFin] = useState<FinancialAssumptionInput>({
    qualifiedLeadsPerMonth: assumptions.base?.qualifiedLeadsPerMonth ?? 100,
    bookingConversionPct: assumptions.base?.bookingConversionPct ?? 12,
    treatmentCompletionPct: assumptions.base?.treatmentCompletionPct ?? 80,
    coordinationFeeUsd: assumptions.base?.coordinationFeeUsd ?? 1500,
    directVariableCostUsd: assumptions.base?.directVariableCostUsd ?? 300,
    marketingCostPerLeadUsd: assumptions.base?.marketingCostPerLeadUsd ?? 40,
    fixedOverheadPerMonthUsd: assumptions.base?.fixedOverheadPerMonthUsd ?? 8000,
  });

  useEffect(() => {
    if (assumptions.base) {
      setFin({
        qualifiedLeadsPerMonth: assumptions.base.qualifiedLeadsPerMonth,
        bookingConversionPct: assumptions.base.bookingConversionPct,
        treatmentCompletionPct: assumptions.base.treatmentCompletionPct,
        coordinationFeeUsd: assumptions.base.coordinationFeeUsd,
        directVariableCostUsd: assumptions.base.directVariableCostUsd,
        marketingCostPerLeadUsd: assumptions.base.marketingCostPerLeadUsd,
        fixedOverheadPerMonthUsd: assumptions.base.fixedOverheadPerMonthUsd,
      });
    }
  }, [assumptions.base]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const workflow = useMemo(
    () =>
      evaluateEmployeeWorkflow({
        researchEntries,
        competitors,
        providers,
        assumptions,
        weeklyMetrics,
      }),
    [researchEntries, competitors, providers, assumptions, weeklyMetrics]
  );

  const liveFin = useMemo(() => calculateFinancialModel(fin), [fin]);

  if (!open) return null;

  const persistDismissIfChecked = () => {
    if (dontShowAgain && user?.uid) {
      try {
        window.localStorage.setItem(getWizardStorageKey(user.uid), '1');
      } catch {
        // Ignore storage errors in restricted browsing modes
      }
    }
  };

  const handleDismiss = () => {
    persistDismissIfChecked();
    onClose();
  };

  const handleJump = (pageId: NavPageId) => {
    persistDismissIfChecked();
    onNavigate(pageId);
    onClose();
  };

  const handleQuickAddResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !resTitle.trim()) return;
    setBusy(true);
    try {
      await saveResearchEntry(member, {
        title: resTitle.trim(),
        category: resCategory,
        country: resCountry,
        description: 'Added via Interactive Startup Wizard',
        findings: resFindings.trim(),
        sourceUrl: resUrl.trim(),
        sourcePublicationDate: '',
        retrievalDate: new Date().toISOString().slice(0, 10),
        evidenceType: resUrl.trim() ? 'Industry Report' : 'Web Extraction (Unverified)',
        confidenceRating: resUrl.trim() ? 'Medium' : 'Low',
        reviewStatus: 'Under review',
        supportingDocIds: [],
      });
      setResTitle('');
      setResUrl('');
      setResFindings('');
      pushToast('Research entry saved. You can validate it in Step 1 or the Visual Hub.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadCompetitors = async () => {
    if (!member) return;
    const existingNames = new Set(competitors.map((c) => c.companyName.toLowerCase()));
    if (existingNames.size >= INITIAL_COMPETITOR_TARGETS.length) {
      pushToast('All 5 target competitors are already tracked.', 'info');
      return;
    }
    setBusy(true);
    try {
      if (competitors.length === 0) {
        await seedInitialCompetitorTargets(member);
        pushToast('Added 5 target competitors ready for research.', 'success');
      } else {
        pushToast('Some competitors already exist. Open the full Competitors page to add any missing ones.', 'info');
      }
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAddProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member || !provName.trim() || !provCity.trim()) return;
    setBusy(true);
    try {
      await saveProviderProfile(member, {
        name: provName.trim(),
        city: provCity.trim(),
        specialties: provSpecialties.trim(),
        website: provWebsite.trim(),
        publishedContact: '',
        partnershipContact: '',
        partnershipStatus: 'Researched',
        pricingInfo: '',
        leadAcceptanceProcess: '',
        partnershipModel: '',
        source: provWebsite.trim(),
        followUpDate: '',
        internalNotes: 'Added via Interactive Startup Wizard',
      });
      setProvName('');
      setProvCity('');
      setProvSpecialties('');
      setProvWebsite('');
      pushToast('Hospital prospect saved to your pipeline.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBaseModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member) return;
    setBusy(true);
    try {
      await saveFinancialScenario({
        actor: member,
        scenario: 'base',
        values: fin,
        notes: 'Saved via Interactive Startup Wizard (estimate only — not actuals).',
        previous: assumptions.base,
      });
      pushToast('Base financial scenario saved.', 'success');
    } catch (err) {
      pushToast(formatErrorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const currentStepEval = screen >= 1 && screen <= 5 ? workflow.steps[screen - 1] : null;
  const tabLabels = ['Welcome', '1. Research', '2. Competitors', '3. Hospitals', '4. Financials', '5. Actuals & Finish'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="startup-wizard-title"
    >
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden">
        {/* Top Navy Header */}
        <div className="bg-[#0b1528] text-white px-5 sm:px-6 pt-5 pb-4 shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-blue-300">
                <Rocket className="w-3.5 h-3.5" />
                <span>Startup Onboarding Wizard</span>
              </div>
              <h2 id="startup-wizard-title" className="mt-1 text-lg sm:text-xl font-semibold leading-tight">
                {screen === 0
                  ? 'Welcome to MedTravel Intelligence'
                  : currentStepEval?.title || 'Validation Wizard'}
              </h2>
            </div>
            <button
              type="button"
              aria-label="Close startup wizard"
              onClick={handleDismiss}
              className="p-1.5 text-slate-300 hover:text-white hover:bg-white/10 rounded-md cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Clickable Step Tabs */}
          <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
            {tabLabels.map((label, idx) => {
              const active = screen === idx;
              const stepDone = idx >= 1 && idx <= 5 && workflow.steps[idx - 1].status === 'complete';
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => setScreen(idx)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1d4ed8] text-white'
                      : stepDone
                        ? 'bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                        : 'bg-white/10 text-slate-300 hover:bg-white/20'
                  }`}
                >
                  {stepDone && <CheckCircle2 className="w-3 h-3 shrink-0" />}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 bg-[#f4f6fa]">
          {/* SCREEN 0: WELCOME */}
          {screen === 0 && (
            <>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <p className="text-sm text-slate-700 leading-relaxed">
                  Hi <span className="font-semibold text-slate-900">{member?.displayName || 'Team Member'}</span>
                  {member ? ` (${ROLE_LABELS[member.role]})` : ''}. This quick interactive wizard walks you through all{' '}
                  <span className="font-semibold text-slate-900">5 validation steps</span> so you can add real evidence right here—or jump straight to the full page whenever you prefer.
                </p>

                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-700">Current workspace readiness</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {workflow.completedSteps}/{workflow.totalSteps} steps validated ({workflow.completionPct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${workflow.allReady ? 'bg-emerald-600' : 'bg-[#1d4ed8]'}`}
                      style={{ width: `${Math.max(2, workflow.completionPct)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                  <SearchCheck className="w-5 h-5 text-[#1d4ed8] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">Steps 1–3: Market &amp; Supply</div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Log cited market findings, track 5 competitors, and list Indian hospital prospects.
                    </p>
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
                  <Calculator className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-slate-900">Steps 4–5: Model &amp; Reality</div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Test Base case break-even economics and track real weekly results separately.
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Ground rules:</span> Never enter patient-identifiable health data (names, medical records, diagnoses) and never invent fake revenue or competitor numbers. Mark unknown private figures as &ldquo;Not publicly disclosed&rdquo;.
                </div>
              </div>
            </>
          )}

          {/* LIVE CHECKLIST FOR STEPS 1–5 */}
          {currentStepEval && (
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <p className="text-xs text-slate-600">{currentStepEval.purpose}</p>
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded shrink-0 ${
                    currentStepEval.status === 'complete'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {currentStepEval.completedChecks}/{currentStepEval.totalChecks} checks passed
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {currentStepEval.checks.map((c) => (
                  <div
                    key={c.id}
                    className={`flex items-start gap-2 p-2.5 rounded-lg border text-[11px] ${
                      c.passed
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    {c.passed ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <span className="leading-snug">{c.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SCREEN 1: MARKET RESEARCH */}
          {screen === 1 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#1d4ed8]" />
                  <h3 className="text-sm font-semibold text-slate-900">Quick-Add First Research Entry</h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleJump('research')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer"
                >
                  <span>Open full Research page</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {canEditResearch ? (
                <form onSubmit={handleQuickAddResearch} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label htmlFor="wiz-res-title" className="block text-xs font-medium text-slate-700 mb-1">
                        Finding title
                      </label>
                      <input
                        id="wiz-res-title"
                        required
                        value={resTitle}
                        onChange={(e) => setResTitle(e.target.value)}
                        placeholder="e.g. Knee replacement pricing: India vs US"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-res-cat" className="block text-xs font-medium text-slate-700 mb-1">
                        Category
                      </label>
                      <select
                        id="wiz-res-cat"
                        value={resCategory}
                        onChange={(e) => setResCategory(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        {RESEARCH_CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="wiz-res-country" className="block text-xs font-medium text-slate-700 mb-1">
                        Market / Country
                      </label>
                      <select
                        id="wiz-res-country"
                        value={resCountry}
                        onChange={(e) => setResCountry(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        {TARGET_COUNTRIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="wiz-res-url" className="block text-xs font-medium text-slate-700 mb-1">
                        Verifiable source URL (https://...)
                      </label>
                      <input
                        id="wiz-res-url"
                        type="url"
                        value={resUrl}
                        onChange={(e) => setResUrl(e.target.value)}
                        placeholder="https://www.example.com/report"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="wiz-res-find" className="block text-xs font-medium text-slate-700 mb-1">
                        Key evidence notes
                      </label>
                      <textarea
                        id="wiz-res-find"
                        rows={2}
                        value={resFindings}
                        onChange={(e) => setResFindings(e.target.value)}
                        placeholder="Summarize verified facts with publication date..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500">
                      Current entries: <span className="font-mono font-semibold text-slate-800">{researchEntries.length}</span>
                    </span>
                    <button
                      type="submit"
                      disabled={busy || !resTitle.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                    >
                      {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Save Research Entry</span>
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-xs text-slate-600">
                  Your current role has read-only access for research entries. Click &ldquo;Open full Research page&rdquo; to inspect existing findings.
                </p>
              )}
            </div>
          )}

          {/* SCREEN 2: COMPETITORS */}
          {screen === 2 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#1d4ed8]" />
                  <h3 className="text-sm font-semibold text-slate-900">Seed the 5 Initial Target Competitors</h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleJump('competitors')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer"
                >
                  <span>Open full Competitors page</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {INITIAL_COMPETITOR_TARGETS.map((target) => {
                  const exists = competitors.some(
                    (c) => c.companyName.toLowerCase() === target.companyName.toLowerCase()
                  );
                  return (
                    <div
                      key={target.companyName}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border text-xs ${
                        exists ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950' : 'bg-slate-50 border-slate-200 text-slate-800'
                      }`}
                    >
                      <span className="font-medium truncate">{target.companyName}</span>
                      {exists ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <span className="text-[11px] text-slate-500 shrink-0">Not added</span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <span className="text-[11px] text-slate-500">
                  Private revenue/funding defaults to &ldquo;Not publicly disclosed&rdquo;.
                </span>
                {canEditResearch && (
                  <button
                    type="button"
                    disabled={busy || competitors.length >= 5}
                    onClick={() => void handleLoadCompetitors()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0b1528] rounded-md hover:bg-slate-800 disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{competitors.length >= 5 ? 'Targets Loaded' : 'Load 5 Target Competitors'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* SCREEN 3: HOSPITALS & PROVIDERS */}
          {screen === 3 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#1d4ed8]" />
                  <h3 className="text-sm font-semibold text-slate-900">Quick-Add an Indian Hospital Prospect</h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleJump('providers')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer"
                >
                  <span>Open full Hospital CRM</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {canEditResearch ? (
                <form onSubmit={handleQuickAddProvider} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="wiz-prov-name" className="block text-xs font-medium text-slate-700 mb-1">
                        Hospital / Clinic name
                      </label>
                      <input
                        id="wiz-prov-name"
                        required
                        value={provName}
                        onChange={(e) => setProvName(e.target.value)}
                        placeholder="e.g. Apollo Hospitals"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-prov-city" className="block text-xs font-medium text-slate-700 mb-1">
                        City
                      </label>
                      <input
                        id="wiz-prov-city"
                        required
                        value={provCity}
                        onChange={(e) => setProvCity(e.target.value)}
                        placeholder="e.g. Chennai"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-prov-spec" className="block text-xs font-medium text-slate-700 mb-1">
                        Specialties
                      </label>
                      <input
                        id="wiz-prov-spec"
                        value={provSpecialties}
                        onChange={(e) => setProvSpecialties(e.target.value)}
                        placeholder="e.g. Orthopedics, Cardiology"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label htmlFor="wiz-prov-web" className="block text-xs font-medium text-slate-700 mb-1">
                        Public website
                      </label>
                      <input
                        id="wiz-prov-web"
                        type="url"
                        value={provWebsite}
                        onChange={(e) => setProvWebsite(e.target.value)}
                        placeholder="https://www.hospital.com"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500">
                      Hospitals saved: <span className="font-mono font-semibold text-slate-800">{providers.length}</span>
                    </span>
                    <button
                      type="submit"
                      disabled={busy || !provName.trim() || !provCity.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                    >
                      {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Add Hospital</span>
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-xs text-slate-600">
                  Your current role has read-only access for hospital records.
                </p>
              )}
            </div>
          )}

          {/* SCREEN 4: FINANCIAL MODEL */}
          {screen === 4 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-[#1d4ed8]" />
                  <h3 className="text-sm font-semibold text-slate-900">Quick Base Case Break-Even Calculator</h3>
                </div>
                <button
                  type="button"
                  onClick={() => handleJump('financials')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#1d4ed8] hover:underline cursor-pointer"
                >
                  <span>Open full Financial Model</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              <form onSubmit={handleSaveBaseModel} className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="wiz-leads" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Qualified Leads / Mo
                    </label>
                    <input
                      id="wiz-leads"
                      type="number"
                      min={0}
                      value={fin.qualifiedLeadsPerMonth}
                      onChange={(e) => setFin({ ...fin, qualifiedLeadsPerMonth: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="wiz-conv" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Booking Conv %
                    </label>
                    <input
                      id="wiz-conv"
                      type="number"
                      min={0}
                      max={100}
                      value={fin.bookingConversionPct}
                      onChange={(e) => setFin({ ...fin, bookingConversionPct: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="wiz-comp" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Completion %
                    </label>
                    <input
                      id="wiz-comp"
                      type="number"
                      min={0}
                      max={100}
                      value={fin.treatmentCompletionPct}
                      onChange={(e) => setFin({ ...fin, treatmentCompletionPct: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="wiz-fee" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Coordination Fee ($)
                    </label>
                    <input
                      id="wiz-fee"
                      type="number"
                      min={0}
                      value={fin.coordinationFeeUsd}
                      onChange={(e) => setFin({ ...fin, coordinationFeeUsd: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="wiz-var" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Variable Cost ($)
                    </label>
                    <input
                      id="wiz-var"
                      type="number"
                      min={0}
                      value={fin.directVariableCostUsd}
                      onChange={(e) => setFin({ ...fin, directVariableCostUsd: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="wiz-cpl" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Cost per Lead ($)
                    </label>
                    <input
                      id="wiz-cpl"
                      type="number"
                      min={0}
                      value={fin.marketingCostPerLeadUsd}
                      onChange={(e) => setFin({ ...fin, marketingCostPerLeadUsd: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <label htmlFor="wiz-fixed" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Fixed Monthly Overhead ($)
                    </label>
                    <input
                      id="wiz-fixed"
                      type="number"
                      min={0}
                      value={fin.fixedOverheadPerMonthUsd}
                      onChange={(e) => setFin({ ...fin, fixedOverheadPerMonthUsd: Number(e.target.value) || 0 })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                </div>

                {/* Live Output Preview */}
                <div className="grid grid-cols-3 gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-center">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Est. Revenue</div>
                    <div className="mt-0.5 text-sm font-mono font-semibold text-slate-900 tabular-nums">
                      {fmtUsd(liveFin.grossRevenue)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Est. Profit/Loss</div>
                    <div
                      className={`mt-0.5 text-sm font-mono font-semibold tabular-nums ${
                        liveFin.operatingResult >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {fmtUsd(liveFin.operatingResult)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Break-Even Leads</div>
                    <div className="mt-0.5 text-sm font-mono font-semibold text-[#1d4ed8] tabular-nums">
                      {liveFin.breakEvenLeads !== null ? liveFin.breakEvenLeads : 'Not reachable'}
                    </div>
                  </div>
                </div>

                {canEditFinancials && (
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                    >
                      {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Save Base Scenario</span>
                    </button>
                  </div>
                )}
              </form>
            </div>
          )}

          {/* SCREEN 5: WEEKLY ACTUALS & FINISH */}
          {screen === 5 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Final Step: Real Weekly Actuals &amp; Visual Hub</h3>
                  <p className="mt-1 text-xs text-slate-600 max-w-xl">
                    Log only real, verified enquiries, quotes, bookings, completed treatments, revenue, and ad spend each week. Never mix estimates into Step 5.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleJump('weekly')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0b1528] rounded-md hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <span>Log Weekly Actuals</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-1">
                {workflow.steps.map((s) => {
                  const done = s.status === 'complete';
                  return (
                    <button
                      key={s.pageId}
                      type="button"
                      onClick={() => setScreen(s.stepNumber)}
                      className={`text-left p-3 rounded-lg border text-xs cursor-pointer transition-colors ${
                        done
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px]">STEP {s.stepNumber}</span>
                        {done ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </div>
                      <div className="mt-1 font-semibold truncate">{s.shortTitle}</div>
                      <div className="mt-0.5 text-[11px] opacity-80">
                        {s.completedChecks}/{s.totalChecks} checks
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="rounded border-slate-300 text-[#1d4ed8]"
            />
            <span>Don&apos;t show automatically on next login</span>
          </label>

          <div className="flex items-center gap-2">
            {screen > 0 && (
              <button
                type="button"
                onClick={() => setScreen((s) => Math.max(0, s - 1))}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}

            {screen < TOTAL_SCREENS - 1 ? (
              <button
                type="button"
                onClick={() => setScreen((s) => Math.min(TOTAL_SCREENS - 1, s + 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1d4ed8] rounded-md hover:bg-blue-800 cursor-pointer"
              >
                <span>{screen === 0 ? 'Start Step 1' : `Continue to Step ${screen + 1}`}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleJump('hub')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#059669] rounded-md hover:bg-emerald-700 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Finish &amp; Open Visual Hub</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
