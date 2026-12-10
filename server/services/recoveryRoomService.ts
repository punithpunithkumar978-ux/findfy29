import crypto from 'crypto';
import {
  AgentExecutionRecord,
  AgentMessage,
  AgentName,
  AgentState,
  AppNotification,
  AppreciationMessage,
  CollectionArrangement,
  EvidenceType,
  FoundItemPrivate,
  FoundResponse,
  Investigation,
  InvestigationStatus,
  ItemCondition,
  LostItemPrivate,
  MatchCandidate,
  MatchScoreBreakdown,
  RecoveryAttachment,
  RecoveryConfirmation,
  RecoveryFeedback,
  RecoveryMessage,
  RecoveryRecord,
  RecoveryRequest,
  RecoveryRoom,
  RecoverySenderRole,
  RecoveryStage,
  RecoveryTimelineEvent,
  RecoveryWorkflowStatus,
  SafeUser,
  UserDashboardSummary,
  UserRole,
  VerificationEvidence,
  VerificationSessionPublic,
  VerificationState,
  VideoCallSession,
} from '../../src/types/domain.ts';
import { runLocationDetective } from '../agents/locationDetective.ts';
import {
  computeBrandAndColorScore,
  computeCategoryScore,
  computeImageFeatureSimilarity,
  computeLexicalSimilarity,
  computeWeightedScore,
} from '../agents/matchIntelligence.ts';
import { generatePrivateVerificationQuestions } from '../agents/ownershipVerifier.ts';
import { runVisionDetective } from '../agents/visionDetective.ts';
import { store } from '../db/store.ts';
import {
  analyzeVerificationEvidenceWithGemini,
  compareDescriptionsWithGemini,
  generateVerificationAssistantGuidance,
  summarizeInvestigationWithGemini,
} from './geminiService.ts';
import { realtimeBus } from './realtimeBus.ts';
import { saveValidatedRoomAttachment } from './uploadService.ts';

const VALID_TRANSITIONS: Record<RecoveryWorkflowStatus, RecoveryWorkflowStatus[]> = {
  [RecoveryWorkflowStatus.LOST_REPORT_PUBLISHED]: [
    RecoveryWorkflowStatus.FOUND_RESPONSE_RECEIVED,
    RecoveryWorkflowStatus.AI_ANALYSIS_IN_PROGRESS,
    RecoveryWorkflowStatus.CANCELLED,
  ],
  [RecoveryWorkflowStatus.FOUND_RESPONSE_RECEIVED]: [
    RecoveryWorkflowStatus.AI_ANALYSIS_IN_PROGRESS,
    RecoveryWorkflowStatus.RECOVERY_ROOM_CREATED,
    RecoveryWorkflowStatus.CANCELLED,
  ],
  [RecoveryWorkflowStatus.AI_ANALYSIS_IN_PROGRESS]: [
    RecoveryWorkflowStatus.POTENTIAL_MATCH_IDENTIFIED,
    RecoveryWorkflowStatus.RECOVERY_ROOM_CREATED,
    RecoveryWorkflowStatus.NO_MATCH,
  ],
  [RecoveryWorkflowStatus.POTENTIAL_MATCH_IDENTIFIED]: [
    RecoveryWorkflowStatus.RECOVERY_ROOM_CREATED,
    RecoveryWorkflowStatus.MATCH_REJECTED,
  ],
  [RecoveryWorkflowStatus.RECOVERY_ROOM_CREATED]: [
    RecoveryWorkflowStatus.CONVERSATION_ACTIVE,
    RecoveryWorkflowStatus.VERIFICATION_PENDING,
    RecoveryWorkflowStatus.EVIDENCE_SUBMITTED,
    RecoveryWorkflowStatus.VIDEO_VERIFICATION_OPTIONAL,
    RecoveryWorkflowStatus.MATCH_REJECTED,
    RecoveryWorkflowStatus.DISPUTED,
    RecoveryWorkflowStatus.CANCELLED,
  ],
  [RecoveryWorkflowStatus.CONVERSATION_ACTIVE]: [
    RecoveryWorkflowStatus.VERIFICATION_PENDING,
    RecoveryWorkflowStatus.EVIDENCE_SUBMITTED,
    RecoveryWorkflowStatus.VIDEO_VERIFICATION_OPTIONAL,
    RecoveryWorkflowStatus.HUMAN_REVIEW_PENDING,
    RecoveryWorkflowStatus.MATCH_REJECTED,
    RecoveryWorkflowStatus.DISPUTED,
    RecoveryWorkflowStatus.CANCELLED,
  ],
  [RecoveryWorkflowStatus.VERIFICATION_PENDING]: [
    RecoveryWorkflowStatus.CONVERSATION_ACTIVE,
    RecoveryWorkflowStatus.EVIDENCE_SUBMITTED,
    RecoveryWorkflowStatus.VIDEO_VERIFICATION_OPTIONAL,
    RecoveryWorkflowStatus.HUMAN_REVIEW_PENDING,
    RecoveryWorkflowStatus.VERIFICATION_APPROVED,
    RecoveryWorkflowStatus.VERIFICATION_FAILED,
    RecoveryWorkflowStatus.DISPUTED,
  ],
  [RecoveryWorkflowStatus.EVIDENCE_SUBMITTED]: [
    RecoveryWorkflowStatus.EVIDENCE_SUBMITTED,
    RecoveryWorkflowStatus.VIDEO_VERIFICATION_OPTIONAL,
    RecoveryWorkflowStatus.HUMAN_REVIEW_PENDING,
    RecoveryWorkflowStatus.VERIFICATION_APPROVED,
    RecoveryWorkflowStatus.VERIFICATION_PENDING,
    RecoveryWorkflowStatus.VERIFICATION_FAILED,
    RecoveryWorkflowStatus.DISPUTED,
  ],
  [RecoveryWorkflowStatus.VIDEO_VERIFICATION_OPTIONAL]: [
    RecoveryWorkflowStatus.CONVERSATION_ACTIVE,
    RecoveryWorkflowStatus.EVIDENCE_SUBMITTED,
    RecoveryWorkflowStatus.HUMAN_REVIEW_PENDING,
    RecoveryWorkflowStatus.VERIFICATION_APPROVED,
    RecoveryWorkflowStatus.VERIFICATION_FAILED,
    RecoveryWorkflowStatus.DISPUTED,
  ],
  [RecoveryWorkflowStatus.HUMAN_REVIEW_PENDING]: [
    RecoveryWorkflowStatus.EVIDENCE_SUBMITTED,
    RecoveryWorkflowStatus.VIDEO_VERIFICATION_OPTIONAL,
    RecoveryWorkflowStatus.VERIFICATION_APPROVED,
    RecoveryWorkflowStatus.VERIFICATION_PENDING,
    RecoveryWorkflowStatus.VERIFICATION_FAILED,
    RecoveryWorkflowStatus.DISPUTED,
  ],
  [RecoveryWorkflowStatus.VERIFICATION_APPROVED]: [
    RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING,
    RecoveryWorkflowStatus.COLLECTION_SCHEDULED,
    RecoveryWorkflowStatus.DISPUTED,
  ],
  [RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING]: [
    RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING,
    RecoveryWorkflowStatus.COLLECTION_SCHEDULED,
    RecoveryWorkflowStatus.DISPUTED,
    RecoveryWorkflowStatus.CANCELLED,
  ],
  [RecoveryWorkflowStatus.COLLECTION_SCHEDULED]: [
    RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING,
    RecoveryWorkflowStatus.AWAITING_HANDOVER_CONFIRMATION,
    RecoveryWorkflowStatus.DISPUTED,
    RecoveryWorkflowStatus.CANCELLED,
  ],
  [RecoveryWorkflowStatus.AWAITING_HANDOVER_CONFIRMATION]: [
    RecoveryWorkflowStatus.RECOVERED,
    RecoveryWorkflowStatus.DISPUTED,
  ],
  [RecoveryWorkflowStatus.RECOVERED]: [
    RecoveryWorkflowStatus.FEEDBACK_PENDING,
    RecoveryWorkflowStatus.CLOSED,
  ],
  [RecoveryWorkflowStatus.FEEDBACK_PENDING]: [
    RecoveryWorkflowStatus.CLOSED,
  ],
  [RecoveryWorkflowStatus.CLOSED]: [],
  [RecoveryWorkflowStatus.NO_MATCH]: [
    RecoveryWorkflowStatus.CONVERSATION_ACTIVE,
  ],
  [RecoveryWorkflowStatus.MATCH_REJECTED]: [],
  [RecoveryWorkflowStatus.VERIFICATION_FAILED]: [
    RecoveryWorkflowStatus.EVIDENCE_SUBMITTED,
    RecoveryWorkflowStatus.DISPUTED,
  ],
  [RecoveryWorkflowStatus.CANCELLED]: [],
  [RecoveryWorkflowStatus.DISPUTED]: [
    RecoveryWorkflowStatus.HUMAN_REVIEW_PENDING,
    RecoveryWorkflowStatus.CLOSED,
  ],
};

export function assertValidRoomTransition(
  current: RecoveryWorkflowStatus,
  next: RecoveryWorkflowStatus
): void {
  if (current === next) return;
  const allowed = VALID_TRANSITIONS[current] || [];
  if (!allowed.includes(next)) {
    throw new Error(`Invalid recovery status transition from ${current} to ${next}.`);
  }
}

export function canUserAccessRoom(room: RecoveryRoom, user: SafeUser): boolean {
  if (user.role === UserRole.PLATFORM_ADMIN) return true;
  if (
    user.role === UserRole.ORG_ADMIN &&
    Boolean(room.organizationId) &&
    user.organizationId === room.organizationId
  ) {
    return true;
  }
  return room.ownerUserId === user.id || room.finderUserId === user.id;
}

