import crypto from 'crypto';
import {
  AgentExecutionRecord,
  AgentMessage,
  AppNotification,
  AppreciationMessage,
  AuditLog,
  CollectionArrangement,
  CommunityLostFeedItem,
  Coordinates,
  FoundItemPrivate,
  FoundItemPublic,
  FoundResponse,
  Investigation,
  ItemImageRecord,
  LostItemPrivate,
  LostItemPublic,
  MatchCandidate,
  Organization,
  OrganizationMember,
  RecoveryAttachment,
  RecoveryConfirmation,
  RecoveryFeedback,
  RecoveryMessage,
  RecoveryRecord,
  RecoveryRequest,
  RecoveryRoom,
  RecoveryTimelineEvent,
  RecoveryWorkflowStatus,
  SafeUser,
  UserRole,
  VerificationEvidence,
  VerificationSessionPublic,
  VideoCallSession,
  VisionFeatureAnalysis,
} from '../../src/types/domain.ts';
import { calculateHaversineKm } from '../agents/locationDetective.ts';
import {
  FirestoreClientAdapter,
  FirestoreRepository,
  PersistenceMode,
} from './firestoreRepository.ts';

export interface StoredUser extends SafeUser {
  passwordHash: string;
  passwordSalt: string;
  emailVerificationTokenHash?: string | null;
  passwordResetTokenHash?: string | null;
  passwordResetExpiresAt?: string | null;
}

export interface StoredVerificationAnswers {
  id: string;
  verificationSessionId: string;
  referenceAnswers: Record<string, string>;
  claimantAnswers: Record<string, string>;
  evaluationNotes: string;
  updatedAt: string;
}

export interface DatabaseSchema {
  users: StoredUser[];
  organizations: Organization[];
  organizationMembers: OrganizationMember[];
  lostItems: LostItemPrivate[];
  foundItems: FoundItemPrivate[];
  itemImages: ItemImageRecord[];
  itemFeatures: VisionFeatureAnalysis[];
  matchCandidates: MatchCandidate[];
  investigations: Investigation[];
  agentExecutions: AgentExecutionRecord[];
  agentMessages: AgentMessage[];
  verificationSessions: VerificationSessionPublic[];
  verificationAnswers: StoredVerificationAnswers[];
  recoveryRequests: RecoveryRequest[];
  recoveryRecords: RecoveryRecord[];
  notifications: AppNotification[];
  auditLogs: AuditLog[];
  foundResponses: FoundResponse[];
  recoveryRooms: RecoveryRoom[];
  recoveryMessages: RecoveryMessage[];
  recoveryAttachments: RecoveryAttachment[];
  verificationEvidence: VerificationEvidence[];
  videoCallSessions: VideoCallSession[];
  recoveryTimeline: RecoveryTimelineEvent[];
  collectionArrangements: CollectionArrangement[];
  recoveryConfirmations: RecoveryConfirmation[];
  feedback: RecoveryFeedback[];
  appreciationMessages: AppreciationMessage[];
}

const COLLECTION_KEYS: Array<keyof DatabaseSchema & string> = [
  'users',
  'organizations',
  'organizationMembers',
  'lostItems',
  'foundItems',
  'itemImages',
  'itemFeatures',
  'matchCandidates',
  'investigations',
  'agentExecutions',
  'agentMessages',
  'verificationSessions',
  'verificationAnswers',
  'recoveryRequests',
  'recoveryRecords',
  'notifications',
  'auditLogs',
  'foundResponses',
  'recoveryRooms',
  'recoveryMessages',
  'recoveryAttachments',
  'verificationEvidence',
  'videoCallSessions',
  'recoveryTimeline',
  'collectionArrangements',
  'recoveryConfirmations',
  'feedback',
  'appreciationMessages',
];

export function emptyDatabase(): DatabaseSchema {
  return {
    users: [],
    organizations: [],
    organizationMembers: [],
    lostItems: [],
    foundItems: [],
    itemImages: [],
    itemFeatures: [],
    matchCandidates: [],
    investigations: [],
    agentExecutions: [],
    agentMessages: [],
    verificationSessions: [],
    verificationAnswers: [],
    recoveryRequests: [],
    recoveryRecords: [],
    notifications: [],
    auditLogs: [],
    foundResponses: [],
    recoveryRooms: [],
    recoveryMessages: [],
    recoveryAttachments: [],
    verificationEvidence: [],
    videoCallSessions: [],
    recoveryTimeline: [],
    collectionArrangements: [],
    recoveryConfirmations: [],
    feedback: [],
    appreciationMessages: [],
  };
}

export function hashPasswordSync(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPasswordSync(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function toSafeUser(user: StoredUser): SafeUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    organizationId: user.organizationId,
    phone: user.phone ?? null,
    userType: user.userType ?? 'Individual',
    profileImageUrl: user.profileImageUrl ?? null,
    emailVerified: user.emailVerified ?? false,
    createdAt: user.createdAt,
  };
}

