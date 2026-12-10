export enum UserRole {
  USER = 'USER',
  FINDER = 'FINDER',
  ORG_ADMIN = 'ORG_ADMIN',
  PLATFORM_ADMIN = 'PLATFORM_ADMIN',
}

export enum ItemCategory {
  ELECTRONICS = 'Electronics',
  WALLETS = 'Wallets',
  DOCUMENTS = 'Documents',
  BAGS = 'Bags',
  JEWELLERY = 'Jewellery',
  BOOKS = 'Books',
  CLOTHING = 'Clothing',
  ACCESSORIES = 'Accessories',
  KEYS = 'Keys',
  OTHER = 'Other',
}

export enum OrganizationType {
  UNIVERSITY = 'University',
  COLLEGE = 'College',
  SCHOOL = 'School',
  COMPANY = 'Company',
  HOSPITAL = 'Hospital',
  AIRPORT = 'Airport',
  SHOPPING_MALL = 'Shopping Mall',
  EVENT_ORG = 'Event Organization',
}

export enum AgentState {
  IDLE = 'IDLE',
  PROCESSING = 'PROCESSING',
  ANALYZING = 'ANALYZING',
  COMMUNICATING = 'COMMUNICATING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  WAITING_FOR_REVIEW = 'WAITING_FOR_REVIEW',
}

export enum AgentName {
  VISION_DETECTIVE = 'Vision Detective',
  MATCH_INTELLIGENCE = 'Match Intelligence',
  LOCATION_DETECTIVE = 'Location Detective',
  OWNERSHIP_VERIFIER = 'Ownership Verifier',
  CHIEF_DETECTIVE = 'Chief Detective',
}