function getParticipantRole(room: RecoveryRoom, user: SafeUser): RecoverySenderRole {
  if (room.ownerUserId === user.id) return 'OWNER';
  if (room.finderUserId === user.id) return 'FINDER';
  return 'ADMIN';
}

function nextUniqueRoomId(rooms: RecoveryRoom[]): string {
  const year = new Date().getFullYear();
  const prefix = `FR-${year}-`;
  const existingIds = new Set(rooms.map((r) => r.id));
  let maxNum = 0;
  for (const r of rooms) {
    const match = /^FR-\d{4}-(\d+)$/.exec(r.id);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  let candidateNum = maxNum + 1;
  let candidateId = `${prefix}${String(candidateNum).padStart(3, '0')}`;
  while (existingIds.has(candidateId)) {
    candidateNum += 1;
    candidateId = `${prefix}${String(candidateNum).padStart(3, '0')}`;
  }
  return candidateId;
}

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

function appendTimelineSync(
  timeline: RecoveryTimelineEvent[],
  params: Omit<RecoveryTimelineEvent, 'id' | 'timestamp'>
): RecoveryTimelineEvent {
  const evt: RecoveryTimelineEvent = {
    ...params,
    id: `RTL-${crypto.randomUUID().slice(0, 10)}`,
    timestamp: new Date().toISOString(),
  };
  timeline.push(evt);
  return evt;
}

function createNotificationSync(
  notifications: AppNotification[],
  params: Omit<AppNotification, 'id' | 'read' | 'createdAt'>
): void {
  notifications.unshift({
    ...params,
    id: `NOTIF-${crypto.randomUUID().slice(0, 10)}`,
    read: false,
    createdAt: new Date().toISOString(),
  });
}

export async function submitFoundResponseAndOrchestrate(params: {
  lostItemId: string;
  finder: SafeUser;
  foundLocation: string;
  dateFound: string;
  approximateTime: string;
  coordinates?: { lat: number; lng: number } | null;
  itemCondition?: ItemCondition;
  observations: string;
  supportingNotes: string;
  initialMessage: string;
  imageUrls: string[];
  brandObserved: string;
  colorObserved: string;
  custodyLocation: string;
}): Promise<{
  foundResponse: FoundResponse;
  recoveryRoom: RecoveryRoom;
  match: MatchCandidate;
  investigation: Investigation;
}> {
  const snap = store.snapshot();
  const lost = snap.lostItems.find((l) => l.id === params.lostItemId);
  if (!lost) {
    throw new Error('Lost item report not found.');
  }
  if (lost.reporterId === params.finder.id) {
    throw new Error('Forbidden: the original reporter cannot submit a found response to their own lost report.');
  }
  if (lost.status === 'Recovered') {
    throw new Error('This lost item has already been recovered and closed.');
  }

  const lostOrg = snap.organizations.find((o) => o.id === lost.organizationId) || null;
  const finderOrg = snap.organizations.find((o) => o.id === params.finder.organizationId) || lostOrg;

  // Step 1: Vision Detective extracts visual features from finder photos/observations
  const tVisionStart = Date.now();
  const visionResult = await runVisionDetective({
    imageUrl: params.imageUrls[0],
    itemName: lost.itemName,
    category: lost.category,
    brand: params.brandObserved || lost.brand,
    color: params.colorObserved || lost.color,
    description: params.observations,
  });

  // Step 2: Location Detective evaluates geo + temporal alignment
  const locEval = runLocationDetective({
    lostLocation: lost.location,
    lostCoordinates: lost.coordinates,
    lostDate: lost.dateLost,
    lostTime: lost.approximateTime,
    foundLocation: params.foundLocation,
    foundCoordinates: params.coordinates || null,
    foundDate: params.dateFound,
    foundTime: params.approximateTime,
    lostOrg,
    foundOrg: finderOrg,
  });

  const now = new Date().toISOString();
  const foundItemId = `FOUND-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  const foundResponseId = `FRESP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  const syntheticFound: FoundItemPrivate = {
    id: foundItemId,
    finderId: params.finder.id,
    organizationId: lost.organizationId,
    organizationName: lost.organizationName,
    itemName: `${params.colorObserved || lost.color} ${lost.itemName}`.trim(),
    category: lost.category,
    brand: params.brandObserved || lost.brand || 'Unknown',
    color: params.colorObserved || lost.color,
    publicDescription: params.observations,
    foundLocation: params.foundLocation,
    dateFound: params.dateFound,
    approximateTime: params.approximateTime,
    coordinates: params.coordinates || null,
    imageUrls: params.imageUrls,
    custodyLocation: params.custodyLocation,
    visionAnalysis: visionResult,
    status: 'Matched',
    privateDistinguishingCharacteristics: params.supportingNotes || params.observations,
    createdAt: now,
    updatedAt: now,
  };

  // Step 3: Match Intelligence computes 0-100 similarity score breakdown (never auto-approves ownership)
  const categoryMatch = computeCategoryScore(lost.category, syntheticFound.category);
  const brandAndColor = computeBrandAndColorScore(
    lost.brand,
    syntheticFound.brand,
    lost.color,
    syntheticFound.color
  );
  const imageSimilarity = computeImageFeatureSimilarity(lost, syntheticFound);
  const lostText = `${lost.itemName} ${lost.brand} ${lost.color} ${lost.description}`;
  const foundText = `${syntheticFound.itemName} ${syntheticFound.brand} ${syntheticFound.color} ${params.observations}`;
  let descriptionSimilarity = computeLexicalSimilarity(lostText, foundText);
  const semantic = await compareDescriptionsWithGemini({
    lostDescription: lostText,
    foundDescription: foundText,
    lostFeatures: lost.visionAnalysis?.features || [],
    foundFeatures: visionResult.features,
  });
  let scoringSource: 'gemini_hybrid' | 'deterministic' = 'deterministic';
  let matchExplanation = `AI agents compared visual, textual, spatial, and temporal evidence (${locEval.reasoning}). Similarity is an indicator only; ownership still requires verification.`;
  if (semantic.source === 'gemini' && semantic.similarityScore >= 0) {
    descriptionSimilarity = Math.round(descriptionSimilarity * 0.4 + semantic.similarityScore * 0.6);
    scoringSource = 'gemini_hybrid';
    matchExplanation = `${semantic.explanation} (${locEval.reasoning})`;
  }

  const breakdown: MatchScoreBreakdown = {
    imageSimilarity,
    descriptionSimilarity: Math.max(35, descriptionSimilarity),
    categoryMatch,
    locationRelevance: locEval.locationScore,
    timestampRelevance: locEval.timestampScore,
    brandAndColor,
  };
  const weightedScore = computeWeightedScore(breakdown);

  const match: MatchCandidate = {
    id: `MATCH-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    lostItemId: lost.id,
    foundItemId: syntheticFound.id,
    foundResponseId,
    organizationId: lost.organizationId,
    weightedScore,
    breakdown,
    distanceKm: locEval.distanceKm,
    hoursApart: locEval.hoursApart,
    locationReasoning: locEval.reasoning,
    matchExplanation,
    scoringSource,
    status: 'Verification Requested',
    createdAt: now,
  };

  // Step 4: Ownership Verifier prepares non-leaking questions
  const genQuestions = await generatePrivateVerificationQuestions({
    itemName: lost.itemName,
    category: lost.category,
    brand: lost.brand,
    privateDistinguishingDetails: lost.privateIdentifyingCharacteristics,
  });

  const summaryRes = await summarizeInvestigationWithGemini({
    lostItemName: lost.itemName,
    foundItemName: syntheticFound.itemName,
    weightedScore,
    locationReasoning: locEval.reasoning,
  });

  let createdRoom!: RecoveryRoom;
  let createdResponse!: FoundResponse;
  let createdInvestigation!: Investigation;
  let timelineEvents: RecoveryTimelineEvent[] = [];

  await store.runTransaction((db) => {
    const invId = nextUniqueInvestigationId(db.investigations);
    const roomId = nextUniqueRoomId(db.recoveryRooms);

    createdInvestigation = {
      id: invId,
      lostItemId: lost.id,
      foundItemId: syntheticFound.id,
      foundResponseId,
      recoveryRoomId: roomId,
      matchCandidateId: match.id,
      organizationId: lost.organizationId,
      matchScore: weightedScore,
      status: InvestigationStatus.VERIFICATION_IN_PROGRESS,
      verificationRequired: true,
      summary: summaryRes.summary,
      summarySource: summaryRes.source,
      createdAt: now,
      updatedAt: now,
    };

    createdResponse = {
      id: foundResponseId,
      lostItemId: lost.id,
      finderId: params.finder.id,
      finderDisplayName: params.finder.name,
      organizationId: lost.organizationId,
      foundLocation: params.foundLocation,
      dateFound: params.dateFound,
      approximateTime: params.approximateTime,
      coordinates: params.coordinates || null,
      itemCondition: params.itemCondition || 'Good',
      observations: params.observations,
      supportingNotes: params.supportingNotes,
      initialMessage: params.initialMessage,
      imageUrls: params.imageUrls,
      visionAnalysis: visionResult,
      matchCandidateId: match.id,
      recoveryRoomId: roomId,
      status: RecoveryWorkflowStatus.VERIFICATION_PENDING,
      createdAt: now,
      updatedAt: now,
    };

    createdRoom = {
      id: roomId,
      lostItemId: lost.id,
      foundResponseId,
      foundItemId: syntheticFound.id,
      investigationId: invId,
      matchCandidateId: match.id,
      organizationId: lost.organizationId,
      ownerUserId: lost.reporterId,
      ownerDisplayName: lost.reporterName,
      finderUserId: params.finder.id,
      finderDisplayName: params.finder.name,
      itemName: lost.itemName,
      itemCategory: lost.category,
      itemImageUrl: lost.imageUrls[0] || params.imageUrls[0] || null,
      matchScore: weightedScore,
      matchBreakdown: breakdown,
      matchExplanation,
      status: RecoveryWorkflowStatus.VERIFICATION_PENDING,
      sessionApproved: false,
      sessionApprovedAt: null,
      sessionApprovedByAdminId: null,
      suspiciousFlagged: false,
      lastMessagePreview: 'Awaiting initial AI verification & reviewer approval before Recovery Session opens.',
      lastMessageAt: now,
      createdAt: now,
      updatedAt: now,
    };

    const verSession: VerificationSessionPublic = {
      id: `VER-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      investigationId: invId,
      recoveryRoomId: roomId,
      matchCandidateId: match.id,
      lostItemId: lost.id,
      foundItemId: syntheticFound.id,
      organizationId: lost.organizationId,
      claimantUserId: lost.reporterId,
      status: VerificationState.IN_PROGRESS,
      questions: genQuestions.questions,
      claimantAnswers: {},
      aiConsistencyScore: null,
      aiRecommendation: null,
      inconsistencies: [],
      reviewedByAdminId: null,
      reviewNotes: null,
      createdAt: now,
      updatedAt: now,
    };

    const recReq: RecoveryRequest = {
      id: `REC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      investigationId: invId,
      recoveryRoomId: roomId,
      verificationSessionId: verSession.id,
      lostItemId: lost.id,
      foundItemId: syntheticFound.id,
      organizationId: lost.organizationId,
      claimantUserId: lost.reporterId,
      stage: RecoveryStage.VERIFICATION,
      handoverLocation: null,
      handoverScheduledAt: null,
      handoverCode: null,
      confirmedByAdminId: null,
      createdAt: now,
      updatedAt: now,
    };

    db.foundItems.unshift(syntheticFound);
    db.foundResponses.unshift(createdResponse);
    db.matchCandidates.unshift(match);
    db.investigations.unshift(createdInvestigation);
    db.recoveryRooms.unshift(createdRoom);
    db.verificationSessions.unshift(verSession);
    db.verificationAnswers.unshift({
      id: `VANS-${crypto.randomUUID().slice(0, 8)}`,
      verificationSessionId: verSession.id,
      referenceAnswers: {
        foundPrivate: syntheticFound.privateDistinguishingCharacteristics,
        lostPrivate: lost.privateIdentifyingCharacteristics,
      },
      claimantAnswers: {},
      evaluationNotes: 'Pending verification inside Recovery Room.',
      updatedAt: now,
    });
    db.recoveryRequests.unshift(recReq);
    db.recoveryConfirmations.unshift({
      id: `RCONF-${crypto.randomUUID().slice(0, 8)}`,
      roomId,
      ownerConfirmed: false,
      ownerConfirmedAt: null,
      finderConfirmed: false,
      finderConfirmedAt: null,
      completed: false,
      completedAt: null,
      recoverySummary: null,
    });

    const lostTarget = db.lostItems.find((l) => l.id === lost.id);
    if (lostTarget && lostTarget.status === 'Active') {
      lostTarget.status = 'Matched';
      lostTarget.updatedAt = now;
    }

    // Room chat seed: AI orchestrator intro + Finder initial message
    db.recoveryMessages.push(
      {
        id: `RMSG-${crypto.randomUUID().slice(0, 10)}`,
        roomId,
        senderUserId: 'system',
        senderDisplayName: 'FINDLY AI Orchestrator',
        senderRole: 'AI_ASSISTANT',
        messageType: 'AI_GUIDANCE',
        body: `Private AI Recovery Room ${roomId} opened. Multi-agent matching computed ${weightedScore}% similarity (${locEval.reasoning}). Upload ownership proof or start a live video check before arranging collection.`,
        attachmentIds: [],
        readByUserIds: [params.finder.id],
        createdAt: now,
      },
      {
        id: `RMSG-${crypto.randomUUID().slice(0, 10)}`,
        roomId,
        senderUserId: params.finder.id,
        senderDisplayName: params.finder.name,
        senderRole: 'FINDER',
        messageType: 'TEXT',
        body: params.initialMessage,
        attachmentIds: [],
        readByUserIds: [params.finder.id],
        createdAt: now,
      }
    );

    // Real timeline entries
    const tl1 = appendTimelineSync(db.recoveryTimeline, {
      roomId,
      eventType: 'LOST_REPORT_PUBLISHED',
      title: 'Lost report published',
      description: `${lost.itemName} reported lost at ${lost.location}.`,
      actorName: lost.reporterName,
    });
    const tl2 = appendTimelineSync(db.recoveryTimeline, {
      roomId,
      eventType: 'FOUND_RESPONSE_RECEIVED',
      title: 'Found response submitted',
      description: `${params.finder.name} submitted found observations from ${params.foundLocation}.`,
      actorName: params.finder.name,
    });
    const tl3 = appendTimelineSync(db.recoveryTimeline, {
      roomId,
      eventType: 'RECOVERY_ROOM_CREATED',
      title: `AI Match (${weightedScore}%) & Recovery Room ${roomId} Created`,
      description: matchExplanation,
      actorName: 'Chief Detective',
    });
    timelineEvents = [tl1, tl2, tl3];

    // Record real agent executions & messages for all 5 agents
    const execs: AgentExecutionRecord[] = [
      {
        id: `EXEC-${crypto.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        agentName: AgentName.VISION_DETECTIVE,
        state: AgentState.COMPLETED,
        inputSummary: `Analyzed found response ${foundResponseId}`,
        outputSummary: `Extracted ${visionResult.features.length} visual features`,
        source: visionResult.source === 'gemini' ? 'gemini' : 'deterministic',
        retries: 0,
        durationMs: Math.max(5, Date.now() - tVisionStart),
        error: null,
        startedAt: now,
        completedAt: now,
      },
      {
        id: `EXEC-${crypto.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        agentName: AgentName.LOCATION_DETECTIVE,
        state: AgentState.COMPLETED,
        inputSummary: `Compared ${lost.location} vs ${params.foundLocation}`,
        outputSummary: locEval.reasoning,
        source: 'deterministic',
        retries: 0,
        durationMs: 8,
        error: null,
        startedAt: now,
        completedAt: now,
      },
      {
        id: `EXEC-${crypto.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        agentName: AgentName.MATCH_INTELLIGENCE,
        state: AgentState.COMPLETED,
        inputSummary: `Evaluated similarity between ${lost.id} and ${foundResponseId}`,
        outputSummary: `Similarity score ${weightedScore}/100`,
        source: scoringSource === 'gemini_hybrid' ? 'hybrid' : 'deterministic',
        retries: 0,
        durationMs: 14,
        error: null,
        startedAt: now,
        completedAt: now,
      },
      {
        id: `EXEC-${crypto.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        agentName: AgentName.OWNERSHIP_VERIFIER,
        state: AgentState.WAITING_FOR_REVIEW,
        inputSummary: `Prepared verification questions for ${roomId}`,
        outputSummary: `${genQuestions.questions.length} private prompts prepared`,
        source: genQuestions.source === 'gemini' ? 'gemini' : 'deterministic',
        retries: 0,
        durationMs: 12,
        error: null,
        startedAt: now,
        completedAt: now,
      },
      {
        id: `EXEC-${crypto.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        agentName: AgentName.CHIEF_DETECTIVE,
        state: AgentState.WAITING_FOR_REVIEW,
        inputSummary: `Orchestrated Found Response -> Recovery Room ${roomId}`,
        outputSummary: `Created room ${roomId} and notified reporter ${lost.reporterName}`,
        source: 'deterministic',
        retries: 0,
        durationMs: 6,
        error: null,
        startedAt: now,
        completedAt: now,
      },
    ];
    db.agentExecutions.unshift(...execs);

    const msgs: AgentMessage[] = [
      {
        id: `MSG-${crypto.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        fromAgent: AgentName.MATCH_INTELLIGENCE,
        toAgent: AgentName.CHIEF_DETECTIVE,
        messageType: 'FOUND_RESPONSE_MATCHED',
        summary: `Found response ${foundResponseId} scored ${weightedScore}/100 against ${lost.id}`,
        payload: { weightedScore, roomId },
        timestamp: now,
      },
    ];
    db.agentMessages.unshift(...msgs);

    // Notify original reporter & match notice
    createNotificationSync(db.notifications, {
      userId: lost.reporterId,
      organizationId: lost.organizationId,
      type: 'FOUND_RESPONSE',
      title: `GOOD NEWS! Match candidate for "${lost.itemName}" (${weightedScore}%)`,
      message: 'GOOD NEWS! Someone has reported finding an item that may match your lost report. FINDLY AI is checking the details. Open your report to view the response.',
      relatedId: foundResponseId,
      recoveryRoomId: roomId,
    });

    createNotificationSync(db.notifications, {
      userId: lost.reporterId,
      organizationId: lost.organizationId,
      type: 'POTENTIAL_MATCH',
      title: `Verification Required (${roomId})`,
      message: 'FINDLY AI identified a potential match. Verification is required.',
      relatedId: match.id,
      recoveryRoomId: roomId,
    });
  });

  for (const tl of timelineEvents) {
    realtimeBus.emit(createdRoom.id, 'timeline:appended', tl);
  }

  return {
    foundResponse: createdResponse,
    recoveryRoom: createdRoom,
    match,
    investigation: createdInvestigation,
  };
}

export async function approveRecoverySession(params: {
  roomId: string;
  reviewer: SafeUser;
  reviewNotes: string;
}): Promise<{ room: RecoveryRoom }> {
  if (params.reviewer.role !== UserRole.ORG_ADMIN && params.reviewer.role !== UserRole.PLATFORM_ADMIN) {
    throw new Error('Forbidden: only authorized organization or platform reviewers can approve Recovery Session entry.');
  }

  const now = new Date().toISOString();
  let updatedRoom!: RecoveryRoom;
  let timelineEvt!: RecoveryTimelineEvent;

  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error('Recovery room not found.');
    if (
      params.reviewer.role === UserRole.ORG_ADMIN &&
      (!r.organizationId || params.reviewer.organizationId !== r.organizationId)
    ) {
      throw new Error('Forbidden: cannot approve sessions outside your organization.');
    }

    r.sessionApproved = true;
    r.sessionApprovedAt = r.sessionApprovedAt || now;
    r.sessionApprovedByAdminId = params.reviewer.id;
    if (
      r.status === RecoveryWorkflowStatus.VERIFICATION_PENDING ||
      r.status === RecoveryWorkflowStatus.HUMAN_REVIEW_PENDING ||
      r.status === RecoveryWorkflowStatus.RECOVERY_ROOM_CREATED
    ) {
      assertValidRoomTransition(r.status, RecoveryWorkflowStatus.CONVERSATION_ACTIVE);
      r.status = RecoveryWorkflowStatus.CONVERSATION_ACTIVE;
    }
    r.updatedAt = now;
    updatedRoom = r;

    const resp = db.foundResponses.find((fr) => fr.id === r.foundResponseId);
    if (resp && resp.status === RecoveryWorkflowStatus.VERIFICATION_PENDING) {
      resp.status = RecoveryWorkflowStatus.CONVERSATION_ACTIVE;
      resp.updatedAt = now;
    }

    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: 'RECOVERY_SESSION_APPROVED',
      title: 'Recovery Session unlocked by reviewer',
      description: `${params.reviewer.name}: ${params.reviewNotes}`,
      actorName: params.reviewer.name,
    });

    createNotificationSync(db.notifications, {
      userId: r.ownerUserId,
      organizationId: r.organizationId,
      type: 'RECOVERY_ROOM_CREATED',
      title: `Your Recovery Session is ready (${r.id})`,
      message: 'Your report has passed the initial verification stage. Your Recovery Session is ready. You can now communicate with the person who found your item.',
      relatedId: r.id,
      recoveryRoomId: r.id,
    });

    createNotificationSync(db.notifications, {
      userId: r.finderUserId,
      organizationId: r.organizationId,
      type: 'RECOVERY_ROOM_CREATED',
      title: `Your Recovery Session is ready (${r.id})`,
      message: 'The item you reported may belong to another user. Initial verification is complete. Your Recovery Session is ready.',
      relatedId: r.id,
      recoveryRoomId: r.id,
    });
  });

  realtimeBus.emit(params.roomId, 'timeline:appended', timelineEvt);
  realtimeBus.emit(params.roomId, 'room:updated', updatedRoom);

  return { room: updatedRoom };
}

export async function sendRoomMessage(params: {
  roomId: string;
  sender: SafeUser;
  messageType: 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'AUDIO';
  body: string;
  attachmentIds: string[];
}): Promise<RecoveryMessage> {
  const now = new Date().toISOString();
  let created!: RecoveryMessage;
  let updatedRoom!: RecoveryRoom;

  await store.runTransaction((db) => {
    const room = db.recoveryRooms.find((r) => r.id === params.roomId);
    if (!room) throw new Error('Recovery room not found.');
    if (!canUserAccessRoom(room, params.sender)) {
      throw new Error('Forbidden: you are not a participant in this Recovery Room.');
    }
    if (room.sessionApproved === false && params.sender.role !== UserRole.ORG_ADMIN && params.sender.role !== UserRole.PLATFORM_ADMIN) {
      throw new Error('Forbidden: Recovery Session requires initial verification and reviewer approval before participant messaging opens.');
    }

    const attachments = db.recoveryAttachments.filter(
      (a) => a.roomId === room.id && params.attachmentIds.includes(a.id)
    );
    if (params.attachmentIds.length > 0 && attachments.length !== params.attachmentIds.length) {
      throw new Error('One or more attachments do not belong to this Recovery Room.');
    }

    if (room.status === RecoveryWorkflowStatus.RECOVERY_ROOM_CREATED) {
      assertValidRoomTransition(room.status, RecoveryWorkflowStatus.CONVERSATION_ACTIVE);
      room.status = RecoveryWorkflowStatus.CONVERSATION_ACTIVE;
    }

    const senderRole = getParticipantRole(room, params.sender);
    created = {
      id: `RMSG-${crypto.randomUUID().slice(0, 10)}`,
      roomId: room.id,
      senderUserId: params.sender.id,
      senderDisplayName: params.sender.name,
      senderRole,
      messageType: params.messageType,
      body: params.body,
      attachmentIds: attachments.map((a) => a.id),
      attachments,
      readByUserIds: [params.sender.id],
      createdAt: now,
    };

    db.recoveryMessages.push(created);
    room.lastMessagePreview = params.body.slice(0, 140);
    room.lastMessageAt = now;
    room.updatedAt = now;
    updatedRoom = room;

    const targetUserId =
      params.sender.id === room.ownerUserId ? room.finderUserId : room.ownerUserId;
    if (targetUserId !== params.sender.id) {
      createNotificationSync(db.notifications, {
        userId: targetUserId,
        organizationId: room.organizationId,
        type: 'NEW_MESSAGE',
        title: `New message in ${room.id}`,
        message: `You have a new message in your Recovery Session from ${params.sender.name}: ${params.body.slice(0, 90)}`,
        relatedId: created.id,
        recoveryRoomId: room.id,
      });
    }
  });

  realtimeBus.emit(params.roomId, 'message:created', created);
  realtimeBus.emit(params.roomId, 'room:updated', updatedRoom);
  return created;
}

export async function markRoomMessagesRead(roomId: string, user: SafeUser): Promise<string[]> {
  const markedIds: string[] = [];
  await store.runTransaction((db) => {
    const room = db.recoveryRooms.find((r) => r.id === roomId);
    if (!room) throw new Error('Recovery room not found.');
    if (!canUserAccessRoom(room, user)) {
      throw new Error('Forbidden: not a participant in this Recovery Room.');
    }
    for (const msg of db.recoveryMessages) {
      if (msg.roomId === roomId && !msg.readByUserIds.includes(user.id)) {
        msg.readByUserIds.push(user.id);
        markedIds.push(msg.id);
      }
    }
  });
  if (markedIds.length > 0) {
    realtimeBus.emit(roomId, 'message:read', { userId: user.id, messageIds: markedIds });
  }
  return markedIds;
}

export async function uploadRoomAttachment(params: {
  roomId: string;
  uploader: SafeUser;
  fileName: string;
  mimeType: string;
  visibilityScope: 'PUBLIC_ITEM' | 'PRIVATE_VERIFICATION_PHOTO' | 'PRIVATE_DOCUMENT';
  dataBase64: string;
}): Promise<RecoveryAttachment> {
  const snap = store.snapshot();
  const room = snap.recoveryRooms.find((r) => r.id === params.roomId);
  if (!room) throw new Error('Recovery room not found.');
  if (!canUserAccessRoom(room, params.uploader)) {
    throw new Error('Forbidden: cannot upload attachments to this Recovery Room.');
  }

  const attachmentId = `RATT-${crypto.randomUUID().slice(0, 12)}`;
  const saved = saveValidatedRoomAttachment({
    roomId: room.id,
    attachmentId,
    fileName: params.fileName,
    mimeType: params.mimeType,
    dataBase64: params.dataBase64,
  });

  const attachment: RecoveryAttachment = {
    id: saved.id,
    roomId: room.id,
    uploadedByUserId: params.uploader.id,
    uploadedByName: params.uploader.name,
    visibilityScope: params.visibilityScope,
    fileName: params.fileName,
    mimeType: saved.mimeType,
    sizeBytes: saved.sizeBytes,
    url: saved.url,
    sha256: saved.sha256,
    createdAt: new Date().toISOString(),
  };

  await store.runTransaction((db) => {
    db.recoveryAttachments.push(attachment);
    const targetUserId =
      params.uploader.id === room.ownerUserId ? room.finderUserId : room.ownerUserId;
    if (targetUserId !== params.uploader.id) {
      createNotificationSync(db.notifications, {
        userId: targetUserId,
        organizationId: room.organizationId,
        type: 'NEW_ATTACHMENT',
        title: `New file uploaded in ${room.id}`,
        message: `${params.uploader.name} attached "${params.fileName}" (${params.visibilityScope.replace(/_/g, ' ')}).`,
        relatedId: attachment.id,
        recoveryRoomId: room.id,
      });
    }
  });

  realtimeBus.emit(room.id, 'attachment:uploaded', attachment);
  return attachment;
}

export async function submitRoomEvidence(params: {
  roomId: string;
  submitter: SafeUser;
  evidenceType: EvidenceType;
  description: string;
  attachmentId?: string | null;
}): Promise<{ evidence: VerificationEvidence; room: RecoveryRoom }> {
  const snap = store.snapshot();
  const room = snap.recoveryRooms.find((r) => r.id === params.roomId);
  if (!room) throw new Error('Recovery room not found.');
  if (!canUserAccessRoom(room, params.submitter)) {
    throw new Error('Forbidden: cannot submit evidence to this Recovery Room.');
  }

  let attachment: RecoveryAttachment | undefined;
  if (params.attachmentId) {
    attachment = snap.recoveryAttachments.find(
      (a) => a.id === params.attachmentId && a.roomId === room.id
    );
    if (!attachment) {
      throw new Error('Referenced attachment does not exist in this Recovery Room.');
    }
  }

  const lost = snap.lostItems.find((l) => l.id === room.lostItemId);
  const found = snap.foundItems.find((f) => f.id === room.foundItemId);

  const aiEval = await analyzeVerificationEvidenceWithGemini({
    itemName: room.itemName,
    category: room.itemCategory,
    evidenceType: params.evidenceType,
    description: params.description,
    protectedLostDetails: lost?.privateIdentifyingCharacteristics || '',
    protectedFoundDetails: found?.privateDistinguishingCharacteristics || '',
    attachmentId: attachment?.id || null,
    attachmentMimeType: attachment?.mimeType || null,
  });

  const now = new Date().toISOString();
  const submitterRole: 'OWNER' | 'FINDER' =
    params.submitter.id === room.finderUserId ? 'FINDER' : 'OWNER';

  const evidence: VerificationEvidence = {
    id: `EVID-${crypto.randomUUID().slice(0, 10)}`,
    roomId: room.id,
    submittedByUserId: params.submitter.id,
    submittedByName: params.submitter.name,
    submittedByRole: submitterRole,
    evidenceType: params.evidenceType,
    description: params.description,
    attachmentId: attachment?.id || null,
    attachmentUrl: attachment?.url || null,
    aiRelevanceSummary: aiEval.relevanceSummary,
    aiConsistencyScore: aiEval.consistencyScore,
    aiInconsistencies: aiEval.inconsistencies,
    aiRecommendation: aiEval.recommendation,
    source: aiEval.source,
    reviewDecision: 'PENDING',
    reviewedByAdminId: null,
    reviewNotes: null,
    createdAt: now,
    updatedAt: now,
  };

  let updatedRoom!: RecoveryRoom;
  let timelineEvt!: RecoveryTimelineEvent;

  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === room.id)!;
    assertValidRoomTransition(r.status, RecoveryWorkflowStatus.EVIDENCE_SUBMITTED);
    r.status = RecoveryWorkflowStatus.EVIDENCE_SUBMITTED;
    r.updatedAt = now;
    updatedRoom = r;

    db.verificationEvidence.unshift(evidence);
    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: 'EVIDENCE_SUBMITTED',
      title: `Verification proof uploaded (${params.evidenceType.replace(/_/g, ' ')})`,
      description: `${params.submitter.name} submitted proof (AI consistency ${aiEval.consistencyScore}/100). Awaiting authorized review.`,
      actorName: params.submitter.name,
    });

    const targetCounterpart =
      params.submitter.id === r.ownerUserId ? r.finderUserId : r.ownerUserId;
    createNotificationSync(db.notifications, {
      userId: targetCounterpart,
      organizationId: r.organizationId,
      type: 'EVIDENCE_SUBMITTED',
      title: `Ownership proof uploaded in ${r.id}`,
      message: `${params.submitter.name} submitted ${params.evidenceType.replace(/_/g, ' ')} evidence for verification.`,
      relatedId: evidence.id,
      recoveryRoomId: r.id,
    });

    const admins = db.users.filter(
      (u) =>
        u.role === UserRole.PLATFORM_ADMIN ||
        (u.role === UserRole.ORG_ADMIN && Boolean(r.organizationId) && u.organizationId === r.organizationId)
    );
    for (const admin of admins) {
      createNotificationSync(db.notifications, {
        userId: admin.id,
        organizationId: r.organizationId,
        type: 'ADMIN_REVIEW',
        title: `Evidence Review Needed (${r.id})`,
        message: `${params.submitter.name} uploaded ${params.evidenceType.replace(/_/g, ' ')} (${aiEval.consistencyScore}/100 AI score).`,
        relatedId: evidence.id,
        recoveryRoomId: r.id,
      });
    }
  });

  realtimeBus.emit(room.id, 'evidence:updated', evidence);
  realtimeBus.emit(room.id, 'timeline:appended', timelineEvt);
  realtimeBus.emit(room.id, 'room:updated', updatedRoom);

  return { evidence, room: updatedRoom };
}

export async function reviewRoomEvidence(params: {
  roomId: string;
  evidenceId: string;
  reviewer: SafeUser;
  decision: 'APPROVED' | 'ADDITIONAL_EVIDENCE_REQUIRED' | 'REJECTED';
  reviewNotes: string;
}): Promise<{ evidence: VerificationEvidence; room: RecoveryRoom }> {
  if (params.reviewer.role !== UserRole.ORG_ADMIN && params.reviewer.role !== UserRole.PLATFORM_ADMIN) {
    throw new Error('Forbidden: only authorized organization or platform administrators can review ownership proof.');
  }

  const now = new Date().toISOString();
  let updatedEvidence!: VerificationEvidence;
  let updatedRoom!: RecoveryRoom;
  let timelineEvt!: RecoveryTimelineEvent;

  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error('Recovery room not found.');
    if (
      params.reviewer.role === UserRole.ORG_ADMIN &&
      (!r.organizationId || params.reviewer.organizationId !== r.organizationId)
    ) {
      throw new Error('Forbidden: cannot review verification outside your organization.');
    }

    const ev = db.verificationEvidence.find((e) => e.id === params.evidenceId && e.roomId === r.id);
    if (!ev) throw new Error('Verification evidence not found.');

    ev.reviewDecision = params.decision;
    ev.reviewedByAdminId = params.reviewer.id;
    ev.reviewNotes = params.reviewNotes;
    ev.updatedAt = now;
    updatedEvidence = ev;

    const nextStatus =
      params.decision === 'APPROVED'
        ? RecoveryWorkflowStatus.VERIFICATION_APPROVED
        : params.decision === 'REJECTED'
          ? RecoveryWorkflowStatus.VERIFICATION_FAILED
          : RecoveryWorkflowStatus.VERIFICATION_PENDING;
    assertValidRoomTransition(r.status, nextStatus);
    r.status = nextStatus;
    if (params.decision === 'APPROVED' && r.sessionApproved === false) {
      r.sessionApproved = true;
      r.sessionApprovedAt = now;
      r.sessionApprovedByAdminId = params.reviewer.id;
    }
    r.updatedAt = now;
    updatedRoom = r;

    // Keep linked VerificationSession + Investigation + RecoveryRequest synchronized
    const ver = db.verificationSessions.find((v) => v.recoveryRoomId === r.id || v.investigationId === r.investigationId);
    if (ver) {
      ver.status =
        params.decision === 'APPROVED'
          ? VerificationState.APPROVED
          : params.decision === 'REJECTED'
            ? VerificationState.REJECTED
            : VerificationState.ADDITIONAL_EVIDENCE_REQUIRED;
      ver.reviewedByAdminId = params.reviewer.id;
      ver.reviewNotes = params.reviewNotes;
      ver.updatedAt = now;
    }

    const inv = db.investigations.find((i) => i.id === r.investigationId);
    if (inv) {
      inv.status =
        params.decision === 'APPROVED'
          ? InvestigationStatus.HANDOVER_SCHEDULED
          : params.decision === 'REJECTED'
            ? InvestigationStatus.CLOSED
            : InvestigationStatus.WAITING_FOR_REVIEW;
      inv.updatedAt = now;
    }

    const rec = db.recoveryRequests.find((req) => req.recoveryRoomId === r.id || req.investigationId === r.investigationId);
    if (rec && params.decision === 'APPROVED') {
      rec.stage = RecoveryStage.HUMAN_REVIEW;
      rec.updatedAt = now;
    }

    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: `VERIFICATION_${params.decision}`,
      title: `Verification ${params.decision.replace(/_/g, ' ')}`,
      description: `${params.reviewer.name}: ${params.reviewNotes}`,
      actorName: params.reviewer.name,
    });

    for (const uid of [r.ownerUserId, r.finderUserId]) {
      createNotificationSync(db.notifications, {
        userId: uid,
        organizationId: r.organizationId,
        type: 'VERIFICATION_RESULT',
        title: `Verification ${params.decision.replace(/_/g, ' ')} (${r.id})`,
        message:
          params.decision === 'APPROVED'
            ? `Ownership verified for ${r.itemName}. Collection arrangement is now unlocked inside ${r.id}.`
            : `Reviewer update for ${r.id}: ${params.reviewNotes}`,
        relatedId: ev.id,
        recoveryRoomId: r.id,
      });
    }
  });

  realtimeBus.emit(params.roomId, 'evidence:updated', updatedEvidence);
  realtimeBus.emit(params.roomId, 'timeline:appended', timelineEvt);
  realtimeBus.emit(params.roomId, 'room:updated', updatedRoom);
  return { evidence: updatedEvidence, room: updatedRoom };
}

export async function runAssistantGuidance(params: {
  roomId: string;
  user: SafeUser;
  action: 'GUIDE' | 'SUMMARIZE' | 'CHECK_MISSING' | 'HANDOVER_ADVICE';
  question?: string;
}): Promise<RecoveryMessage> {
  const snap = store.snapshot();
  const room = snap.recoveryRooms.find((r) => r.id === params.roomId);
  if (!room) throw new Error('Recovery room not found.');
  if (!canUserAccessRoom(room, params.user)) {
    throw new Error('Forbidden: not a participant in this Recovery Room.');
  }

  const messages = snap.recoveryMessages.filter((m) => m.roomId === room.id);
  const evidences = snap.verificationEvidence.filter((e) => e.roomId === room.id);
  const ver = snap.verificationSessions.find((v) => v.recoveryRoomId === room.id || v.investigationId === room.investigationId);
  const hasApprovedVerification =
    room.status === RecoveryWorkflowStatus.VERIFICATION_APPROVED ||
    room.status === RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING ||
    room.status === RecoveryWorkflowStatus.COLLECTION_SCHEDULED ||
    room.status === RecoveryWorkflowStatus.AWAITING_HANDOVER_CONFIRMATION ||
    room.status === RecoveryWorkflowStatus.RECOVERED ||
    ver?.status === VerificationState.APPROVED;

  const ai = await generateVerificationAssistantGuidance({
    roomId: room.id,
    itemName: room.itemName,
    workflowStatus: room.status,
    matchScore: room.matchScore,
    action: params.action,
    question: params.question,
    recentMessages: messages.map((m) => ({
      senderRole: m.senderRole,
      senderDisplayName: m.senderDisplayName,
      body: m.body,
    })),
    evidenceCount: evidences.length,
    hasApprovedVerification,
  });

  const body = `${ai.guidance}\nChecklist: ${ai.suggestedChecklist.map((c) => `• ${c}`).join(' ')}`;
  const msg: RecoveryMessage = {
    id: `RMSG-${crypto.randomUUID().slice(0, 10)}`,
    roomId: room.id,
    senderUserId: 'ai-assistant',
    senderDisplayName: 'FINDLY Verification Assistant',
    senderRole: 'AI_ASSISTANT',
    messageType: 'AI_GUIDANCE',
    body,
    attachmentIds: [],
    readByUserIds: [params.user.id],
    createdAt: new Date().toISOString(),
  };

  await store.runTransaction((db) => {
    db.recoveryMessages.push(msg);
  });

  realtimeBus.emit(room.id, 'message:created', msg);
  return msg;
}

export async function handleVideoSignal(params: {
  roomId: string;
  actor: SafeUser;
  action: 'START_CALL' | 'ACCEPT_CALL' | 'REJECT_CALL' | 'ICE_CANDIDATE' | 'END_CALL';
  callId?: string;
  sdp?: string;
  candidate?: string;
}): Promise<VideoCallSession> {
  const now = new Date().toISOString();
  let callSession!: VideoCallSession;
  let timelineEvt: RecoveryTimelineEvent | null = null;
  let updatedRoom: RecoveryRoom | null = null;

  await store.runTransaction((db) => {
    const room = db.recoveryRooms.find((r) => r.id === params.roomId);
    if (!room) throw new Error('Recovery room not found.');
    if (!canUserAccessRoom(room, params.actor)) {
      throw new Error('Forbidden: not a participant in this Recovery Room.');
    }
    if (room.sessionApproved === false) {
      throw new Error('Forbidden: Recovery Session must be approved before live video calls can start.');
    }

    const otherParticipant =
      params.actor.id === room.ownerUserId ? room.finderUserId : room.ownerUserId;

    if (params.action === 'START_CALL') {
      if (!params.sdp || params.sdp.trim().length < 10) {
        throw new Error('Valid WebRTC SDP offer is required to start a live video call.');
      }
      // Close any stale ringing calls
      for (const existing of db.videoCallSessions) {
        if (existing.roomId === room.id && (existing.status === 'RINGING' || existing.status === 'ACTIVE')) {
          existing.status = 'ENDED';
          existing.endedAt = now;
        }
      }

      callSession = {
        id: `VCALL-${crypto.randomUUID().slice(0, 10)}`,
        roomId: room.id,
        initiatorUserId: params.actor.id,
        initiatorName: params.actor.name,
        participantUserId: otherParticipant,
        status: 'RINGING',
        offerSdp: params.sdp,
        answerSdp: null,
        iceCandidates: [],
        startedAt: now,
        endedAt: null,
      };
      db.videoCallSessions.unshift(callSession);

      if (
        room.status === RecoveryWorkflowStatus.RECOVERY_ROOM_CREATED ||
        room.status === RecoveryWorkflowStatus.CONVERSATION_ACTIVE ||
        room.status === RecoveryWorkflowStatus.VERIFICATION_PENDING ||
        room.status === RecoveryWorkflowStatus.EVIDENCE_SUBMITTED
      ) {
        room.status = RecoveryWorkflowStatus.VIDEO_VERIFICATION_OPTIONAL;
        room.updatedAt = now;
        updatedRoom = room;
      }

      timelineEvt = appendTimelineSync(db.recoveryTimeline, {
        roomId: room.id,
        eventType: 'VIDEO_VERIFICATION_STARTED',
        title: 'Live video verification initiated',
        description: `${params.actor.name} started a live WebRTC video verification call.`,
        actorName: params.actor.name,
      });

      createNotificationSync(db.notifications, {
        userId: otherParticipant,
        organizationId: room.organizationId,
        type: 'VIDEO_CALL_REQUEST',
        title: `Incoming Live Video Call (${room.id})`,
        message: `${params.actor.name} is requesting live video verification for ${room.itemName}.`,
        relatedId: callSession.id,
        recoveryRoomId: room.id,
      });
      return;
    }

    const existing = params.callId
      ? db.videoCallSessions.find((v) => v.id === params.callId && v.roomId === room.id)
      : db.videoCallSessions.find((v) => v.roomId === room.id);
    if (!existing) {
      throw new Error('Video call session not found.');
    }

    if (params.action === 'ACCEPT_CALL') {
      if (!params.sdp || params.sdp.trim().length < 10) {
        throw new Error('Valid WebRTC SDP answer is required to accept video call.');
      }
      existing.status = 'ACTIVE';
      existing.answerSdp = params.sdp;
      callSession = existing;
    } else if (params.action === 'REJECT_CALL') {
      existing.status = 'DECLINED';
      existing.endedAt = now;
      callSession = existing;
      timelineEvt = appendTimelineSync(db.recoveryTimeline, {
        roomId: room.id,
        eventType: 'VIDEO_VERIFICATION_DECLINED',
        title: 'Video verification declined',
        description: `${params.actor.name} declined the video call request.`,
        actorName: params.actor.name,
      });
    } else if (params.action === 'ICE_CANDIDATE') {
      if (!params.candidate) throw new Error('ICE candidate payload required.');
      existing.iceCandidates.push({
        fromUserId: params.actor.id,
        candidate: params.candidate,
        createdAt: now,
      });
      callSession = existing;
    } else if (params.action === 'END_CALL') {
      existing.status = 'ENDED';
      existing.endedAt = now;
      callSession = existing;
      timelineEvt = appendTimelineSync(db.recoveryTimeline, {
        roomId: room.id,
        eventType: 'VIDEO_VERIFICATION_ENDED',
        title: 'Live video verification ended',
        description: `Video session closed by ${params.actor.name}.`,
        actorName: params.actor.name,
      });
    }
  });

  realtimeBus.emit(params.roomId, 'video:signal', { action: params.action, session: callSession });
  if (timelineEvt) realtimeBus.emit(params.roomId, 'timeline:appended', timelineEvt);
  if (updatedRoom) realtimeBus.emit(params.roomId, 'room:updated', updatedRoom);

  return callSession;
}

export async function proposeCollectionArrangement(params: {
  roomId: string;
  proposer: SafeUser;
  collectionLocation: string;
  collectionLocationType: CollectionArrangement['collectionLocationType'];
  collectionInstructions: string;
  availableDates: string;
  availableTimeSlots: string;
  safeContactMethod: string;
  authorizedHandoverPerson: string;
  handoverInstructions: string;
}): Promise<{ arrangement: CollectionArrangement; room: RecoveryRoom }> {
  const now = new Date().toISOString();
  let arrangement!: CollectionArrangement;
  let updatedRoom!: RecoveryRoom;
  let timelineEvt!: RecoveryTimelineEvent;

  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error('Recovery room not found.');
    const canPropose =
      params.proposer.id === r.finderUserId ||
      params.proposer.role === UserRole.ORG_ADMIN ||
      params.proposer.role === UserRole.PLATFORM_ADMIN;
    if (!canPropose) {
      throw new Error('Forbidden: only the finder or an authorized administrator can propose collection details.');
    }

    const ver = db.verificationSessions.find((v) => v.recoveryRoomId === r.id || v.investigationId === r.investigationId);
    const verificationApproved =
      r.status === RecoveryWorkflowStatus.VERIFICATION_APPROVED ||
      r.status === RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING ||
      r.status === RecoveryWorkflowStatus.COLLECTION_SCHEDULED ||
      ver?.status === VerificationState.APPROVED;

    if (!verificationApproved) {
      throw new Error('Verification must be APPROVED before arranging item collection.');
    }

    assertValidRoomTransition(r.status, RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING);
    r.status = RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING;
    r.updatedAt = now;
    updatedRoom = r;

    const isProposerOwner = params.proposer.id === r.ownerUserId;
    const isProposerFinder = params.proposer.id === r.finderUserId;

    const existing = db.collectionArrangements.find((c) => c.roomId === r.id);
    if (existing) {
      existing.proposedByUserId = params.proposer.id;
      existing.collectionLocation = params.collectionLocation;
      existing.collectionLocationType = params.collectionLocationType;
      existing.collectionInstructions = params.collectionInstructions;
      existing.availableDates = params.availableDates;
      existing.availableTimeSlots = params.availableTimeSlots;
      existing.safeContactMethod = params.safeContactMethod;
      existing.authorizedHandoverPerson = params.authorizedHandoverPerson;
      existing.handoverInstructions = params.handoverInstructions;
      existing.status = 'PROPOSED';
      existing.ownerConfirmed = isProposerOwner;
      existing.finderConfirmed = isProposerFinder;
      existing.updatedAt = now;
      arrangement = existing;
    } else {
      arrangement = {
        id: `COL-${crypto.randomUUID().slice(0, 10)}`,
        roomId: r.id,
        proposedByUserId: params.proposer.id,
        collectionLocation: params.collectionLocation,
        collectionLocationType: params.collectionLocationType,
        collectionInstructions: params.collectionInstructions,
        availableDates: params.availableDates,
        availableTimeSlots: params.availableTimeSlots,
        safeContactMethod: params.safeContactMethod,
        authorizedHandoverPerson: params.authorizedHandoverPerson,
        handoverInstructions: params.handoverInstructions,
        status: 'PROPOSED',
        ownerConfirmed: isProposerOwner,
        finderConfirmed: isProposerFinder,
        ownerNotes: null,
        pickupPin: null,
        updatedAt: now,
      };
      db.collectionArrangements.unshift(arrangement);
    }

    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: 'COLLECTION_PROPOSED',
      title: 'Safe item collection proposed',
      description: `${params.collectionLocation} (${params.availableDates} · ${params.availableTimeSlots}) with ${params.authorizedHandoverPerson}.`,
      actorName: params.proposer.name,
    });

    createNotificationSync(db.notifications, {
      userId: isProposerOwner ? r.finderUserId : r.ownerUserId,
      organizationId: r.organizationId,
      type: 'COLLECTION_PROPOSED',
      title: `Collection Arrangement Ready (${r.id})`,
      message: `${params.proposer.name} proposed pickup at ${params.collectionLocation} (${params.availableDates}). Confirm or request slot changes.`,
      relatedId: arrangement.id,
      recoveryRoomId: r.id,
    });
  });

  realtimeBus.emit(params.roomId, 'collection:updated', arrangement);
  realtimeBus.emit(params.roomId, 'timeline:appended', timelineEvt);
  realtimeBus.emit(params.roomId, 'room:updated', updatedRoom);

  return { arrangement, room: updatedRoom };
}

export async function respondToCollectionArrangement(params: {
  roomId: string;
  owner: SafeUser;
  decision: 'ACCEPTED' | 'CHANGES_REQUESTED';
  ownerNotes: string;
}): Promise<{ arrangement: CollectionArrangement; room: RecoveryRoom }> {
  const now = new Date().toISOString();
  let arrangement!: CollectionArrangement;
  let updatedRoom!: RecoveryRoom;
  let timelineEvt!: RecoveryTimelineEvent;

  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error('Recovery room not found.');
    const canRespond =
      params.owner.id === r.ownerUserId ||
      params.owner.id === r.finderUserId ||
      params.owner.role === UserRole.PLATFORM_ADMIN;
    if (!canRespond) {
      throw new Error('Forbidden: only the verified participants can accept or request collection changes.');
    }

    const col = db.collectionArrangements.find((c) => c.roomId === r.id);
    if (!col) throw new Error('No collection arrangement proposed yet.');

    if (params.owner.id === r.ownerUserId || params.owner.role === UserRole.PLATFORM_ADMIN) {
      col.ownerConfirmed = params.decision === 'ACCEPTED';
    }
    if (params.owner.id === r.finderUserId || params.owner.role === UserRole.PLATFORM_ADMIN) {
      col.finderConfirmed = params.decision === 'ACCEPTED';
    }
    col.status = params.decision;
    col.ownerNotes = params.ownerNotes || null;
    col.updatedAt = now;

    if (params.decision === 'ACCEPTED') {
      col.ownerConfirmed = true;
      col.finderConfirmed = true;
      assertValidRoomTransition(r.status, RecoveryWorkflowStatus.COLLECTION_SCHEDULED);
      col.pickupPin = col.pickupPin || `PIN-${crypto.randomInt(100000, 999999)}`;
      r.status = RecoveryWorkflowStatus.COLLECTION_SCHEDULED;
      r.updatedAt = now;

      const req = db.recoveryRequests.find((rq) => rq.recoveryRoomId === r.id || rq.investigationId === r.investigationId);
      if (req) {
        req.stage = RecoveryStage.HANDOVER_SCHEDULED;
        req.handoverLocation = col.collectionLocation;
        req.handoverScheduledAt = `${col.availableDates} ${col.availableTimeSlots}`;
        req.handoverCode = col.pickupPin;
        req.updatedAt = now;
      }

      const inv = db.investigations.find((i) => i.id === r.investigationId);
      if (inv) {
        inv.status = InvestigationStatus.HANDOVER_SCHEDULED;
        inv.updatedAt = now;
      }
    } else {
      assertValidRoomTransition(r.status, RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING);
      r.status = RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING;
      r.updatedAt = now;
    }

    arrangement = col;
    updatedRoom = r;

    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: params.decision === 'ACCEPTED' ? 'COLLECTION_SCHEDULED' : 'COLLECTION_CHANGES_REQUESTED',
      title: params.decision === 'ACCEPTED' ? 'Collection schedule confirmed by both participants' : 'Collection slot changes requested',
      description:
        params.decision === 'ACCEPTED'
          ? `Pickup confirmed at ${col.collectionLocation}. Pickup PIN ${col.pickupPin} issued.`
          : `Participant notes: ${params.ownerNotes || 'Requested alternative time slot.'}`,
      actorName: params.owner.name,
    });

    for (const uid of [r.finderUserId, r.ownerUserId]) {
      if (uid === params.owner.id && params.decision !== 'ACCEPTED') continue;
      createNotificationSync(db.notifications, {
        userId: uid,
        organizationId: r.organizationId,
        type: 'HANDOVER_ARRANGEMENT',
        title:
          params.decision === 'ACCEPTED'
            ? `Collection Scheduled (${r.id})`
            : `Collection Update Requested (${r.id})`,
        message:
          params.decision === 'ACCEPTED'
            ? `Your item collection has been scheduled at ${col.collectionLocation} (${col.availableDates}).`
            : `${params.owner.name} requested changes: ${params.ownerNotes}`,
        relatedId: col.id,
        recoveryRoomId: r.id,
      });
    }
  });

  realtimeBus.emit(params.roomId, 'collection:updated', arrangement);
  realtimeBus.emit(params.roomId, 'timeline:appended', timelineEvt);
  realtimeBus.emit(params.roomId, 'room:updated', updatedRoom);

  return { arrangement, room: updatedRoom };
}

export async function confirmHandoverForParty(params: {
  roomId: string;
  actor: SafeUser;
}): Promise<{ confirmation: RecoveryConfirmation; room: RecoveryRoom; recoveryRecord: RecoveryRecord | null }> {
  const now = new Date().toISOString();
  let confirmation!: RecoveryConfirmation;
  let updatedRoom!: RecoveryRoom;
  let createdRecord: RecoveryRecord | null = null;
  let timelineEvt!: RecoveryTimelineEvent;

  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error('Recovery room not found.');

    const isOwner = params.actor.id === r.ownerUserId;
    const isFinder = params.actor.id === r.finderUserId;
    if (!isOwner && !isFinder) {
      throw new Error('Forbidden: only the item owner and finder can confirm physical handover.');
    }

    let conf = db.recoveryConfirmations.find((c) => c.roomId === r.id);
    if (!conf) {
      conf = {
        id: `RCONF-${crypto.randomUUID().slice(0, 8)}`,
        roomId: r.id,
        ownerConfirmed: false,
        ownerConfirmedAt: null,
        finderConfirmed: false,
        finderConfirmedAt: null,
        completed: false,
        completedAt: null,
        recoverySummary: null,
      };
      db.recoveryConfirmations.unshift(conf);
    }

    if (conf.completed || r.status === RecoveryWorkflowStatus.RECOVERED || r.status === RecoveryWorkflowStatus.CLOSED) {
      throw new Error('Conflict: this item recovery has already been completed.');
    }

    const ver = db.verificationSessions.find((v) => v.recoveryRoomId === r.id || v.investigationId === r.investigationId);
    const verified =
      r.status === RecoveryWorkflowStatus.VERIFICATION_APPROVED ||
      r.status === RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING ||
      r.status === RecoveryWorkflowStatus.COLLECTION_SCHEDULED ||
      r.status === RecoveryWorkflowStatus.AWAITING_HANDOVER_CONFIRMATION ||
      ver?.status === VerificationState.APPROVED;

    if (!verified) {
      throw new Error('Verification must be APPROVED before confirming item recovery.');
    }

    if (isOwner && conf.ownerConfirmed) {
      throw new Error('Conflict: owner handover confirmation has already been recorded.');
    }
    if (isFinder && conf.finderConfirmed) {
      throw new Error('Conflict: finder handover confirmation has already been recorded.');
    }

    if (isOwner) {
      conf.ownerConfirmed = true;
      conf.ownerConfirmedAt = now;
    }
    if (isFinder) {
      conf.finderConfirmed = true;
      conf.finderConfirmedAt = now;
    }

    if (conf.ownerConfirmed && conf.finderConfirmed) {
      conf.completed = true;
      conf.completedAt = now;
      conf.recoverySummary = `${r.itemName} verified and returned from ${r.finderDisplayName} to ${r.ownerDisplayName} via Recovery Room ${r.id}.`;

      r.status = RecoveryWorkflowStatus.RECOVERED;
      r.updatedAt = now;

      const lost = db.lostItems.find((l) => l.id === r.lostItemId);
      if (lost) {
        lost.status = 'Recovered';
        lost.updatedAt = now;
      }
      const found = db.foundItems.find((f) => f.id === r.foundItemId);
      if (found) {
        found.status = 'Recovered';
        found.updatedAt = now;
      }
      const resp = db.foundResponses.find((fr) => fr.id === r.foundResponseId);
      if (resp) {
        resp.status = RecoveryWorkflowStatus.RECOVERED;
        resp.updatedAt = now;
      }
      const inv = db.investigations.find((i) => i.id === r.investigationId);
      if (inv) {
        inv.status = InvestigationStatus.RECOVERED;
        inv.updatedAt = now;
      }
      const req = db.recoveryRequests.find((rq) => rq.recoveryRoomId === r.id || rq.investigationId === r.investigationId);
      if (req) {
        req.stage = RecoveryStage.RECOVERED;
        req.confirmedByAdminId = params.actor.id;
        req.updatedAt = now;
        createdRecord = {
          id: `RECREC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          recoveryRequestId: req.id,
          recoveryRoomId: r.id,
          investigationId: r.investigationId,
          lostItemId: r.lostItemId,
          foundItemId: r.foundItemId,
          organizationId: r.organizationId,
          ownerUserId: r.ownerUserId,
          confirmedByAdminId: params.actor.id,
          recoveredAt: now,
          notes: conf.recoverySummary,
        };
        db.recoveryRecords.unshift(createdRecord);
      }

      timelineEvt = appendTimelineSync(db.recoveryTimeline, {
        roomId: r.id,
        eventType: 'ITEM_RECOVERED',
        title: 'Dual-party confirmation complete — Item Recovered!',
        description: conf.recoverySummary,
        actorName: params.actor.name,
      });

      for (const uid of [r.ownerUserId, r.finderUserId]) {
        createNotificationSync(db.notifications, {
          userId: uid,
          organizationId: r.organizationId,
          type: 'RECOVERY_CONFIRMED',
          title: `Item Successfully Recovered (${r.id})`,
          message: 'Your recovery has been completed. Please share your feedback.',
          relatedId: r.id,
          recoveryRoomId: r.id,
        });
      }
    } else {
      assertValidRoomTransition(r.status, RecoveryWorkflowStatus.AWAITING_HANDOVER_CONFIRMATION);
      r.status = RecoveryWorkflowStatus.AWAITING_HANDOVER_CONFIRMATION;
      r.updatedAt = now;

      timelineEvt = appendTimelineSync(db.recoveryTimeline, {
        roomId: r.id,
        eventType: isOwner ? 'OWNER_CONFIRMED_RECEIPT' : 'FINDER_CONFIRMED_HANDOVER',
        title: isOwner ? 'Owner confirmed item receipt' : 'Finder confirmed item handover',
        description: `Waiting for ${isOwner ? r.finderDisplayName : r.ownerDisplayName} to submit counterpart confirmation.`,
        actorName: params.actor.name,
      });

      const waitingUserId = isOwner ? r.finderUserId : r.ownerUserId;
      createNotificationSync(db.notifications, {
        userId: waitingUserId,
        organizationId: r.organizationId,
        type: 'HANDOVER_ARRANGEMENT',
        title: `Action Needed: Confirm Handover (${r.id})`,
        message: `${params.actor.name} confirmed handover of "${r.itemName}". Please confirm on your side to finalize recovery.`,
        relatedId: r.id,
        recoveryRoomId: r.id,
      });
    }

    confirmation = conf;
    updatedRoom = r;
  });

  realtimeBus.emit(params.roomId, 'confirmation:updated', confirmation);
  realtimeBus.emit(params.roomId, 'timeline:appended', timelineEvt);
  realtimeBus.emit(params.roomId, 'room:updated', updatedRoom);

  return { confirmation, room: updatedRoom, recoveryRecord: createdRecord };
}