export function sanitizeLostItem(
  item: LostItemPrivate,
  viewer: SafeUser | null
): LostItemPublic | LostItemPrivate {
  const isOwnerOrAdmin =
    viewer &&
    (viewer.id === item.reporterId ||
      viewer.role === UserRole.PLATFORM_ADMIN ||
      (viewer.role === UserRole.ORG_ADMIN &&
        Boolean(item.organizationId) &&
        viewer.organizationId === item.organizationId));

  if (isOwnerOrAdmin) {
    return item;
  }

  const {
    privateIdentifyingCharacteristics: _hidden,
    privateImageUrls: _hiddenImgs,
    ...publicPart
  } = item;
  return publicPart;
}

export function sanitizeFoundItem(
  item: FoundItemPrivate,
  viewer: SafeUser | null
): FoundItemPublic | FoundItemPrivate {
  const isFinderOrAdmin =
    viewer &&
    (viewer.id === item.finderId ||
      viewer.role === UserRole.PLATFORM_ADMIN ||
      (viewer.role === UserRole.ORG_ADMIN &&
        Boolean(item.organizationId) &&
        viewer.organizationId === item.organizationId));

  if (isFinderOrAdmin) {
    return item;
  }

  const { privateDistinguishingCharacteristics: _hidden, ...publicPart } = item;
  return publicPart;
}

export interface CommunityFeedIndex {
  responseCountByLostId: Map<string, number>;
  roomsByLostId: Map<string, RecoveryRoom[]>;
  roomsByFoundId: Map<string, RecoveryRoom[]>;
  usersById: Map<string, StoredUser>;
}

export function buildCommunityFeedIndex(db: DatabaseSchema): CommunityFeedIndex {
  const responseCountByLostId = new Map<string, number>();
  for (const r of db.foundResponses) {
    responseCountByLostId.set(r.lostItemId, (responseCountByLostId.get(r.lostItemId) || 0) + 1);
  }
  const roomsByLostId = new Map<string, RecoveryRoom[]>();
  const roomsByFoundId = new Map<string, RecoveryRoom[]>();
  for (const room of db.recoveryRooms) {
    const lostArr = roomsByLostId.get(room.lostItemId);
    if (lostArr) lostArr.push(room);
    else roomsByLostId.set(room.lostItemId, [room]);

    const foundArr = roomsByFoundId.get(room.foundItemId);
    if (foundArr) foundArr.push(room);
    else roomsByFoundId.set(room.foundItemId, [room]);
  }
  const usersById = new Map<string, StoredUser>();
  for (const u of db.users) {
    usersById.set(u.id, u);
  }
  return { responseCountByLostId, roomsByLostId, roomsByFoundId, usersById };
}

export function toCommunityLostFeedItem(
  item: LostItemPrivate,
  db: DatabaseSchema,
  viewerCoords?: Coordinates | null,
  index?: CommunityFeedIndex
): CommunityLostFeedItem {
  const {
    privateIdentifyingCharacteristics: _hidden,
    privateImageUrls: _hiddenImgs,
    ...publicPart
  } = item;
  const responseCount = index
    ? index.responseCountByLostId.get(item.id) || 0
    : db.foundResponses.filter((r) => r.lostItemId === item.id).length;
  const rooms = index
    ? index.roomsByLostId.get(item.id) || []
    : db.recoveryRooms.filter((r) => r.lostItemId === item.id);
  let workflowStatus = RecoveryWorkflowStatus.LOST_REPORT_PUBLISHED;
  if (item.status === 'Recovered') {
    workflowStatus = RecoveryWorkflowStatus.RECOVERED;
  } else if (rooms.length > 0) {
    workflowStatus = rooms[0].status;
  } else if (responseCount > 0) {
    workflowStatus = RecoveryWorkflowStatus.FOUND_RESPONSE_RECEIVED;
  } else if (item.status === 'Matched') {
    workflowStatus = RecoveryWorkflowStatus.POTENTIAL_MATCH_IDENTIFIED;
  }

  let distanceKm: number | null = null;
  if (viewerCoords && item.coordinates) {
    distanceKm = calculateHaversineKm(viewerCoords, item.coordinates);
  }

  return {
    ...publicPart,
    listingType: 'LOST',
    responseCount,
    workflowStatus,
    distanceKm,
  };
}

