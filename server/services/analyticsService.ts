import {
  DashboardAnalytics,
  InvestigationStatus,
  ItemCategory,
  RecoveryStage,
  SafeUser,
  UserRole,
  VerificationState,
} from '../../src/types/domain.ts';
import { store } from '../db/store.ts';

export function computeDashboardAnalytics(viewer: SafeUser): DashboardAnalytics {
  const db = store.snapshot();
  const scopeByOrg = viewer.role !== UserRole.PLATFORM_ADMIN && viewer.organizationId;

  const lostItems = scopeByOrg
    ? db.lostItems.filter((i) => i.organizationId === viewer.organizationId)
    : db.lostItems;
  const foundItems = scopeByOrg
    ? db.foundItems.filter((i) => i.organizationId === viewer.organizationId)
    : db.foundItems;
  const matches = scopeByOrg
    ? db.matchCandidates.filter((m) => m.organizationId === viewer.organizationId)
    : db.matchCandidates;
  const investigations = scopeByOrg
    ? db.investigations.filter((i) => i.organizationId === viewer.organizationId)
    : db.investigations;
  const verifications = scopeByOrg
    ? db.verificationSessions.filter((v) => v.organizationId === viewer.organizationId)
    : db.verificationSessions;
  const recoveries = scopeByOrg
    ? db.recoveryRequests.filter((r) => r.organizationId === viewer.organizationId)
    : db.recoveryRequests;
  const recoveryRecords = scopeByOrg
    ? db.recoveryRecords.filter((r) => r.organizationId === viewer.organizationId)
    : db.recoveryRecords;

  const lostByCategory = new Map<string, number>();
  const lostCountByOrg = new Map<string, number>();
  for (const item of lostItems) {
    lostByCategory.set(item.category, (lostByCategory.get(item.category) || 0) + 1);
    if (item.organizationId) {
      lostCountByOrg.set(item.organizationId, (lostCountByOrg.get(item.organizationId) || 0) + 1);
    }
  }

  const foundByCategory = new Map<string, number>();
  const foundCountByOrg = new Map<string, number>();
  for (const item of foundItems) {
    foundByCategory.set(item.category, (foundByCategory.get(item.category) || 0) + 1);
    if (item.organizationId) {
      foundCountByOrg.set(item.organizationId, (foundCountByOrg.get(item.organizationId) || 0) + 1);
    }
  }

  const reportsByCategory = Object.values(ItemCategory)
    .map((category) => ({
      category,
      lost: lostByCategory.get(category) || 0,
      found: foundByCategory.get(category) || 0,
    }))
    .filter((row) => row.lost > 0 || row.found > 0);

  const matchByStatus = new Map<string, number>();
  let potentialMatches = 0;
  for (const m of matches) {
    matchByStatus.set(m.status, (matchByStatus.get(m.status) || 0) + 1);
    if (m.status !== 'Rejected') potentialMatches += 1;
  }

  const matchStatuses = ['Potential Match', 'Verification Requested', 'Verified', 'Rejected', 'Flagged'];
  const matchStatusDistribution = matchStatuses
    .map((status) => ({
      status,
      count: matchByStatus.get(status) || 0,
    }))
    .filter((row) => row.count > 0);

  const stageCounts = new Map<string, number>();
  for (const r of recoveries) {
    stageCounts.set(r.stage, (stageCounts.get(r.stage) || 0) + 1);
  }
  const recoveryStats = Object.values(RecoveryStage).map((stage) => ({
    stage: stage.replace(/_/g, ' '),
    count: stageCounts.get(stage) || 0,
  }));

  const orgsToShow = scopeByOrg
    ? db.organizations.filter((o) => o.id === viewer.organizationId)
    : db.organizations;

  const recoveriesByOrg = new Map<string, number>();
  for (const r of db.recoveryRecords) {
    if (r.organizationId) {
      recoveriesByOrg.set(r.organizationId, (recoveriesByOrg.get(r.organizationId) || 0) + 1);
    }
  }

  // When org-scoped, lostCountByOrg/foundCountByOrg are already populated; for platform admin they span all orgs
  const allLostByOrg = scopeByOrg ? lostCountByOrg : lostCountByOrg;
  const allFoundByOrg = scopeByOrg ? foundCountByOrg : foundCountByOrg;
  const organizationActivity = orgsToShow.map((org) => ({
    organization: org.name,
    reports: (allLostByOrg.get(org.id) || 0) + (allFoundByOrg.get(org.id) || 0),
    recoveries: recoveriesByOrg.get(org.id) || 0,
  }));

  const agentMap = new Map<string, { total: number; durationSum: number; completed: number }>();
  for (const exec of db.agentExecutions) {
    const entry = agentMap.get(exec.agentName) || { total: 0, durationSum: 0, completed: 0 };
    entry.total += 1;
    entry.durationSum += exec.durationMs;
    if (exec.state === 'COMPLETED' || exec.state === 'WAITING_FOR_REVIEW') {
      entry.completed += 1;
    }
    agentMap.set(exec.agentName, entry);
  }

  const agentExecutionStats = Array.from(agentMap.entries()).map(([agent, stat]) => ({
    agent,
    executions: stat.total,
    avgDurationMs: stat.total > 0 ? Math.round(stat.durationSum / stat.total) : 0,
    completed: stat.completed,
  }));

  let activeInvestigations = 0;
  for (const i of investigations) {
    if (i.status !== InvestigationStatus.RECOVERED && i.status !== InvestigationStatus.CLOSED) {
      activeInvestigations += 1;
    }
  }

  let pendingVerification = 0;
  for (const v of verifications) {
    if (
      v.status === VerificationState.PENDING ||
      v.status === VerificationState.IN_PROGRESS ||
      v.status === VerificationState.RECOMMENDED_FOR_REVIEW ||
      v.status === VerificationState.ADDITIONAL_EVIDENCE_REQUIRED
    ) {
      pendingVerification += 1;
    }
  }

  return {
    totals: {
      lostReports: lostItems.length,
      foundReports: foundItems.length,
      potentialMatches,
      activeInvestigations,
      pendingVerification,
      successfulRecoveries: recoveryRecords.length,
    },
    reportsByCategory,
    matchStatusDistribution,
    recoveryStats,
    organizationActivity,
    agentExecutionStats,
  };
}