export async function submitRoomFeedback(params: {
  roomId: string;
  author: SafeUser;
  overallRating: number;
  counterpartFeedback: string;
  platformFeedback: string;
  improvementSuggestions?: string;
  thankYouMessage: string;
  isPublicAppreciation: boolean;
  allowItemPhotoPublic?: boolean;
}): Promise<{ feedback: RecoveryFeedback; appreciation: AppreciationMessage | null; room: RecoveryRoom }> {
  const now = new Date().toISOString();
  let createdFeedback!: RecoveryFeedback;
  let createdAppreciation: AppreciationMessage | null = null;
  let updatedRoom!: RecoveryRoom;
  let timelineEvt!: RecoveryTimelineEvent;

  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error('Recovery room not found.');
    const isOwner = params.author.id === r.ownerUserId;
    const isFinder = params.author.id === r.finderUserId;
    if (!isOwner && !isFinder) {
      throw new Error('Forbidden: only room participants can submit recovery feedback.');
    }

    const conf = db.recoveryConfirmations.find((c) => c.roomId === r.id);
    if (!conf?.completed && r.status !== RecoveryWorkflowStatus.RECOVERED && r.status !== RecoveryWorkflowStatus.FEEDBACK_PENDING && r.status !== RecoveryWorkflowStatus.CLOSED) {
      throw new Error('Feedback can only be submitted after dual-party recovery completion.');
    }

    const existing = db.feedback.find((f) => f.roomId === r.id && f.authorUserId === params.author.id);
    if (existing) {
      throw new Error('Conflict: you have already submitted feedback for this Recovery Room.');
    }

    createdFeedback = {
      id: `FB-${crypto.randomUUID().slice(0, 10)}`,
      roomId: r.id,
      authorUserId: params.author.id,
      authorDisplayName: params.author.name,
      authorRole: isOwner ? 'OWNER' : 'FINDER',
      overallRating: params.overallRating,
      counterpartFeedback: params.counterpartFeedback,
      platformFeedback: params.platformFeedback,
      improvementSuggestions: params.improvementSuggestions || '',
      thankYouMessage: params.thankYouMessage,
      isPublicAppreciation: params.isPublicAppreciation,
      allowItemPhotoPublic: Boolean(params.allowItemPhotoPublic),
      createdAt: now,
    };
    db.feedback.unshift(createdFeedback);

    const storyMessage = params.thankYouMessage.trim() || params.counterpartFeedback.trim();
    if (params.isPublicAppreciation && storyMessage.length >= 3) {
      const lost = db.lostItems.find((l) => l.id === r.lostItemId);
      createdAppreciation = {
        id: `APPR-${crypto.randomUUID().slice(0, 10)}`,
        roomId: r.id,
        authorDisplayName: params.author.name.split(' ')[0] || params.author.name,
        counterpartDisplayName: isOwner
          ? r.finderDisplayName.split(' ')[0] || r.finderDisplayName
          : r.ownerDisplayName.split(' ')[0] || r.ownerDisplayName,
        itemName: r.itemName,
        itemImageUrl: params.allowItemPhotoPublic ? (lost?.imageUrls[0] || r.itemImageUrl || null) : null,
        recoveryDate: (conf?.completedAt || now).slice(0, 10),
        message: storyMessage,
        rating: params.overallRating,
        createdAt: now,
      };
      db.appreciationMessages.unshift(createdAppreciation);
    }

    if (r.status === RecoveryWorkflowStatus.RECOVERED || r.status === RecoveryWorkflowStatus.FEEDBACK_PENDING) {
      r.status = RecoveryWorkflowStatus.CLOSED;
      r.updatedAt = now;
    }
    updatedRoom = r;

    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: 'FEEDBACK_SUBMITTED',
      title: `Recovery feedback submitted (${params.overallRating}/5 stars)`,
      description: params.thankYouMessage
        ? `"${params.thankYouMessage.slice(0, 120)}"`
        : 'Participant rated recovery experience.',
      actorName: params.author.name,
    });
  });

  realtimeBus.emit(params.roomId, 'timeline:appended', timelineEvt);
  realtimeBus.emit(params.roomId, 'room:updated', updatedRoom);

  return { feedback: createdFeedback, appreciation: createdAppreciation, room: updatedRoom };
}