export function toCommunityFoundFeedItem(
  item: FoundItemPrivate,
  db: DatabaseSchema,
  viewerCoords?: Coordinates | null,
  index?: CommunityFeedIndex
): CommunityLostFeedItem {
  const finder = index
    ? index.usersById.get(item.finderId)
    : db.users.find((u) => u.id === item.finderId);
  const rooms = index
    ? index.roomsByFoundId.get(item.id) || []
    : db.recoveryRooms.filter((r) => r.foundItemId === item.id);
  let workflowStatus = RecoveryWorkflowStatus.FOUND_RESPONSE_RECEIVED;
  if (item.status === 'Recovered') {
    workflowStatus = RecoveryWorkflowStatus.RECOVERED;
  } else if (rooms.length > 0) {
    workflowStatus = rooms[0].status;
  } else if (item.status === 'Matched') {
    workflowStatus = RecoveryWorkflowStatus.POTENTIAL_MATCH_IDENTIFIED;
  }

  let distanceKm: number | null = null;
  if (viewerCoords && item.coordinates) {
    distanceKm = calculateHaversineKm(viewerCoords, item.coordinates);
  }

  return {
    id: item.id,
    listingType: 'FOUND',
    reporterId: item.finderId,
    reporterName: finder?.name || 'Verified Finder',
    organizationId: item.organizationId,
    organizationName: item.organizationName || 'Independent Community',
    itemName: item.itemName,
    category: item.category,
    brand: item.brand,
    color: item.color,
    shape: item.shape,
    description: item.publicDescription,
    dateLost: item.dateFound,
    approximateTime: item.approximateTime,
    location: item.foundLocation,
    coordinates: item.coordinates,
    imageUrls: item.imageUrls,
    visionAnalysis: item.visionAnalysis,
    status: item.status === 'Available' ? 'Active' : item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    responseCount: rooms.length,
    workflowStatus,
    distanceKm,
  };
}

export class DataStore {
  private db: DatabaseSchema = emptyDatabase();
  private writeLock: Promise<void> = Promise.resolve();
  private syncPromise: Promise<void> | null = null;
  private readonly firestoreRepo = new FirestoreRepository();

  private dedupeById<T extends { id: string }>(items: T[]): T[] {
    const seen = new Set<string>();
    const out: T[] = [];
    for (const item of items) {
      if (!item || typeof item.id !== 'string' || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }

  private sanitizeDatabase(raw: DatabaseSchema): DatabaseSchema {
    const clean = { ...emptyDatabase(), ...raw };
    for (const key of COLLECTION_KEYS) {
      (clean as unknown as Record<string, Array<{ id: string }>>)[key] = this.dedupeById(
        ((clean as unknown as Record<string, Array<{ id: string }>>)[key] || [])
      );
    }
    return clean;
  }

  private captureSerializedMap(db: DatabaseSchema): Map<string, Map<string, string>> {
    const map = new Map<string, Map<string, string>>();
    if (this.firestoreRepo.getMode() === 'memory-fallback') {
      return map;
    }
    for (const key of COLLECTION_KEYS) {
      const colMap = new Map<string, string>();
      const list = (db as unknown as Record<string, Array<{ id: string }>>)[key] || [];
      for (const item of list) {
        if (item && typeof item.id === 'string') {
          colMap.set(item.id, JSON.stringify(item));
        }
      }
      map.set(key, colMap);
    }
    return map;
  }

  public async init(
    customAdapter?: FirestoreClientAdapter,
    customMode: 'firestore' | 'supabase' = 'firestore'
  ): Promise<PersistenceMode> {
    const result = await this.firestoreRepo.initialize<Record<string, Array<{ id: string }>>>(
      () => emptyDatabase() as unknown as Record<string, Array<{ id: string }>>,
      COLLECTION_KEYS,
      customAdapter,
      customMode
    );
    this.db = this.sanitizeDatabase(result.data as unknown as DatabaseSchema);
    return result.mode;
  }

  public async syncFromPersistentStore(): Promise<void> {
    if (this.firestoreRepo.getMode() === 'memory-fallback') return;
    if (this.syncPromise) return this.syncPromise;
    this.syncPromise = (async () => {
      await this.writeLock;
      const reloaded = await this.firestoreRepo.reload<Record<string, Array<{ id: string }>>>(
        () => emptyDatabase() as unknown as Record<string, Array<{ id: string }>>,
        COLLECTION_KEYS
      );
      if (reloaded) {
        this.db = this.sanitizeDatabase(reloaded as unknown as DatabaseSchema);
      }
    })().finally(() => {
      this.syncPromise = null;
    });
    return this.syncPromise;
  }

  public getStorageMode(): PersistenceMode {
    return this.firestoreRepo.getMode();
  }

  public async runTransaction<T>(fn: (db: DatabaseSchema) => Promise<T> | T): Promise<T> {
    let release!: () => void;
    const prev = this.writeLock;
    this.writeLock = new Promise<void>((res) => {
      release = res;
    });
    await prev;
    try {
      const beforeMap = this.captureSerializedMap(this.db);
      const result = await fn(this.db);
      if (this.firestoreRepo.getMode() !== 'memory-fallback') {
        await this.firestoreRepo.persistDiff(
          beforeMap,
          this.db as unknown as Record<string, Array<{ id: string }>>,
          COLLECTION_KEYS
        );
      }
      return result;
    } finally {
      release();
    }
  }

  public snapshot(): DatabaseSchema {
    return this.db;
  }

  public resetForTests(): void {
    this.db = emptyDatabase();
    this.firestoreRepo.resetForTests();
  }
}

export const store = new DataStore();
