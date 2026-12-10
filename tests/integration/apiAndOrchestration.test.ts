import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server/app.ts';
import { getServerConfig } from '../../server/config/env.ts';
import { FirestoreClientAdapter } from '../../server/db/firestoreRepository.ts';
import { store } from '../../server/db/store.ts';
import { ItemCategory, OrganizationType, UserRole, VerificationState } from '../../src/types/domain.ts';

describe('FINDLY AI API Integration, Auth, RBAC & Orchestration', () => {
  const app = createApp();

  beforeEach(() => {
    store.resetForTests();
  });

  afterEach(() => {
    const snap = store.snapshot();
    const { uploadDir } = getServerConfig();
    for (const img of snap.itemImages) {
      const fileName = path.basename(img.url);
      const filePath = path.join(uploadDir, fileName);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    vi.restoreAllMocks();
    store.resetForTests();
  });

  it('starts completely empty with zero seeded items, users, organizations, matches, notifications, or agent logs', async () => {
    const db = store.snapshot();
    expect(db.users).toHaveLength(0);
    expect(db.organizations).toHaveLength(0);
    expect(db.lostItems).toHaveLength(0);
    expect(db.foundItems).toHaveLength(0);
    expect(db.matchCandidates).toHaveLength(0);
    expect(db.investigations).toHaveLength(0);
    expect(db.notifications).toHaveLength(0);
    expect(db.agentExecutions).toHaveLength(0);
    expect(db.agentMessages).toHaveLength(0);

    const feedRes = await request(app).get('/api/community/feed');
    expect(feedRes.status).toBe(200);
    expect(feedRes.body.items).toEqual([]);
    expect(feedRes.body.appreciationMessages).toEqual([]);

    const orgsRes = await request(app).get('/api/organizations');
    expect(orgsRes.status).toBe(200);
    expect(orgsRes.body.organizations).toEqual([]);
  });

  it('uses Firestore as primary store across restarts and warns clearly when falling back to memory', async () => {
    const remoteCollections = new Map<string, Map<string, Record<string, unknown>>>();

    const mockAdapter: FirestoreClientAdapter = {
      async probe() {},
      async loadCollection<T extends { id: string }>(collectionName: string): Promise<T[]> {
        const col = remoteCollections.get(collectionName);
        return col ? (Array.from(col.values()) as T[]) : [];
      },
      async commitChanges(ops) {
        for (const op of ops) {
          let col = remoteCollections.get(op.collectionName);
          if (!col) {
            col = new Map();
            remoteCollections.set(op.collectionName, col);
          }
          if (op.type === 'set') {
            col.set(op.id, { ...op.data });
          } else {
            col.delete(op.id);
          }
        }
      },
    };

    const mode1 = await store.init(mockAdapter);
    expect(mode1).toBe('firestore');
    expect(store.getStorageMode()).toBe('firestore');

    const reg = await request(app).post('/api/auth/register').send({
      email: 'persist@uni.edu',
      password: 'Password123!',
      name: 'Persistent User',
      role: UserRole.USER,
    });
    expect(reg.status).toBe(201);

    const lostRes = await request(app)
      .post('/api/lost-items')
      .set('Authorization', `Bearer ${reg.body.token}`)
      .send({
        itemName: 'Blue Backpack',
        category: ItemCategory.BAGS,
        color: 'Blue',
        description: 'Navy blue canvas backpack left in reading room.',
        dateLost: '2026-12-09',
        approximateTime: '11:00',
        location: 'Reading Room',
        privateIdentifyingCharacteristics: 'Keychain with brass star',
      });
    expect(lostRes.status).toBe(201);
    const lostId = lostRes.body.item.id as string;

    // Simulate process restart against same Firestore adapter
    store.resetForTests();
    expect(store.snapshot().lostItems).toHaveLength(0);

    const mode2 = await store.init(mockAdapter);
    expect(mode2).toBe('firestore');
    expect(store.snapshot().lostItems.some((item) => item.id === lostId)).toBe(true);

    // Simulate Firestore outage -> falls back to memory with a clear warning
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failingAdapter: FirestoreClientAdapter = {
      async probe() {
        throw new Error('Could not load the default credentials');
      },
      async loadCollection() {
        return [];
      },
      async commitChanges() {},
    };

    const fallbackMode = await store.init(failingAdapter);
    expect(fallbackMode).toBe('memory-fallback');
    expect(store.getStorageMode()).toBe('memory-fallback');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Firestore is unavailable')
    );
  });

  it('uses Supabase as primary store across restarts when configured and warns on fallback', async () => {
    const supabaseRows = new Map<string, Map<string, Record<string, unknown>>>();

    const mockSupabaseAdapter: FirestoreClientAdapter = {
      async probe() {},
      async loadCollection<T extends { id: string }>(collectionName: string): Promise<T[]> {
        const col = supabaseRows.get(collectionName);
        return col ? (Array.from(col.values()) as T[]) : [];
      },
      async loadAllCollections<T extends { id: string }>(collectionKeys: string[]): Promise<Record<string, T[]>> {
        const grouped: Record<string, T[]> = {};
        for (const key of collectionKeys) {
          const col = supabaseRows.get(key);
          grouped[key] = col ? (Array.from(col.values()) as T[]) : [];
        }
        return grouped;
      },
      async commitChanges(ops) {
        for (const op of ops) {
          let col = supabaseRows.get(op.collectionName);
          if (!col) {
            col = new Map();
            supabaseRows.set(op.collectionName, col);
          }
          if (op.type === 'set') {
            col.set(op.id, { ...op.data });
          } else {
            col.delete(op.id);
          }
        }
      },
    };

    const loadAllSpy = vi.spyOn(mockSupabaseAdapter, 'loadAllCollections');
    const loadOneSpy = vi.spyOn(mockSupabaseAdapter, 'loadCollection');

    const mode1 = await store.init(mockSupabaseAdapter, 'supabase');
    expect(mode1).toBe('supabase');
    expect(store.getStorageMode()).toBe('supabase');
    expect(loadAllSpy).toHaveBeenCalledTimes(1);
    expect(loadOneSpy).not.toHaveBeenCalled();

    const reg = await request(app).post('/api/auth/register').send({
      email: 'supa-user@uni.edu',
      password: 'Password123!',
      name: 'Supabase User',
      role: UserRole.USER,
    });
    expect(reg.status).toBe(201);

    // Simulate process restart against same Supabase backend
    store.resetForTests();
    expect(store.snapshot().users).toHaveLength(0);

    const mode2 = await store.init(mockSupabaseAdapter, 'supabase');
    expect(mode2).toBe('supabase');
    expect(store.snapshot().users.some((u) => u.email === 'supa-user@uni.edu')).toBe(true);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failingSupabase: FirestoreClientAdapter = {
      async probe() {
        throw new Error('relation "public.findly_records" does not exist');
      },
      async loadCollection() {
        return [];
      },
      async commitChanges() {},
    };

    const fallbackMode = await store.init(failingSupabase, 'supabase');
    expect(fallbackMode).toBe('memory-fallback');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Supabase is unavailable'));
  });

  it('exposes /health and /api/health readiness endpoints', async () => {
    const res1 = await request(app).get('/health');
    expect(res1.status).toBe(200);
    expect(res1.body.status).toBe('ok');

    const res2 = await request(app).get('/api/health');
    expect(res2.status).toBe(200);
    expect(res2.body.service).toBe('findly-ai');
  });

  it('enforces authentication middleware and rejects unauthenticated protected routes', async () => {
    const res = await request(app).get('/api/lost-items');
    expect(res.status).toBe(401);

    const badToken = await request(app)
      .get('/api/lost-items')
      .set('Authorization', 'Bearer invalid.token.here');
    expect(badToken.status).toBe(401);
  });

  it('validates input payloads via Zod and rejects malformed requests with 400', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      email: 'student@uni.edu',
      password: 'password123',
      name: 'Student One',
      role: UserRole.USER,
    });
    expect(reg.status).toBe(201);
    const token = reg.body.token as string;

    const badLost = await request(app)
      .post('/api/lost-items')
      .set('Authorization', `Bearer ${token}`)
      .send({
        itemName: 'A',
        category: ItemCategory.ELECTRONICS,
        color: 'Black',
        description: 'short',
        dateLost: 'bad-date',
        approximateTime: '99:99',
        location: 'Library',
        privateIdentifyingCharacteristics: 'no',
      });
    expect(badLost.status).toBe(400);
    expect(badLost.body.error).toBe('Validation failed');
  });

  it('rejects non-PNG/JPEG/WebP uploads and invalid binary magic headers', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      email: 'uploader@uni.edu',
      password: 'password123',
      name: 'Uploader',
      role: UserRole.USER,
    });
    const token = reg.body.token as string;

    const badMime = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fileName: 'script.svg',
        mimeType: 'image/svg+xml',
        dataBase64: Buffer.from('<svg></svg>').toString('base64'),
      });
    expect(badMime.status).toBe(400);

    const spoofedHeader = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${token}`)
      .send({
        fileName: 'fake.png',
        mimeType: 'image/png',
        dataBase64: Buffer.from('NOT_A_REAL_PNG_FILE_HEADER_12345').toString('base64'),
      });
    expect(spoofedHeader.status).toBe(400);
  });

  it('runs end-to-end orchestration, isolates private details, enforces RBAC, and completes recovery', async () => {
    // 1. Bootstrap platform admin & create a test organization inside the test
    const adminRes = await request(app).post('/api/auth/bootstrap-admin').send({
      email: 'admin@uni.edu',
      password: 'SuperSecureAdmin123!',
      name: 'Platform Admin',
    });
    expect(adminRes.status).toBe(201);
    const adminToken = adminRes.body.token as string;

    const orgRes = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Test State University',
        type: OrganizationType.UNIVERSITY,
        city: 'Austin',
        crossOrgSearchAuthorized: false,
      });
    expect(orgRes.status).toBe(201);
    const orgId = orgRes.body.organization.id as string;

    // 2. Register owner & finder inside the test organization
    const ownerRes = await request(app).post('/api/auth/register').send({
      email: 'owner@uni.edu',
      password: 'password123',
      name: 'Owner Student',
      role: UserRole.USER,
      organizationId: orgId,
    });
    expect(ownerRes.status).toBe(201);
    const ownerToken = ownerRes.body.token as string;

    const finderRes = await request(app).post('/api/auth/register').send({
      email: 'finder@uni.edu',
      password: 'password123',
      name: 'Finder Student',
      role: UserRole.FINDER,
      organizationId: orgId,
    });
    expect(finderRes.status).toBe(201);
    const finderToken = finderRes.body.token as string;

    // 3. Owner reports lost black HP laptop (when 0 found items exist yet -> safe zero-candidate handling)
    const lostRes = await request(app)
      .post('/api/lost-items')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        itemName: 'Black HP Pavilion Laptop',
        category: ItemCategory.ELECTRONICS,
        brand: 'HP',
        color: 'Black',
        description: 'Matte black 15 inch HP laptop left in the University Library reading hall.',
        dateLost: '2026-12-09',
        approximateTime: '14:15',
        location: 'University Library (2nd Floor Reading Hall)',
        organizationId: orgId,
        privateIdentifyingCharacteristics: 'Silver circular robotics sticker on bottom-left corner, USB-C scuff',
      });
    expect(lostRes.status).toBe(201);
    expect(lostRes.body.matchesFound).toBe(0);

    // 4. Finder reports found black HP laptop at University Canteen -> triggers matching
    const foundRes = await request(app)
      .post('/api/found-items')
      .set('Authorization', `Bearer ${finderToken}`)
      .send({
        itemName: 'Matte Black HP Laptop',
        category: ItemCategory.ELECTRONICS,
        brand: 'HP',
        color: 'Black',
        publicDescription: 'Black HP 15 inch laptop found at University Canteen Counter 3.',
        foundLocation: 'University Canteen (Main Counter)',
        dateFound: '2026-12-09',
        approximateTime: '15:05',
        organizationId: orgId,
        custodyLocation: 'Central Security Desk — Student Hub',
        privateDistinguishingCharacteristics: 'Silver circular robotics sticker near bottom-left, small USB-C scuff',
      });
    expect(foundRes.status).toBe(201);
    expect(foundRes.body.matchesFound).toBeGreaterThanOrEqual(1);

    // 5. Verify owner cannot see finder's private distinguishing details in matches API
    const matchesRes = await request(app)
      .get('/api/matches')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(matchesRes.status).toBe(200);
    const match = matchesRes.body.matches[0];
    expect(match.weightedScore).toBeGreaterThanOrEqual(70);
    expect(match.foundItem.privateDistinguishingCharacteristics).toBeUndefined();

    // 6. Request ownership verification & check reference answers are NEVER exposed
    const verReq = await request(app)
      .post('/api/verifications/request')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ matchCandidateId: match.id });
    expect(verReq.status).toBe(201);
    const sessionId = verReq.body.session.id as string;
    expect((verReq.body.session as Record<string, unknown>).referenceAnswers).toBeUndefined();

    // 7. Claimant submits answers
    const subRes = await request(app)
      .post(`/api/verifications/${sessionId}/submit`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        answers: {
          q1: 'Silver circular robotics sticker on bottom-left corner',
          q2: 'HP Pavilion 15 series',
          q3: 'Small scuff near the left USB-C port',
        },
      });
    expect(subRes.status).toBe(200);
    expect(subRes.body.session.status).toBe(VerificationState.RECOMMENDED_FOR_REVIEW);

    // 8. Claimant CANNOT self-approve (RBAC 403)
    const selfApprove = await request(app)
      .post(`/api/verifications/${sessionId}/review`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ decision: VerificationState.APPROVED, reviewNotes: 'Self approving' });
    expect(selfApprove.status).toBe(403);

    // 9. Admin approves -> schedules handover -> confirms recovery
    const approveRes = await request(app)
      .post(`/api/verifications/${sessionId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: VerificationState.APPROVED, reviewNotes: 'Matches confirmed.' });
    expect(approveRes.status).toBe(200);

    const recList = await request(app)
      .get('/api/recoveries')
      .set('Authorization', `Bearer ${adminToken}`);
    const recId = recList.body.requests[0].id as string;

    const schedRes = await request(app)
      .post(`/api/recoveries/${recId}/schedule-handover`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        handoverLocation: 'Central Security Desk — Student Hub',
        handoverScheduledAt: '2026-12-10 16:00',
      });
    expect(schedRes.status).toBe(200);
    expect(schedRes.body.recoveryRequest.handoverCode).toMatch(/^PIN-\d{6}$/);

    const confirmRes = await request(app)
      .post(`/api/recoveries/${recId}/confirm`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'Handed back to owner.' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.recoveryRecord.investigationId).toBeDefined();

    // 10. Subsequent investigations keep unique IDs
    const invListRes = await request(app)
      .get('/api/investigations')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invListRes.status).toBe(200);
    const ids = (invListRes.body.investigations as Array<{ id: string }>).map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('normalizes Vercel rewrite paths, executes the serverless handler, and syncs across instances', async () => {
    const { default: vercelHandler, normalizeVercelRequestUrl } = await import('../../api/index.ts');

    expect(normalizeVercelRequestUrl('/api/index?__vpath=auth/login')).toBe('/api/auth/login');
    expect(normalizeVercelRequestUrl('/api/index?__vpath=community/lost-feed&category=Electronics')).toBe(
      '/api/community/lost-feed?category=Electronics'
    );
    expect(normalizeVercelRequestUrl('/api/index?__vpath=__health')).toBe('/health');
    expect(normalizeVercelRequestUrl('/api/health')).toBe('/api/health');

    const server = await import('http').then((http) =>
      http.createServer((req, res) => {
        void vercelHandler(req, res);
      })
    );

    const resHealth = await request(server).get('/api/index?__vpath=health');
    expect(resHealth.status).toBe(200);
    expect(resHealth.body.status).toBe('ok');

    const resTopHealth = await request(server).get('/api/index?__vpath=__health');
    expect(resTopHealth.status).toBe(200);
    expect(resTopHealth.body.service).toBe('findly-ai');

    // Simulate another serverless instance adding an organization directly in Supabase
    const remoteRows = new Map<string, Map<string, Record<string, unknown>>>();
    const adapter: FirestoreClientAdapter = {
      async probe() {},
      async loadCollection<T extends { id: string }>(col: string): Promise<T[]> {
        return Array.from(remoteRows.get(col)?.values() || []) as T[];
      },
      async commitChanges(ops) {
        for (const op of ops) {
          let col = remoteRows.get(op.collectionName);
          if (!col) {
            col = new Map();
            remoteRows.set(op.collectionName, col);
          }
          if (op.type === 'set') col.set(op.id, { ...op.data });
          else col.delete(op.id);
        }
      },
    };
    await store.init(adapter, 'supabase');
    remoteRows.set(
      'organizations',
      new Map([
        [
          'ORG-REMOTE-1',
          {
            id: 'ORG-REMOTE-1',
            name: 'Remote Campus',
            type: OrganizationType.UNIVERSITY,
            city: 'Austin',
            crossOrgSearchAuthorized: false,
            authorizedPartnerOrgIds: [],
            locations: [],
            createdAt: new Date().toISOString(),
          },
        ],
      ])
    );

    expect(store.snapshot().organizations).toHaveLength(0);
    await store.syncFromPersistentStore();
    expect(store.snapshot().organizations.some((o) => o.id === 'ORG-REMOTE-1')).toBe(true);

    // Ensure invalid URL in FIRESTORE_PROJECT_ID does not override valid GOOGLE_CLOUD_PROJECT
    const prevFsId = process.env.FIRESTORE_PROJECT_ID;
    const prevGcpId = process.env.GOOGLE_CLOUD_PROJECT;
    process.env.FIRESTORE_PROJECT_ID = 'https://rhhkzgtkgedoolmbfwye.supabase.co';
    process.env.GOOGLE_CLOUD_PROJECT = 'valid-gcp-project-123';
    try {
      expect(getServerConfig().firestoreProjectId).toBe('valid-gcp-project-123');
    } finally {
      if (prevFsId === undefined) delete process.env.FIRESTORE_PROJECT_ID;
      else process.env.FIRESTORE_PROJECT_ID = prevFsId;
      if (prevGcpId === undefined) delete process.env.GOOGLE_CLOUD_PROJECT;
      else process.env.GOOGLE_CLOUD_PROJECT = prevGcpId;
    }
  });
});