export enum VerificationState {
  PENDING = 'PENDING',
  IN_PROGRESS = 'IN_PROGRESS',
  ADDITIONAL_EVIDENCE_REQUIRED = 'ADDITIONAL_EVIDENCE_REQUIRED',
  RECOMMENDED_FOR_REVIEW = 'RECOMMENDED_FOR_REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

export enum RecoveryStage {
  MATCH_IDENTIFIED = 'MATCH_IDENTIFIED',
  VERIFICATION = 'VERIFICATION',
  HUMAN_REVIEW = 'HUMAN_REVIEW',
  HANDOVER_SCHEDULED = 'HANDOVER_SCHEDULED',
  RECOVERED = 'RECOVERED',
}

export enum RecoveryWorkflowStatus {
  LOST_REPORT_PUBLISHED = 'LOST_REPORT_PUBLISHED',
  FOUND_RESPONSE_RECEIVED = 'FOUND_RESPONSE_RECEIVED',
  AI_ANALYSIS_IN_PROGRESS = 'AI_ANALYSIS_IN_PROGRESS',
  POTENTIAL_MATCH_IDENTIFIED = 'POTENTIAL_MATCH_IDENTIFIED',
  RECOVERY_ROOM_CREATED = 'RECOVERY_ROOM_CREATED',
  CONVERSATION_ACTIVE = 'CONVERSATION_ACTIVE',
  VERIFICATION_PENDING = 'VERIFICATION_PENDING',
  EVIDENCE_SUBMITTED = 'EVIDENCE_SUBMITTED',
  VIDEO_VERIFICATION_OPTIONAL = 'VIDEO_VERIFICATION_OPTIONAL',
  HUMAN_REVIEW_PENDING = 'HUMAN_REVIEW_PENDING',
  VERIFICATION_APPROVED = 'VERIFICATION_APPROVED',
  COLLECTION_ARRANGEMENT_PENDING = 'COLLECTION_ARRANGEMENT_PENDING',
  COLLECTION_SCHEDULED = 'COLLECTION_SCHEDULED',
  AWAITING_HANDOVER_CONFIRMATION = 'AWAITING_HANDOVER_CONFIRMATION',
  RECOVERED = 'RECOVERED',
  FEEDBACK_PENDING = 'FEEDBACK_PENDING',
  CLOSED = 'CLOSED',
  NO_MATCH = 'NO_MATCH',
  MATCH_REJECTED = 'MATCH_REJECTED',
  VERIFICATION_FAILED = 'VERIFICATION_FAILED',
  CANCELLED = 'CANCELLED',
  DISPUTED = 'DISPUTED',
}

export enum InvestigationStatus {
  OPEN = 'Open',
  POTENTIAL_MATCH = 'Potential Match',
  VERIFICATION_IN_PROGRESS = 'Verification In Progress',
  WAITING_FOR_REVIEW = 'Waiting For Review',
  HANDOVER_SCHEDULED = 'Handover Scheduled',
  RECOVERED = 'Recovered',
  CLOSED = 'Closed',
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export type UserType = 'Individual' | 'Student' | 'Organization' | 'Company';

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  organizationId: string | null;
  phone?: string | null;
  userType?: UserType;
  profileImageUrl?: string | null;
  emailVerified?: boolean;
  createdAt: string;
}

export interface Organization {
  id: string;
  name: string;
  type: OrganizationType;
  city: string;
  crossOrgSearchAuthorized: boolean;
  authorizedPartnerOrgIds: string[];
  locations: Array<{
    name: string;
    buildingCode: string;
    coordinates: Coordinates | null;
  }>;
  createdAt: string;
}

export interface OrganizationMember {
  id: string;
  organizationId: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: UserRole;
  joinedAt: string;
}

export interface ItemImageRecord {
  id: string;
  itemId: string;
  itemType: 'lost' | 'found';
  url: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string;
  createdAt: string;
}

export interface VisionFeatureAnalysis {
  id: string;
  imageHash: string;
  agent: AgentName.VISION_DETECTIVE;
  category: ItemCategory;
  object: string;
  brand: string;
  color: string;
  features: string[];
  structuredSummary: string;
  source: 'gemini' | 'deterministic_fallback';
  modelUsed: string;
  analyzedAt: string;
}

export interface VisionPreviewResult {
  category: ItemCategory;
  objectType: string;
  brand: string;
  color: string;
  shape: string;
  visibleFeatures: string[];
  distinguishingCharacteristics: string[];
  suggestedDescription: string;
  source: 'gemini' | 'deterministic_fallback';
  modelUsed: string;
}

export interface LostItemPublic {
  id: string;
  reporterId: string;
  reporterName: string;
  organizationId: string;
  organizationName: string;
  itemName: string;
  category: ItemCategory;
  brand: string;
  model?: string;
  color: string;
  shape?: string;
  distinguishingFeatures?: string;
  additionalInfo?: string;
  description: string;
  dateLost: string;
  approximateTime: string;
  location: string;
  coordinates: Coordinates | null;
  imageUrls: string[];
  visionAnalysis: VisionFeatureAnalysis | null;
  status: 'Active' | 'Matched' | 'Recovered' | 'Archived';
  createdAt: string;
  updatedAt: string;
}

export interface LostItemPrivate extends LostItemPublic {
  privateIdentifyingCharacteristics: string;
  privateImageUrls?: string[];
}

export interface CommunityLostFeedItem extends LostItemPublic {
  listingType?: 'LOST' | 'FOUND';
  responseCount: number;
  workflowStatus: RecoveryWorkflowStatus;
  distanceKm?: number | null;
}

export interface FoundItemPublic {
  id: string;
  finderId: string;
  finderName?: string;
  organizationId: string;
  organizationName: string;
  itemName: string;
  category: ItemCategory;
  brand: string;
  color: string;
  shape?: string;
  publicDescription: string;
  foundLocation: string;
  dateFound: string;
  approximateTime: string;
  coordinates: Coordinates | null;
  imageUrls: string[];
  custodyLocation: string;
  visionAnalysis: VisionFeatureAnalysis | null;
  status: 'Available' | 'Matched' | 'Recovered' | 'Archived';
  createdAt: string;
  updatedAt: string;
}

export interface FoundItemPrivate extends FoundItemPublic {
  privateDistinguishingCharacteristics: string;
}

export type ItemCondition = 'Mint' | 'Good' | 'Fair' | 'Damaged' | 'Unknown';

export interface FoundResponse {
  id: string;
  lostItemId: string;
  finderId: string;
  finderDisplayName: string;
  organizationId: string;
  foundLocation: string;
  dateFound: string;
  approximateTime: string;
  coordinates: Coordinates | null;
  itemCondition?: ItemCondition;
  observations: string;
  supportingNotes: string;
  initialMessage: string;
  imageUrls: string[];
  visionAnalysis: VisionFeatureAnalysis | null;
  matchCandidateId: string | null;
  recoveryRoomId: string | null;
  status: RecoveryWorkflowStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MatchScoreBreakdown {
  imageSimilarity: number;       // 0-100, weight 30%
  descriptionSimilarity: number; // 0-100, weight 25%
  categoryMatch: number;         // 0-100, weight 15%
  locationRelevance: number;     // 0-100, weight 15%
  timestampRelevance: number;    // 0-100, weight 10%
  brandAndColor: number;         // 0-100, weight 5%
}

export interface MatchCandidate {
  id: string;
  lostItemId: string;
  foundItemId: string;
  foundResponseId?: string | null;
  organizationId: string;
  weightedScore: number; // 0-100 similarity indicator (not a probability)
  breakdown: MatchScoreBreakdown;
  distanceKm: number | null;
  hoursApart: number | null;
  locationReasoning: string;
  matchExplanation: string;
  scoringSource: 'gemini_hybrid' | 'deterministic';
  status: 'Potential Match' | 'Rejected' | 'Flagged' | 'Verification Requested' | 'Verified';
  createdAt: string;
}

export interface Investigation {
  id: string; // e.g. INV-001
  lostItemId: string;
  foundItemId: string;
  foundResponseId?: string | null;
  recoveryRoomId?: string | null;
  matchCandidateId: string;
  organizationId: string;
  matchScore: number;
  status: InvestigationStatus;
  verificationRequired: boolean;
  summary: string;
  summarySource: 'gemini' | 'deterministic_fallback';
  createdAt: string;
  updatedAt: string;
}

export interface AgentExecutionRecord {
  id: string;
  investigationId: string | null;
  recoveryRoomId?: string | null;
  reportId: string;
  agentName: AgentName;
  state: AgentState;
  inputSummary: string;
  outputSummary: string;
  source: 'gemini' | 'deterministic' | 'hybrid';
  retries: number;
  durationMs: number;
  error: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface AgentMessage {
  id: string;
  investigationId: string | null;
  recoveryRoomId?: string | null;
  reportId: string;
  fromAgent: AgentName;
  toAgent: AgentName;
  messageType: string;
  summary: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

export interface VerificationQuestion {
  id: string;
  prompt: string;
  hint: string;
}

export interface VerificationSessionPublic {
  id: string;
  investigationId: string;
  recoveryRoomId?: string | null;
  matchCandidateId: string;
  lostItemId: string;
  foundItemId: string;
  organizationId: string;
  claimantUserId: string;
  status: VerificationState;
  questions: VerificationQuestion[];
  claimantAnswers: Record<string, string>;
  aiConsistencyScore: number | null;
  aiRecommendation: string | null;
  inconsistencies: string[];
  reviewedByAdminId: string | null;
  reviewNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecoveryRoom {
  id: string; // e.g. FR-2026-001
  lostItemId: string;
  foundResponseId: string | null;
  foundItemId: string;
  investigationId: string;
  matchCandidateId: string;
  organizationId: string;
  ownerUserId: string;
  ownerDisplayName: string;
  finderUserId: string;
  finderDisplayName: string;
  itemName: string;
  itemCategory: ItemCategory;
  itemImageUrl: string | null;
  matchScore: number;
  matchBreakdown: MatchScoreBreakdown;
  matchExplanation: string;
  status: RecoveryWorkflowStatus;
  sessionApproved?: boolean;
  sessionApprovedAt?: string | null;
  sessionApprovedByAdminId?: string | null;
  suspiciousFlagged: boolean;
  lastMessagePreview: string;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
}

export type AttachmentVisibilityScope =
  | 'PUBLIC_ITEM'
  | 'PRIVATE_VERIFICATION_PHOTO'
  | 'PRIVATE_DOCUMENT';

export interface RecoveryAttachment {
  id: string;
  roomId: string;
  uploadedByUserId: string;
  uploadedByName: string;
  visibilityScope: AttachmentVisibilityScope;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  sha256: string;
  createdAt: string;
}

export type RecoveryMessageType =
  | 'TEXT'
  | 'IMAGE'
  | 'DOCUMENT'
  | 'AUDIO'
  | 'SYSTEM'
  | 'AI_GUIDANCE';

export type RecoverySenderRole = 'OWNER' | 'FINDER' | 'AI_ASSISTANT' | 'ADMIN';

export interface RecoveryMessage {
  id: string;
  roomId: string;
  senderUserId: string;
  senderDisplayName: string;
  senderRole: RecoverySenderRole;
  messageType: RecoveryMessageType;
  body: string;
  attachmentIds: string[];
  attachments?: RecoveryAttachment[];
  readByUserIds: string[];
  createdAt: string;
}

export type EvidenceType =
  | 'OLD_PHOTO'
  | 'PURCHASE_RECEIPT'
  | 'WARRANTY_DOC'
  | 'SERIAL_EVIDENCE'
  | 'UNIQUE_STICKER'
  | 'IDENTIFYING_MARK'
  | 'ACCESSORY'
  | 'OTHER';

export interface VerificationEvidence {
  id: string;
  roomId: string;
  submittedByUserId: string;
  submittedByName: string;
  submittedByRole: 'OWNER' | 'FINDER';
  evidenceType: EvidenceType;
  description: string;
  attachmentId: string | null;
  attachmentUrl: string | null;
  aiRelevanceSummary: string;
  aiConsistencyScore: number;
  aiInconsistencies: string[];
  aiRecommendation: string;
  source: 'gemini' | 'deterministic_fallback';
  reviewDecision: 'PENDING' | 'APPROVED' | 'ADDITIONAL_EVIDENCE_REQUIRED' | 'REJECTED';
  reviewedByAdminId: string | null;
  reviewNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VideoIceCandidateEntry {
  fromUserId: string;
  candidate: string;
  createdAt: string;
}

export interface VideoCallSession {
  id: string;
  roomId: string;
  initiatorUserId: string;
  initiatorName: string;
  participantUserId: string;
  status: 'RINGING' | 'ACTIVE' | 'ENDED' | 'DECLINED';
  offerSdp: string | null;
  answerSdp: string | null;
  iceCandidates: VideoIceCandidateEntry[];
  startedAt: string;
  endedAt: string | null;
}

export interface RecoveryTimelineEvent {
  id: string;
  roomId: string;
  eventType: string;
  title: string;
  description: string;
  actorName: string;
  timestamp: string;
}

export type SafeCollectionLocationType =
  | 'COLLEGE_SECURITY'
  | 'UNIVERSITY_LOST_FOUND'
  | 'ORG_RECEPTION'
  | 'AIRPORT_DESK'
  | 'PUBLIC_COUNTER';

export interface CollectionArrangement {
  id: string;
  roomId: string;
  proposedByUserId: string;
  collectionLocation: string;
  collectionLocationType: SafeCollectionLocationType;
  collectionInstructions: string;
  availableDates: string;
  availableTimeSlots: string;
  safeContactMethod: string;
  authorizedHandoverPerson: string;
  handoverInstructions: string;
  status: 'PROPOSED' | 'CHANGES_REQUESTED' | 'ACCEPTED';
  ownerConfirmed?: boolean;
  finderConfirmed?: boolean;
  ownerNotes: string | null;
  pickupPin: string | null;
  updatedAt: string;
}

export interface RecoveryConfirmation {
  id: string;
  roomId: string;
  ownerConfirmed: boolean;
  ownerConfirmedAt: string | null;
  finderConfirmed: boolean;
  finderConfirmedAt: string | null;
  completed: boolean;
  completedAt: string | null;
  recoverySummary: string | null;
}

export interface RecoveryFeedback {
  id: string;
  roomId: string;
  authorUserId: string;
  authorDisplayName: string;
  authorRole: 'OWNER' | 'FINDER';
  overallRating: number;
  counterpartFeedback: string;
  platformFeedback: string;
  improvementSuggestions?: string;
  thankYouMessage: string;
  isPublicAppreciation: boolean;
  allowItemPhotoPublic?: boolean;
  createdAt: string;
}

export interface AppreciationMessage {
  id: string;
  roomId: string;
  authorDisplayName: string;
  counterpartDisplayName: string;
  itemName: string;
  itemImageUrl?: string | null;
  recoveryDate?: string;
  message: string;
  rating: number;
  createdAt: string;
}

export interface RecoveryRequest {
  id: string;
  investigationId: string;
  recoveryRoomId?: string | null;
  verificationSessionId: string;
  lostItemId: string;
  foundItemId: string;
  organizationId: string;
  claimantUserId: string;
  stage: RecoveryStage;
  handoverLocation: string | null;
  handoverScheduledAt: string | null;
  handoverCode: string | null;
  confirmedByAdminId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecoveryRecord {
  id: string;
  recoveryRequestId: string;
  recoveryRoomId?: string | null;
  investigationId: string;
  lostItemId: string;
  foundItemId: string;
  organizationId: string;
  ownerUserId: string;
  confirmedByAdminId: string;
  recoveredAt: string;
  notes: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  organizationId: string;
  type:
    | 'POTENTIAL_MATCH'
    | 'FOUND_RESPONSE'
    | 'RECOVERY_ROOM_CREATED'
    | 'NEW_MESSAGE'
    | 'NEW_ATTACHMENT'
    | 'EVIDENCE_SUBMITTED'
    | 'VIDEO_CALL_REQUEST'
    | 'RECOVERY_REQUEST'
    | 'VERIFICATION_REQUEST'
    | 'VERIFICATION_RESULT'
    | 'ADMIN_REVIEW'
    | 'COLLECTION_PROPOSED'
    | 'HANDOVER_ARRANGEMENT'
    | 'RECOVERY_CONFIRMED'
    | 'FEEDBACK_REQUEST';
  title: string;
  message: string;
  relatedId: string | null;
  recoveryRoomId?: string | null;
  read: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorUserId: string;
  actorRole: UserRole;
  organizationId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface UpcomingCollectionMeeting {
  roomId: string;
  itemName: string;
  collectionLocation: string;
  availableDates: string;
  availableTimeSlots: string;
  pickupPin: string | null;
}

export interface UserDashboardSummary {
  myLostReports: number;
  myFoundResponses: number;
  potentialMatches: number;
  activeRecoveryRooms: number;
  pendingVerifications: number;
  videoCalls: number;
  itemsRecovered: number;
  myFeedback: number;
  unreadNotifications?: number;
  upcomingMeetings?: UpcomingCollectionMeeting[];
}

export interface DashboardAnalytics {
  totals: {
    lostReports: number;
    foundReports: number;
    potentialMatches: number;
    activeInvestigations: number;
    pendingVerification: number;
    successfulRecoveries: number;
  };
  reportsByCategory: Array<{ category: string; lost: number; found: number }>;
  matchStatusDistribution: Array<{ status: string; count: number }>;
  recoveryStats: Array<{ stage: string; count: number }>;
  organizationActivity: Array<{ organization: string; reports: number; recoveries: number }>;
  agentExecutionStats: Array<{ agent: string; executions: number; avgDurationMs: number; completed: number }>;
}

export interface UserProfileActivity {
  lostReports: LostItemPublic[];
  foundResponses: FoundResponse[];
  recoverySessions: RecoveryRoom[];
  notifications: AppNotification[];
  recoveryHistory: RecoveryRecord[];
  feedback: RecoveryFeedback[];
}
