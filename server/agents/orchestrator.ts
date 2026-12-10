import crypto from 'crypto';
import {
  AgentExecutionRecord,
  AgentMessage,
  AgentName,
  AgentState,
  AppNotification,
  FoundItemPrivate,
  Investigation,
  InvestigationStatus,
  LostItemPrivate,
  MatchCandidate,
  RecoveryRequest,
  RecoveryStage,
  VerificationSessionPublic,
  VerificationState,
} from '../../src/types/domain.ts';
import { store } from '../db/store.ts';
import { summarizeInvestigationWithGemini } from '../services/geminiService.ts';
import {
  matchFoundAgainstCandidates,
  matchLostAgainstCandidates,
} from './matchIntelligence.ts';
import {
  evaluateClaimantVerification,
  generatePrivateVerificationQuestions,
} from './ownershipVerifier.ts';
import { runVisionDetective } from './visionDetective.ts';

function nextUniqueInvestigationId(existing: Investigation[]): string {
  const existingIds = new Set(existing.map((i) => i.id));
  let maxNum = 0;
  for (const item of existing) {
    const match = /^INV-(\d+)$/.exec(item.id);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  let candidateNum = maxNum + 1;
  let candidateId = `INV-${String(candidateNum).padStart(3, '0')}`;
  while (existingIds.has(candidateId)) {
    candidateNum += 1;
    candidateId = `INV-${String(candidateNum).padStart(3, '0')}`;
  }
  return candidateId;
}

async function recordAgentExecution(
  exec: Omit<AgentExecutionRecord, 'id' | 'startedAt' | 'completedAt'> & { durationMs: number }
): Promise<AgentExecutionRecord> {
  const now = new Date().toISOString();
  const full: AgentExecutionRecord = {
    ...exec,
    id: `EXEC-${crypto.randomUUID().slice(0, 10)}`,
    startedAt: now,
    completedAt: now,
  };
  await store.runTransaction((db) => {
    db.agentExecutions.unshift(full);
    if (db.agentExecutions.length > 200) db.agentExecutions.length = 200;
  });
  return full;
}

async function recordAgentMessage(msg: Omit<AgentMessage, 'id' | 'timestamp'>): Promise<AgentMessage> {
  const full: AgentMessage = {
    ...msg,
    id: `MSG-${crypto.randomUUID().slice(0, 10)}`,
    timestamp: new Date().toISOString(),
  };
  await store.runTransaction((db) => {
    db.agentMessages.unshift(full);
    if (db.agentMessages.length > 300) db.agentMessages.length = 300;
  });
  return full;
}

async function pushNotification(notif: Omit<AppNotification, 'id' | 'read' | 'createdAt'>): Promise<void> {
  await store.runTransaction((db) => {
    db.notifications.unshift({
      ...notif,
      id: `NOTIF-${crypto.randomUUID().slice(0, 10)}`,
      read: false,
      createdAt: new Date().toISOString(),
    });
  });
}

export async function orchestrateLostReport(lostItemId: string): Promise<{
  matches: MatchCandidate[];
  investigations: Investigation[];
}> {
  const snap = store.snapshot();
  const lost = snap.lostItems.find((l) => l.id === lostItemId);
  if (!lost) throw new Error('Lost item not found for orchestration.');

  // Step 1: Chief Detective dispatches Vision Detective
  await recordAgentMessage({
    investigationId: null,
    reportId: lost.id,
    fromAgent: AgentName.CHIEF_DETECTIVE,
    toAgent: AgentName.VISION_DETECTIVE,
    messageType: 'ANALYZE_LOST_REPORT',
    summary: `Analyze image and extract visual signature for ${lost.id}`,
    payload: { itemName: lost.itemName, hasImage: lost.imageUrls.length > 0 },
  });

  const tVisionStart = Date.now();
  const visionResult = await runVisionDetective({
    imageUrl: lost.imageUrls[0],
    itemName: lost.itemName,
    category: lost.category,
    brand: lost.brand,
    color: lost.color,
    description: lost.description,
  });

  await store.runTransaction((db) => {
    const target = db.lostItems.find((l) => l.id === lost.id);
    if (target) target.visionAnalysis = visionResult;
  });

  await recordAgentExecution({
    investigationId: null,
    reportId: lost.id,
    agentName: AgentName.VISION_DETECTIVE,
    state: AgentState.COMPLETED,
    inputSummary: `Analyzed lost report ${lost.id} (${lost.itemName})`,
    outputSummary: `Extracted ${visionResult.category} / ${visionResult.brand} / ${visionResult.color} (${visionResult.features.length} features)`,
    source: visionResult.source === 'gemini' ? 'gemini' : 'deterministic',
    retries: 0,
    durationMs: Math.max(5, Date.now() - tVisionStart),
    error: null,
  });

  // Step 2: Match Intelligence + Location Detective across available found reports
  const tMatchStart = Date.now();
  const currentSnap = store.snapshot();
  const availableFound = currentSnap.foundItems.filter(
    (f) => f.status === 'Available' || f.status === 'Matched'
  );
  const existingMatchKeys = new Set(
    currentSnap.matchCandidates.map((m) => `${m.lostItemId}::${m.foundItemId}`)
  );

  const createdMatches = await matchLostAgainstCandidates({
    lost,
    candidates: availableFound,
    organizations: currentSnap.organizations,
    existingMatchKeys,
  });
  const createdInvestigations: Investigation[] = [];

  for (const candidate of createdMatches) {
    const found = availableFound.find((f) => f.id === candidate.foundItemId);
    if (!found) continue;

    const summaryRes = await summarizeInvestigationWithGemini({
      lostItemName: lost.itemName,
      foundItemName: found.itemName,
      weightedScore: candidate.weightedScore,
      locationReasoning: candidate.locationReasoning,
    });

    let inv!: Investigation;
    await store.runTransaction((db) => {
      const invId = nextUniqueInvestigationId(db.investigations);
      inv = {
        id: invId,
        lostItemId: lost.id,
        foundItemId: found.id,
        matchCandidateId: candidate.id,
        organizationId: lost.organizationId,
        matchScore: candidate.weightedScore,
        status: InvestigationStatus.POTENTIAL_MATCH,
        verificationRequired: true,
        summary: summaryRes.summary,
        summarySource: summaryRes.source,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.matchCandidates.unshift(candidate);
      db.investigations.unshift(inv);
      const l = db.lostItems.find((x) => x.id === lost.id);
      if (l) l.status = 'Matched';
      const f = db.foundItems.find((x) => x.id === found.id);
      if (f) f.status = 'Matched';
    });
    createdInvestigations.push(inv);

    await recordAgentMessage({
      investigationId: inv.id,
      reportId: lost.id,
      fromAgent: AgentName.MATCH_INTELLIGENCE,
      toAgent: AgentName.CHIEF_DETECTIVE,
      messageType: 'MATCH_IDENTIFIED',
      summary: `Candidate ${found.id} matched ${lost.id} with weighted score ${candidate.weightedScore}/100`,
      payload: { matchId: candidate.id, weightedScore: candidate.weightedScore },
    });

    await pushNotification({
      userId: lost.reporterId,
      organizationId: lost.organizationId,
      type: 'POTENTIAL_MATCH',
      title: `Potential Match Found (${candidate.weightedScore}/100)`,
      message: `"${found.itemName}" found at ${found.foundLocation} matches your lost report "${lost.itemName}". Review and request ownership verification.`,
      relatedId: inv.id,
    });
  }

  await recordAgentExecution({
    investigationId: createdInvestigations[0]?.id || null,
    reportId: lost.id,
    agentName: AgentName.MATCH_INTELLIGENCE,
    state: AgentState.COMPLETED,
    inputSummary: `Screened ${availableFound.length} found item(s) for ${lost.id}`,
    outputSummary: `Identified ${createdMatches.length} viable match candidate(s)`,
    source: createdMatches.some((m) => m.scoringSource === 'gemini_hybrid') ? 'hybrid' : 'deterministic',
    retries: 0,
    durationMs: Math.max(6, Date.now() - tMatchStart),
    error: null,
  });

  await recordAgentExecution({
    investigationId: createdInvestigations[0]?.id || null,
    reportId: lost.id,
    agentName: AgentName.CHIEF_DETECTIVE,
    state: createdMatches.length > 0 ? AgentState.WAITING_FOR_REVIEW : AgentState.COMPLETED,
    inputSummary: `Coordinated pipeline for ${lost.id}`,
    outputSummary:
      createdMatches.length > 0
        ? `Opened ${createdInvestigations.length} investigation(s) and notified reporter`
        : 'No matching found items yet; report remains active for incoming found items',
    source: 'deterministic',
    retries: 0,
    durationMs: 8,
    error: null,
  });

  return { matches: createdMatches, investigations: createdInvestigations };
}

export async function orchestrateFoundReport(foundItemId: string): Promise<{
  matches: MatchCandidate[];
  investigations: Investigation[];
}> {
  const snap = store.snapshot();
  const found = snap.foundItems.find((f) => f.id === foundItemId);
  if (!found) throw new Error('Found item not found for orchestration.');

  await recordAgentMessage({
    investigationId: null,
    reportId: found.id,
    fromAgent: AgentName.CHIEF_DETECTIVE,
    toAgent: AgentName.VISION_DETECTIVE,
    messageType: 'ANALYZE_FOUND_REPORT',
    summary: `Analyze image and extract visual signature for ${found.id}`,
    payload: { itemName: found.itemName, hasImage: found.imageUrls.length > 0 },
  });

  const tVisionStart = Date.now();
  const visionResult = await runVisionDetective({
    imageUrl: found.imageUrls[0],
    itemName: found.itemName,
    category: found.category,
    brand: found.brand,
    color: found.color,
    description: found.publicDescription,
  });

  await store.runTransaction((db) => {
    const target = db.foundItems.find((f) => f.id === found.id);
    if (target) target.visionAnalysis = visionResult;
  });

  await recordAgentExecution({
    investigationId: null,
    reportId: found.id,
    agentName: AgentName.VISION_DETECTIVE,
    state: AgentState.COMPLETED,
    inputSummary: `Analyzed found report ${found.id} (${found.itemName})`,
    outputSummary: `Extracted ${visionResult.category} / ${visionResult.brand} / ${visionResult.color}`,
    source: visionResult.source === 'gemini' ? 'gemini' : 'deterministic',
    retries: 0,
    durationMs: Math.max(5, Date.now() - tVisionStart),
    error: null,
  });

  const tMatchStart = Date.now();
  const currentSnap = store.snapshot();
  const activeLost = currentSnap.lostItems.filter(
    (l) => l.status === 'Active' || l.status === 'Matched'
  );
  const existingMatchKeys = new Set(
    currentSnap.matchCandidates.map((m) => `${m.lostItemId}::${m.foundItemId}`)
  );

  const createdMatches = await matchFoundAgainstCandidates({
    found,
    candidates: activeLost,
    organizations: currentSnap.organizations,
    existingMatchKeys,
  });
  const createdInvestigations: Investigation[] = [];

  for (const candidate of createdMatches) {
    const lost = activeLost.find((l) => l.id === candidate.lostItemId);
    if (!lost) continue;

    const summaryRes = await summarizeInvestigationWithGemini({
      lostItemName: lost.itemName,
      foundItemName: found.itemName,
      weightedScore: candidate.weightedScore,
      locationReasoning: candidate.locationReasoning,
    });

    let inv!: Investigation;
    await store.runTransaction((db) => {
      const invId = nextUniqueInvestigationId(db.investigations);
      inv = {
        id: invId,
        lostItemId: lost.id,
        foundItemId: found.id,
        matchCandidateId: candidate.id,
        organizationId: lost.organizationId,
        matchScore: candidate.weightedScore,
        status: InvestigationStatus.POTENTIAL_MATCH,
        verificationRequired: true,
        summary: summaryRes.summary,
        summarySource: summaryRes.source,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.matchCandidates.unshift(candidate);
      db.investigations.unshift(inv);
      const l = db.lostItems.find((x) => x.id === lost.id);
      if (l) l.status = 'Matched';
      const f = db.foundItems.find((x) => x.id === found.id);
      if (f) f.status = 'Matched';
    });
    createdInvestigations.push(inv);

    await pushNotification({
      userId: lost.reporterId,
      organizationId: lost.organizationId,
      type: 'POTENTIAL_MATCH',
      title: `Potential Match Found (${candidate.weightedScore}/100)`,
      message: `A newly found "${found.itemName}" at ${found.foundLocation} matches your lost report "${lost.itemName}".`,
      relatedId: inv.id,
    });
  }

  await recordAgentExecution({
    investigationId: createdInvestigations[0]?.id || null,
    reportId: found.id,
    agentName: AgentName.MATCH_INTELLIGENCE,
    state: AgentState.COMPLETED,
    inputSummary: `Screened ${activeLost.length} active lost report(s) against ${found.id}`,
    outputSummary: `Identified ${createdMatches.length} viable match candidate(s)`,
    source: createdMatches.some((m) => m.scoringSource === 'gemini_hybrid') ? 'hybrid' : 'deterministic',
    retries: 0,
    durationMs: Math.max(6, Date.now() - tMatchStart),
    error: null,
  });

  return { matches: createdMatches, investigations: createdInvestigations };
}

export async function startVerificationSession(params: {
  matchCandidateId: string;
  claimantUserId: string;
}): Promise<VerificationSessionPublic> {
  const snap = store.snapshot();
  const match = snap.matchCandidates.find((m) => m.id === params.matchCandidateId);
  if (!match) throw new Error('Match candidate not found.');

  // Return existing open verification session for this match & claimant if present
  const existing = snap.verificationSessions.find(
    (s) => s.matchCandidateId === match.id && s.claimantUserId === params.claimantUserId
  );
  if (existing) return existing;

  const found = snap.foundItems.find((f) => f.id === match.foundItemId);
  const lost = snap.lostItems.find((l) => l.id === match.lostItemId);
  const inv = snap.investigations.find((i) => i.matchCandidateId === match.id);
  if (!found || !lost || !inv) throw new Error('Linked investigation records missing.');

  const tStart = Date.now();
  const gen = await generatePrivateVerificationQuestions({
    itemName: found.itemName,
    category: found.category,
    brand: found.brand,
    privateDistinguishingDetails: found.privateDistinguishingCharacteristics,
  });

  const now = new Date().toISOString();
  const session: VerificationSessionPublic = {
    id: `VER-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    investigationId: inv.id,
    matchCandidateId: match.id,
    lostItemId: lost.id,
    foundItemId: found.id,
    organizationId: inv.organizationId,
    claimantUserId: params.claimantUserId,
    status: VerificationState.IN_PROGRESS,
    questions: gen.questions,
    claimantAnswers: {},
    aiConsistencyScore: null,
    aiRecommendation: null,
    inconsistencies: [],
    reviewedByAdminId: null,
    reviewNotes: null,
    createdAt: now,
    updatedAt: now,
  };

  const recoveryReq: RecoveryRequest = {
    id: `REC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    investigationId: inv.id,
    verificationSessionId: session.id,
    lostItemId: lost.id,
    foundItemId: found.id,
    organizationId: inv.organizationId,
    claimantUserId: params.claimantUserId,
    stage: RecoveryStage.VERIFICATION,
    handoverLocation: null,
    handoverScheduledAt: null,
    handoverCode: null,
    confirmedByAdminId: null,
    createdAt: now,
    updatedAt: now,
  };

  await store.runTransaction((db) => {
    db.verificationSessions.unshift(session);
    db.verificationAnswers.unshift({
      id: `VANS-${crypto.randomUUID().slice(0, 8)}`,
      verificationSessionId: session.id,
      referenceAnswers: {
        foundPrivate: found.privateDistinguishingCharacteristics,
        lostPrivate: lost.privateIdentifyingCharacteristics,
      },
      claimantAnswers: {},
      evaluationNotes: 'Pending claimant response.',
      updatedAt: now,
    });
    db.recoveryRequests.unshift(recoveryReq);
    const m = db.matchCandidates.find((x) => x.id === match.id);
    if (m) m.status = 'Verification Requested';
    const i = db.investigations.find((x) => x.id === inv.id);
    if (i) {
      i.status = InvestigationStatus.VERIFICATION_IN_PROGRESS;
      i.updatedAt = now;
    }
  });

  await recordAgentMessage({
    investigationId: inv.id,
    reportId: lost.id,
    fromAgent: AgentName.CHIEF_DETECTIVE,
    toAgent: AgentName.OWNERSHIP_VERIFIER,
    messageType: 'START_VERIFICATION',
    summary: `Generated ${gen.questions.length} verification questions for session ${session.id}`,
    payload: { verificationSessionId: session.id, questionCount: gen.questions.length },
  });

  await recordAgentExecution({
    investigationId: inv.id,
    reportId: lost.id,
    agentName: AgentName.OWNERSHIP_VERIFIER,
    state: AgentState.WAITING_FOR_REVIEW,
    inputSummary: `Initiated verification for ${inv.id}`,
    outputSummary: `Session ${session.id} awaiting claimant answers`,
    source: gen.source === 'gemini' ? 'gemini' : 'deterministic',
    retries: 0,
    durationMs: Math.max(5, Date.now() - tStart),
    error: null,
  });

  await pushNotification({
    userId: params.claimantUserId,
    organizationId: inv.organizationId,
    type: 'VERIFICATION_REQUEST',
    title: 'Ownership Verification Ready',
    message: `Answer ${gen.questions.length} private verification questions for investigation ${inv.id}.`,
    relatedId: session.id,
  });

  return session;
}

export async function submitClaimantVerificationAnswers(params: {
  sessionId: string;
  claimantUserId: string;
  answers: Record<string, string>;
}): Promise<VerificationSessionPublic> {
  const snap = store.snapshot();
  const session = snap.verificationSessions.find((s) => s.id === params.sessionId);
  if (!session) throw new Error('Verification session not found.');
  if (session.claimantUserId !== params.claimantUserId) {
    throw new Error('Forbidden: only the claimant can submit answers for this session.');
  }
  if (session.status === VerificationState.APPROVED || session.status === VerificationState.REJECTED) {
    throw new Error('Verification session is already finalized.');
  }

  const protectedAns = snap.verificationAnswers.find((a) => a.verificationSessionId === session.id);
  if (!protectedAns) throw new Error('Protected reference answers record not found.');

  const tStart = Date.now();
  const evalResult = await evaluateClaimantVerification({
    questions: session.questions,
    referenceDetails: protectedAns.referenceAnswers.foundPrivate || '',
    lostPrivateDetails: protectedAns.referenceAnswers.lostPrivate || '',
    claimantAnswers: params.answers,
  });

  const now = new Date().toISOString();
  await store.runTransaction((db) => {
    const s = db.verificationSessions.find((x) => x.id === session.id)!;
    s.claimantAnswers = params.answers;
    s.aiConsistencyScore = evalResult.consistencyScore;
    s.aiRecommendation = evalResult.recommendation;
    s.inconsistencies = evalResult.inconsistencies;
    s.status = evalResult.recommendedState;
    s.updatedAt = now;

    const a = db.verificationAnswers.find((x) => x.verificationSessionId === session.id);
    if (a) {
      a.claimantAnswers = params.answers;
      a.evaluationNotes = evalResult.recommendation;
      a.updatedAt = now;
    }

    const inv = db.investigations.find((x) => x.id === session.investigationId);
    if (inv) {
      inv.status = InvestigationStatus.WAITING_FOR_REVIEW;
      inv.updatedAt = now;
    }

    const rec = db.recoveryRequests.find((x) => x.verificationSessionId === session.id);
    if (rec && evalResult.recommendedState === VerificationState.RECOMMENDED_FOR_REVIEW) {
      rec.stage = RecoveryStage.HUMAN_REVIEW;
      rec.updatedAt = now;
    }
  });

  await recordAgentExecution({
    investigationId: session.investigationId,
    reportId: session.lostItemId,
    agentName: AgentName.OWNERSHIP_VERIFIER,
    state: AgentState.WAITING_FOR_REVIEW,
    inputSummary: `Evaluated claimant answers for ${session.id}`,
    outputSummary: `Alignment score ${evalResult.consistencyScore}/100 -> ${evalResult.recommendedState}`,
    source: evalResult.source === 'gemini' ? 'gemini' : 'deterministic',
    retries: 0,
    durationMs: Math.max(5, Date.now() - tStart),
    error: null,
  });

  // Notify org admins in that organization for human approval
  const admins = store.snapshot().users.filter(
    (u) =>
      u.role === 'PLATFORM_ADMIN' ||
      (u.role === 'ORG_ADMIN' && Boolean(session.organizationId) && u.organizationId === session.organizationId)
  );
  for (const admin of admins) {
    await pushNotification({
      userId: admin.id,
      organizationId: session.organizationId,
      type: 'ADMIN_REVIEW',
      title: `Human Review Required (${session.investigationId})`,
      message: `Verification session ${session.id} scored ${evalResult.consistencyScore}/100 (${evalResult.recommendedState}). Please review and approve/reject.`,
      relatedId: session.id,
    });
  }

  return store.snapshot().verificationSessions.find((s) => s.id === session.id)!;
}
