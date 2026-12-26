import React, { createContext, useContext, useEffect, useState } from 'react';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { PROJECT_ID } from '../services/firestoreService';
import type {
  ActivityLog,
  AgentAnalysis,
  CompetitorProfile,
  DocExpiryRecord,
  DocumentRecord,
  FinancialAssumption,
  InvestorReport,
  NotificationRecord,
  ProjectRecord,
  ProviderProfile,
  ResearchEntry,
  ResearchSource,
  RiskEntry,
  ScenarioKey,
  StepWorkflowDoc,
  TaskItem,
  TeamInvite,
  TeamMember,
  ValueChainStateDoc,
  WeeklyMetric,
  WorkspaceConfigDoc,
} from '../types/models';
import type {
  HospitalScorecardRatings,
  MarketMatrixEntryInput,
} from '../lib/selectionTools';
import type { HospitalSlaRecord } from '../lib/pilotTools';
import type { CustomFormTemplate } from '../lib/formBuilder';
import { useAuth } from './AuthContext';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface WorkspaceContextValue {
  project: ProjectRecord | null;
  assumptions: Partial<Record<ScenarioKey, FinancialAssumption>>;
  weeklyMetrics: WeeklyMetric[];
  researchEntries: ResearchEntry[];
  researchSources: ResearchSource[];
  competitors: CompetitorProfile[];
  providers: ProviderProfile[];
  documents: DocumentRecord[];
  tasks: TaskItem[];
  notifications: NotificationRecord[];
  activityLogs: ActivityLog[];
  agentAnalyses: AgentAnalysis[];
  investorReports: InvestorReport[];
  risks: RiskEntry[];
  valueChainStates: Record<string, ValueChainStateDoc>;
  stepWorkflows: Record<string, StepWorkflowDoc>;
  hospitalScorecards: Record<string, HospitalScorecardRatings>;
  marketMatrixEntries: MarketMatrixEntryInput[] | null;
  hospitalSlas: Record<string, HospitalSlaRecord>;
  pilotGateSignoffs: Record<string, boolean>;
  complianceChecks: Record<string, boolean>;
  docExpiries: Record<string, DocExpiryRecord>;
  customForms: CustomFormTemplate[];
  teamMembers: TeamMember[];
  invites: TeamInvite[];
  loading: boolean;
  syncError: string | null;
  serverStatus: {
    geminiConfigured: boolean;
    firecrawlConfigured: boolean;
    embeddingsReady: boolean;
    decisionsReady: boolean;
  };
  canEditFinancials: boolean;
  canEditResearch: boolean;
  isFounder: boolean;
  isFounder1: boolean;
  isInvestor: boolean;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { authReady, user, member } = useAuth();
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [assumptions, setAssumptions] = useState<Partial<Record<ScenarioKey, FinancialAssumption>>>({});
  const [weeklyMetrics, setWeeklyMetrics] = useState<WeeklyMetric[]>([]);
  const [researchEntries, setResearchEntries] = useState<ResearchEntry[]>([]);
  const [researchSources, setResearchSources] = useState<ResearchSource[]>([]);
  const [competitors, setCompetitors] = useState<CompetitorProfile[]>([]);
  const [providers, setProviders] = useState<ProviderProfile[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [agentAnalyses, setAgentAnalyses] = useState<AgentAnalysis[]>([]);
  const [investorReports, setInvestorReports] = useState<InvestorReport[]>([]);
  const [risks, setRisks] = useState<RiskEntry[]>([]);
  const [valueChainStates, setValueChainStates] = useState<Record<string, ValueChainStateDoc>>({});
  const [stepWorkflows, setStepWorkflows] = useState<Record<string, StepWorkflowDoc>>({});
  const [hospitalScorecards, setHospitalScorecards] = useState<Record<string, HospitalScorecardRatings>>({});
  const [marketMatrixEntries, setMarketMatrixEntries] = useState<MarketMatrixEntryInput[] | null>(null);
  const [hospitalSlas, setHospitalSlas] = useState<Record<string, HospitalSlaRecord>>({});
  const [pilotGateSignoffs, setPilotGateSignoffs] = useState<Record<string, boolean>>({});
  const [complianceChecks, setComplianceChecks] = useState<Record<string, boolean>>({});
  const [docExpiries, setDocExpiries] = useState<Record<string, DocExpiryRecord>>({});
  const [customForms, setCustomForms] = useState<CustomFormTemplate[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [serverStatus, setServerStatus] = useState({
    geminiConfigured: false,
    firecrawlConfigured: false,
    embeddingsReady: false,
    decisionsReady: false,
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = (text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  };

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const role = member?.role || 'pending';
  const active = authReady && Boolean(user?.emailVerified) && Boolean(member) && member?.status === 'active' && role !== 'pending';
  const isFounder1 = role === 'founder_1';
  const isFounder = role === 'founder_1' || role === 'founder_2';
  const isInvestor = role === 'investor';
  const canEditFinancials = isFounder || role === 'co_founder';
  const canEditResearch = isFounder || role === 'co_founder' || role === 'researcher';

  // Fetch non-sensitive server integration booleans
  useEffect(() => {
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setServerStatus({
            geminiConfigured: Boolean(data.geminiConfigured),
            firecrawlConfigured: Boolean(data.firecrawlConfigured),
            embeddingsReady: Boolean(data.embeddingsReady ?? data.geminiConfigured),
            decisionsReady: Boolean(data.decisionsReady ?? data.geminiConfigured),
          });
        }
      })
      .catch(() => {
        // Leave false when running in static-only preview
      });
  }, []);

  useEffect(() => {
    if (!active || !user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setSyncError(null);
    const unsubs: Array<() => void> = [];

    const onErr = (op: OperationType, path: string) => (err: unknown) => {
      try {
        handleFirestoreError(err, op, path);
      } catch (wrapped) {
        setSyncError(wrapped instanceof Error ? wrapped.message : 'Sync permission error.');
      }
    };

    // Project root
    unsubs.push(
      onSnapshot(
        doc(db, 'projects', PROJECT_ID),
        (snap) => {
          setProject(snap.exists() ? { id: snap.id, ...(snap.data() as Omit<ProjectRecord, 'id'>) } : null);
          setLoading(false);
        },
        onErr(OperationType.GET, `projects/${PROJECT_ID}`)
      )
    );

    // Team members directory
    unsubs.push(
      onSnapshot(
        query(collection(db, 'teamMembers'), limit(50)),
        (snap) => {
          setTeamMembers(snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<TeamMember, 'uid'>) })));
        },
        onErr(OperationType.LIST, 'teamMembers')
      )
    );

    // Invites (founders only)
    if (isFounder) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'invites'), limit(50)),
          (snap) => {
            setInvites(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeamInvite, 'id'>) })));
          },
          onErr(OperationType.LIST, 'invites')
        )
      );
    }

    // Helper for project-scoped subcollections
    const subCol = <T extends { id: string }>(
      colName: string,
      setter: (items: T[]) => void,
      extraConstraints: Parameters<typeof query>[1][] = []
    ) => {
      const q = query(
        collection(db, 'projects', PROJECT_ID, colName),
        where('projectId', '==', PROJECT_ID),
        ...extraConstraints,
        limit(100)
      );
      unsubs.push(
        onSnapshot(
          q,
          (snap) => setter(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T)),
          onErr(OperationType.LIST, `projects/${PROJECT_ID}/${colName}`)
        )
      );
    };

    // Financial assumptions
    unsubs.push(
      onSnapshot(
        query(collection(db, 'projects', PROJECT_ID, 'financialAssumptions'), where('projectId', '==', PROJECT_ID), limit(10)),
        (snap) => {
          const map: Partial<Record<ScenarioKey, FinancialAssumption>> = {};
          snap.docs.forEach((d) => {
            const item = { id: d.id as ScenarioKey, ...(d.data() as Omit<FinancialAssumption, 'id'>) };
            map[item.scenario] = item;
          });
          setAssumptions(map);
        },
        onErr(OperationType.LIST, `projects/${PROJECT_ID}/financialAssumptions`)
      )
    );

    subCol<WeeklyMetric>('weeklyMetrics', setWeeklyMetrics);
    subCol<ResearchEntry>('researchEntries', setResearchEntries);
    subCol<CompetitorProfile>('competitorProfiles', setCompetitors);
    subCol<AgentAnalysis>('agentAnalyses', setAgentAnalyses);
    subCol<RiskEntry>('riskRegister', setRisks);

    // Investor-scoped collections
    if (isInvestor) {
      subCol<DocumentRecord>('documents', setDocuments, [where('accessScope', '==', 'investor')]);
      subCol<InvestorReport>('investorReports', setInvestorReports, [where('published', '==', true)]);
    } else {
      subCol<ResearchSource>('researchSources', setResearchSources);
      subCol<ProviderProfile>('providerProfiles', setProviders);
      subCol<DocumentRecord>('documents', setDocuments);
      subCol<TaskItem>('tasks', setTasks);
      subCol<ActivityLog>('activityLogs', (items) => {
        const sorted = [...items].sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setActivityLogs(sorted);
      });
      subCol<InvestorReport>('investorReports', setInvestorReports);

      // Internal-only Value Chain baseline, Step ownership/approval, and Selection configs
      subCol<ValueChainStateDoc>('valueChainState', (items) => {
        const map: Record<string, ValueChainStateDoc> = {};
        items.forEach((item) => {
          map[item.id] = item;
        });
        setValueChainStates(map);
      });
      subCol<StepWorkflowDoc>('stepWorkflow', (items) => {
        const map: Record<string, StepWorkflowDoc> = {};
        items.forEach((item) => {
          map[item.id] = item;
        });
        setStepWorkflows(map);
      });
      subCol<WorkspaceConfigDoc>('workspaceConfigs', (items) => {
        const scoreDoc = items.find((i) => i.id === 'hospital_scorecards');
        if (scoreDoc) {
          try {
            const parsed = JSON.parse(scoreDoc.payloadJson) as Record<string, HospitalScorecardRatings>;
            setHospitalScorecards(parsed && typeof parsed === 'object' ? parsed : {});
          } catch {
            setHospitalScorecards({});
          }
        }
        const marketDoc = items.find((i) => i.id === 'market_matrix');
        if (marketDoc) {
          try {
            const parsed = JSON.parse(marketDoc.payloadJson) as MarketMatrixEntryInput[];
            setMarketMatrixEntries(Array.isArray(parsed) ? parsed : null);
          } catch {
            setMarketMatrixEntries(null);
          }
        }
        const slaDoc = items.find((i) => i.id === 'hospital_slas');
        if (slaDoc) {
          try {
            const parsed = JSON.parse(slaDoc.payloadJson) as Record<string, HospitalSlaRecord>;
            setHospitalSlas(parsed && typeof parsed === 'object' ? parsed : {});
          } catch {
            setHospitalSlas({});
          }
        }
        const gateDoc = items.find((i) => i.id === 'pilot_gates');
        if (gateDoc) {
          try {
            const parsed = JSON.parse(gateDoc.payloadJson) as Record<string, boolean>;
            setPilotGateSignoffs(parsed && typeof parsed === 'object' ? parsed : {});
          } catch {
            setPilotGateSignoffs({});
          }
        }
        const compDoc = items.find((i) => i.id === 'compliance_checks');
        if (compDoc) {
          try {
            const parsed = JSON.parse(compDoc.payloadJson) as Record<string, boolean>;
            setComplianceChecks(parsed && typeof parsed === 'object' ? parsed : {});
          } catch {
            setComplianceChecks({});
          }
        }
        const expDoc = items.find((i) => i.id === 'doc_expiries');
        if (expDoc) {
          try {
            const parsed = JSON.parse(expDoc.payloadJson) as Record<string, DocExpiryRecord>;
            setDocExpiries(parsed && typeof parsed === 'object' ? parsed : {});
          } catch {
            setDocExpiries({});
          }
        }
        const formsDoc = items.find((i) => i.id === 'custom_forms');
        if (formsDoc) {
          try {
            const parsed = JSON.parse(formsDoc.payloadJson) as CustomFormTemplate[];
            setCustomForms(Array.isArray(parsed) ? parsed : []);
          } catch {
            setCustomForms([]);
          }
        }
      });
    }

    // Notifications (recipient-scoped)
    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'projects', PROJECT_ID, 'notifications'),
          where('projectId', '==', PROJECT_ID),
          where('recipientUid', '==', user.uid),
          limit(30)
        ),
        (snap) => {
          const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationRecord, 'id'>) }));
          items.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
          setNotifications(items);
        },
        onErr(OperationType.LIST, `projects/${PROJECT_ID}/notifications`)
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [active, user?.uid, isFounder, isInvestor]);

  return (
    <WorkspaceContext.Provider
      value={{
        project,
        assumptions,
        weeklyMetrics,
        researchEntries,
        researchSources,
        competitors,
        providers,
        documents,
        tasks,
        notifications,
        activityLogs,
        agentAnalyses,
        investorReports,
        risks,
        valueChainStates,
        stepWorkflows,
        hospitalScorecards,
        marketMatrixEntries,
        hospitalSlas,
        pilotGateSignoffs,
        complianceChecks,
        docExpiries,
        customForms,
        teamMembers,
        invites,
        loading,
        syncError,
        serverStatus,
        canEditFinancials,
        canEditResearch,
        isFounder,
        isFounder1,
        isInvestor,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