export function computeUserDashboardSummary(user: SafeUser): UserDashboardSummary {
  const db = store.snapshot();
  const lostById = new Map(db.lostItems.map((l) => [l.id, l]));
  const foundById = new Map(db.foundItems.map((f) => [f.id, f]));
  const acceptedCollectionByRoomId = new Map(
    db.collectionArrangements
      .filter((c) => c.status === 'ACCEPTED')
      .map((c) => [c.roomId, c])
  );

  const myLostReports = db.lostItems.filter((l) => l.reporterId === user.id).length;
  const myFoundResponses = db.foundResponses.filter((fr) => fr.finderId === user.id).length;
  const myRooms = db.recoveryRooms.filter((r) => canUserAccessRoom(r, user));
  const myRoomIds = new Set(myRooms.map((r) => r.id));

  const potentialMatches = db.matchCandidates.filter((m) => {
    const lost = lostById.get(m.lostItemId);
    const found = foundById.get(m.foundItemId);
    return (
      user.role === UserRole.PLATFORM_ADMIN ||
      (user.role === UserRole.ORG_ADMIN && Boolean(m.organizationId) && m.organizationId === user.organizationId) ||
      lost?.reporterId === user.id ||
      found?.finderId === user.id
    );
  }).length;

  let activeRecoveryRooms = 0;
  let pendingVerifications = 0;
  let itemsRecovered = 0;
  const upcomingMeetings: UserDashboardSummary['upcomingMeetings'] = [];

  for (const r of myRooms) {
    if (
      r.status !== RecoveryWorkflowStatus.CLOSED &&
      r.status !== RecoveryWorkflowStatus.CANCELLED &&
      r.status !== RecoveryWorkflowStatus.MATCH_REJECTED
    ) {
      activeRecoveryRooms += 1;
    }
    if (
      r.status === RecoveryWorkflowStatus.VERIFICATION_PENDING ||
      r.status === RecoveryWorkflowStatus.EVIDENCE_SUBMITTED ||
      r.status === RecoveryWorkflowStatus.HUMAN_REVIEW_PENDING
    ) {
      pendingVerifications += 1;
    }
    if (
      r.status === RecoveryWorkflowStatus.RECOVERED ||
      r.status === RecoveryWorkflowStatus.FEEDBACK_PENDING ||
      r.status === RecoveryWorkflowStatus.CLOSED
    ) {
      itemsRecovered += 1;
    } else {
      const col = acceptedCollectionByRoomId.get(r.id);
      if (col) {
        upcomingMeetings.push({
          roomId: r.id,
          itemName: r.itemName,
          collectionLocation: col.collectionLocation,
          availableDates: col.availableDates,
          availableTimeSlots: col.availableTimeSlots,
          pickupPin: col.pickupPin,
        });
      }
    }
  }

  const videoCalls = db.videoCallSessions.filter(
    (v) => myRoomIds.has(v.roomId) || v.initiatorUserId === user.id || v.participantUserId === user.id
  ).length;

  const myFeedback = db.feedback.filter((f) => f.authorUserId === user.id).length;
  const unreadNotifications = db.notifications.filter((n) => n.userId === user.id && !n.read).length;

  return {
    myLostReports,
    myFoundResponses,
    potentialMatches,
    activeRecoveryRooms,
    pendingVerifications,
    videoCalls,
    itemsRecovered,
    myFeedback,
    unreadNotifications,
    upcomingMeetings,
  };
}
