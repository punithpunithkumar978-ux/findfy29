import crypto from 'crypto';
import path from 'path';
import express, { Response } from 'express';
import { z } from 'zod';
import {
  InvestigationStatus,
  Organization,
  RecoveryRecord,
  RecoveryStage,
  RecoveryWorkflowStatus,
  SafeUser,
  UserRole,
  VerificationState,
} from '../../src/types/domain.ts';
import {
  orchestrateFoundReport,
  orchestrateLostReport,
  startVerificationSession,
  submitClaimantVerificationAnswers,
} from '../agents/orchestrator.ts';
import { getServerConfig } from '../config/env.ts';
import {
  buildCommunityFeedIndex,
  hashPasswordSync,
  sanitizeFoundItem,
  sanitizeLostItem,
  store,
  toCommunityFoundFeedItem,
  toCommunityLostFeedItem,
  toSafeUser,
  verifyPasswordSync,
} from '../db/store.ts';
import {
  AuthenticatedRequest,
  canAccessOrganization,
  optionalAuth,
  requireAuth,
  requireRole,
  signAuthToken,
} from '../middleware/auth.ts';
import { computeDashboardAnalytics } from '../services/analyticsService.ts';
import { analyzePreviewImagesWithGemini, isGeminiConfigured } from '../services/geminiService.ts';
import { realtimeBus } from '../services/realtimeBus.ts';
import {
  approveRecoverySession,
  canUserAccessRoom,
  computeUserDashboardSummary,
  confirmHandoverForParty,
  handleVideoSignal,
  markRoomMessagesRead,
  proposeCollectionArrangement,
  respondToCollectionArrangement,
  reviewRoomEvidence,
  runAssistantGuidance,
  sendRoomMessage,
  submitFoundResponseAndOrchestrate,
  submitRoomEvidence,
  submitRoomFeedback,
  uploadRoomAttachment,
} from '../services/recoveryRoomService.ts';
import {
  resolveSafeRoomAttachmentFile,
  resolveSafeUploadedFile,
  saveValidatedImageUpload,
} from '../services/uploadService.ts';
import {
  AddOrgMemberSchema,
  AdminVerificationDecisionSchema,
  ApproveRecoverySessionSchema,
  AssistantActionSchema,
  BootstrapAdminSchema,
  ConfirmHandoverPartySchema,
  ConfirmRecoverySchema,
  CreateFoundItemSchema,
  CreateFoundResponseSchema,
  CreateLostItemSchema,
  CreateOrganizationSchema,
  FlagSuspiciousSchema,
  ForgotPasswordSchema,
  LoginSchema,
  PaginationSchema,
  ProposeCollectionSchema,
  RegisterSchema,
  RequestVerificationSchema,
  ResetPasswordSchema,
  RespondCollectionSchema,
  ReviewEvidenceSchema,
  ScheduleHandoverSchema,
  SendRecoveryMessageSchema,
  SubmitRecoveryFeedbackSchema,
  SubmitVerificationAnswersSchema,
  SubmitVerificationEvidenceSchema,
  TypingSignalSchema,
  UpdateOrganizationSchema,
  UpdateProfileSchema,
  UploadImageSchema,
  UploadRecoveryAttachmentSchema,
  VerifyEmailSchema,
  VideoSignalSchema,
  VisionPreviewSchema,
} from '../validators/schemas.ts';

function validateBody<T>(schema: z.ZodType<T>, body: unknown, res: Response): T | null {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Validation failed',
      details: parsed.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    });
    return null;
  }
  return parsed.data;
}

async function logAudit(params: {
  actor: SafeUser;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
}): Promise<void> {
  await store.runTransaction((db) => {
    db.auditLogs.unshift({
      id: `AUD-${crypto.randomUUID().slice(0, 10)}`,
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      organizationId: params.actor.organizationId,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      details: params.details,
      createdAt: new Date().toISOString(),
    });
    if (db.auditLogs.length > 500) db.auditLogs.length = 500;
  });
}

function paginate<T>(items: T[], page: number, limit: number) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    pagination: { page: safePage, limit, total, totalPages },
  };
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'findly-ai',
      geminiConfigured: isGeminiConfigured(),
      storageMode: store.getStorageMode(),
      timestamp: new Date().toISOString(),
    });
  });

  // ---------------- AUTHENTICATION ----------------
  router.get('/auth/bootstrap-status', (_req, res) => {
    const hasPlatformAdmin = store
      .snapshot()
      .users.some((u) => u.role === UserRole.PLATFORM_ADMIN);
    res.json({ needsAdminBootstrap: !hasPlatformAdmin });
  });

  router.post('/auth/bootstrap-admin', async (req, res) => {
    const data = validateBody(BootstrapAdminSchema, req.body, res);
    if (!data) return;

    const hasPlatformAdmin = store
      .snapshot()
      .users.some((u) => u.role === UserRole.PLATFORM_ADMIN);
    if (hasPlatformAdmin) {
      res.status(409).json({ error: 'Platform administrator has already been claimed.' });
      return;
    }

    const emailLower = data.email.toLowerCase();
    if (store.snapshot().users.some((u) => u.email.toLowerCase() === emailLower)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const { hash, salt } = hashPasswordSync(data.password);
    const defaultOrgId = store.snapshot().organizations[0]?.id || null;
    const newUserId = `USR-${crypto.randomUUID().slice(0, 10)}`;

    const safeUser = await store.runTransaction((db) => {
      const user = {
        id: newUserId,
        email: emailLower,
        name: data.name,
        role: UserRole.PLATFORM_ADMIN,
        organizationId: defaultOrgId,
        phone: null,
        userType: 'Organization' as const,
        profileImageUrl: null,
        emailVerified: true,
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: new Date().toISOString(),
      };
      db.users.push(user);
      if (defaultOrgId) {
        db.organizationMembers.push({
          id: `MEM-${crypto.randomUUID().slice(0, 10)}`,
          organizationId: defaultOrgId,
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          role: user.role,
          joinedAt: user.createdAt,
        });
      }
      return toSafeUser(user);
    });

    await logAudit({
      actor: safeUser,
      action: 'BOOTSTRAP_PLATFORM_ADMIN',
      targetType: 'User',
      targetId: safeUser.id,
      details: `First-run platform admin claimed by ${safeUser.email}`,
    });

    const token = signAuthToken(safeUser.id);
    res.status(201).json({ token, user: safeUser });
  });

  router.post('/auth/register', async (req, res) => {
    const data = validateBody(RegisterSchema, req.body, res);
    if (!data) return;

    const emailLower = data.email.toLowerCase();
    const snap = store.snapshot();
    if (snap.users.some((u) => u.email.toLowerCase() === emailLower)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const orgId = data.organizationId || snap.organizations[0]?.id || null;
    if (orgId && !snap.organizations.some((o) => o.id === orgId)) {
      res.status(400).json({ error: 'Selected organization does not exist.' });
      return;
    }

    const { hash, salt } = hashPasswordSync(data.password);
    const newUserId = `USR-${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();
    const rawVerifyCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const verifyHash = crypto.createHash('sha256').update(rawVerifyCode).digest('hex');

    const safeUser = await store.runTransaction((db) => {
      const user = {
        id: newUserId,
        email: emailLower,
        name: data.name,
        role: data.role, // Strictly USER or FINDER via RegisterSchema
        organizationId: orgId,
        phone: data.phone || null,
        userType: data.userType || 'Individual',
        profileImageUrl: data.profileImageUrl || null,
        emailVerified: false,
        emailVerificationTokenHash: verifyHash,
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: now,
      };
      db.users.push(user);
      if (orgId) {
        db.organizationMembers.push({
          id: `MEM-${crypto.randomUUID().slice(0, 10)}`,
          organizationId: orgId,
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          role: user.role,
          joinedAt: now,
        });
      }
      return toSafeUser(user);
    });

    const token = signAuthToken(safeUser.id);
    const includeCodePreview = getServerConfig().nodeEnv !== 'production';
    res.status(201).json({
      token,
      user: safeUser,
      emailVerificationRequired: true,
      ...(includeCodePreview ? { verificationCodePreview: rawVerifyCode } : {}),
    });
  });

  router.post('/auth/login', (req, res) => {
    const data = validateBody(LoginSchema, req.body, res);
    if (!data) return;

    const emailLower = data.email.toLowerCase();
    const user = store.snapshot().users.find((u) => u.email.toLowerCase() === emailLower);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!verifyPasswordSync(data.password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signAuthToken(user.id);
    res.json({ token, user: toSafeUser(user) });
  });

  router.post('/auth/verify-email', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(VerifyEmailSchema, req.body, res);
    if (!data) return;

    const authUser = req.authUser!;
    const suppliedHash = crypto.createHash('sha256').update(data.verificationToken.trim()).digest('hex');

    const updated = await store.runTransaction((db) => {
      const u = db.users.find((x) => x.id === authUser.id);
      if (!u) return null;
      if (u.emailVerified) return toSafeUser(u);
      if (!u.emailVerificationTokenHash) return 'NO_TOKEN' as const;
      const a = Buffer.from(suppliedHash, 'utf-8');
      const b = Buffer.from(u.emailVerificationTokenHash, 'utf-8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return 'INVALID' as const;
      }
      u.emailVerified = true;
      u.emailVerificationTokenHash = null;
      return toSafeUser(u);
    });

    if (!updated) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (updated === 'NO_TOKEN' || updated === 'INVALID') {
      res.status(400).json({ error: 'Invalid email verification code.' });
      return;
    }

    res.json({ ok: true, user: updated });
  });

  router.post('/auth/resend-verification', requireAuth, async (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const rawVerifyCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const verifyHash = crypto.createHash('sha256').update(rawVerifyCode).digest('hex');

    await store.runTransaction((db) => {
      const u = db.users.find((x) => x.id === authUser.id);
      if (u && !u.emailVerified) {
        u.emailVerificationTokenHash = verifyHash;
      }
    });

    const includeCodePreview = getServerConfig().nodeEnv !== 'production';
    res.json({
      ok: true,
      ...(includeCodePreview ? { verificationCodePreview: rawVerifyCode } : {}),
      message: 'New verification code issued for your account.',
    });
  });

  router.post('/auth/forgot-password', async (req, res) => {
    const data = validateBody(ForgotPasswordSchema, req.body, res);
    if (!data) return;

    const emailLower = data.email.toLowerCase();
    const rawResetToken = crypto.randomBytes(6).toString('hex').toUpperCase();
    const tokenHash = crypto.createHash('sha256').update(rawResetToken).digest('hex');
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    let foundUser = false;
    await store.runTransaction((db) => {
      const u = db.users.find((x) => x.email.toLowerCase() === emailLower);
      if (u) {
        foundUser = true;
        u.passwordResetTokenHash = tokenHash;
        u.passwordResetExpiresAt = expiresAt;
      }
    });

    const includeCodePreview = getServerConfig().nodeEnv !== 'production';
    res.json({
      ok: true,
      message: 'If an account matches that email, a password reset code has been issued.',
      ...(includeCodePreview && foundUser ? { resetCodePreview: rawResetToken } : {}),
    });
  });

  router.post('/auth/reset-password', async (req, res) => {
    const data = validateBody(ResetPasswordSchema, req.body, res);
    if (!data) return;

    const emailLower = data.email.toLowerCase();
    const suppliedHash = crypto.createHash('sha256').update(data.resetToken.trim()).digest('hex');
    const nowIso = new Date().toISOString();

    const result = await store.runTransaction((db) => {
      const u = db.users.find((x) => x.email.toLowerCase() === emailLower);
      if (!u || !u.passwordResetTokenHash || !u.passwordResetExpiresAt) {
        return 'INVALID' as const;
      }
      if (u.passwordResetExpiresAt < nowIso) {
        return 'EXPIRED' as const;
      }
      const a = Buffer.from(suppliedHash, 'utf-8');
      const b = Buffer.from(u.passwordResetTokenHash, 'utf-8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return 'INVALID' as const;
      }
      const { hash, salt } = hashPasswordSync(data.newPassword);
      u.passwordHash = hash;
      u.passwordSalt = salt;
      u.passwordResetTokenHash = null;
      u.passwordResetExpiresAt = null;
      return toSafeUser(u);
    });

    if (result === 'EXPIRED') {
      res.status(400).json({ error: 'Reset code has expired. Request a new one.' });
      return;
    }
    if (result === 'INVALID') {
      res.status(400).json({ error: 'Invalid email or password reset code.' });
      return;
    }

    res.json({ ok: true, message: 'Password updated cleanly. You may now sign in.' });
  });

  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // ---------------- USER PROFILE & OWN ACTIVITY ----------------
  router.get('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  router.patch('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(UpdateProfileSchema, req.body, res);
    if (!data) return;

    const authUser = req.authUser!;
    if (data.organizationId) {
      const exists = store.snapshot().organizations.some((o) => o.id === data.organizationId);
      if (!exists) {
        res.status(400).json({ error: 'Selected organization does not exist.' });
        return;
      }
    }

    const updated = await store.runTransaction((db) => {
      const u = db.users.find((x) => x.id === authUser.id);
      if (!u) return null;
      if (typeof data.name === 'string') u.name = data.name;
      if (data.phone !== undefined) u.phone = data.phone;
      if (data.userType) u.userType = data.userType;
      if (data.organizationId !== undefined) u.organizationId = data.organizationId;
      if (data.profileImageUrl !== undefined) u.profileImageUrl = data.profileImageUrl;
      return toSafeUser(u);
    });

    if (!updated) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }

    await logAudit({
      actor: updated,
      action: 'UPDATE_PROFILE',
      targetType: 'User',
      targetId: updated.id,
      details: `Updated profile details (${updated.userType})`,
    });

    res.json({ user: updated });
  });

  router.get('/profile/activity', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const db = store.snapshot();

    const lostReports = db.lostItems
      .filter((l) => l.reporterId === user.id)
      .map((l) => sanitizeLostItem(l, user));
    const foundResponses = db.foundResponses.filter((r) => r.finderId === user.id);
    const recoverySessions = db.recoveryRooms.filter(
      (r) => r.ownerUserId === user.id || r.finderUserId === user.id
    );
    const notifications = db.notifications.filter((n) => n.userId === user.id);
    const roomById = new Map(db.recoveryRooms.map((rm) => [rm.id, rm]));
    const recoveryHistory = db.recoveryRecords.filter((rec) => {
      const room = rec.recoveryRoomId ? roomById.get(rec.recoveryRoomId) : undefined;
      return rec.ownerUserId === user.id || room?.finderUserId === user.id;
    });
    const feedback = db.feedback.filter((f) => f.authorUserId === user.id);

    res.json({
      lostReports,
      foundResponses,
      recoverySessions,
      notifications,
      recoveryHistory,
      feedback,
    });
  });

  // ---------------- SECURE FILE UPLOADS ----------------
  router.post('/uploads', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(UploadImageSchema, req.body, res);
    if (!data) return;

    try {
      const saved = saveValidatedImageUpload(data);
      const user = req.authUser!;
      await store.runTransaction((db) => {
        db.itemImages.push({
          id: saved.id,
          itemId: 'pending',
          itemType: 'lost',
          url: saved.url,
          mimeType: saved.mimeType,
          sizeBytes: saved.sizeBytes,
          sha256: saved.sha256,
          uploadedBy: user.id,
          createdAt: new Date().toISOString(),
        });
      });
      res.status(201).json(saved);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Upload rejected.' });
    }
  });

  router.get('/uploads/:filename', optionalAuth, (req: AuthenticatedRequest, res) => {
    const file = resolveSafeUploadedFile(req.params.filename);
    if (!file) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }

    const db = store.snapshot();
    const fileUrl = `/api/uploads/${path.basename(file.path)}`;
    const linkedLost = db.lostItems.find((l) => l.privateImageUrls?.includes(fileUrl));
    const requiresAuth = file.isPrivate || Boolean(linkedLost);

    if (requiresAuth) {
      const viewer = req.authUser;
      if (!viewer) {
        res.status(401).json({ error: 'Authentication required for private proof images.' });
        return;
      }
      const imageRecord = db.itemImages.find((img) => img.url === fileUrl);
      const isAllowed =
        viewer.role === UserRole.PLATFORM_ADMIN ||
        imageRecord?.uploadedBy === viewer.id ||
        Boolean(
          linkedLost &&
            (linkedLost.reporterId === viewer.id ||
              (viewer.role === UserRole.ORG_ADMIN &&
                Boolean(linkedLost.organizationId) &&
                viewer.organizationId === linkedLost.organizationId))
        );

      if (!isAllowed) {
        res.status(403).json({
          error: 'Forbidden: private proof images are restricted to the owner and authorized reviewers.',
        });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store');
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', file.mimeType);
    res.sendFile(file.path);
  });

  // ---------------- AI VISION PRE-PUBLISH AUTOFILL ----------------
  router.post('/vision/analyze-preview', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(VisionPreviewSchema, req.body, res);
    if (!data) return;

    try {
      const analysis = await analyzePreviewImagesWithGemini({
        imageUrls: data.imageUrls,
        hintName: data.hintName,
        category: data.category,
        notes: data.notes,
      });
      res.json({ analysis });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to analyze item photos.',
      });
    }
  });

  // ---------------- ORGANIZATIONS ----------------
  router.get('/organizations', (_req, res) => {
    res.json({ organizations: store.snapshot().organizations });
  });

  router.post(
    '/organizations',
    requireAuth,
    requireRole(UserRole.PLATFORM_ADMIN),
    async (req: AuthenticatedRequest, res) => {
      const data = validateBody(CreateOrganizationSchema, req.body, res);
      if (!data) return;

      const org: Organization = {
        id: `org-${crypto.randomUUID().slice(0, 8)}`,
        name: data.name,
        type: data.type,
        city: data.city,
        crossOrgSearchAuthorized: data.crossOrgSearchAuthorized,
        authorizedPartnerOrgIds: [],
        locations: [],
        createdAt: new Date().toISOString(),
      };

      await store.runTransaction((db) => {
        db.organizations.push(org);
      });

      await logAudit({
        actor: req.authUser!,
        action: 'CREATE_ORGANIZATION',
        targetType: 'Organization',
        targetId: org.id,
        details: `Created organization ${org.name} (${org.type})`,
      });

      res.status(201).json({ organization: org });
    }
  );

  router.patch(
    '/organizations/:id',
    requireAuth,
    requireRole(UserRole.ORG_ADMIN, UserRole.PLATFORM_ADMIN),
    async (req: AuthenticatedRequest, res) => {
      const data = validateBody(UpdateOrganizationSchema, req.body, res);
      if (!data) return;

      const orgId = String(req.params.id);
      if (!canAccessOrganization(req.authUser!, orgId)) {
        res.status(403).json({ error: 'Forbidden for this organization.' });
        return;
      }

      const updated = await store.runTransaction((db) => {
        const org = db.organizations.find((o) => o.id === orgId);
        if (!org) return null;
        if (typeof data.crossOrgSearchAuthorized === 'boolean') {
          org.crossOrgSearchAuthorized = data.crossOrgSearchAuthorized;
        }
        if (data.authorizedPartnerOrgIds) {
          org.authorizedPartnerOrgIds = data.authorizedPartnerOrgIds;
        }
        return org;
      });

      if (!updated) {
        res.status(404).json({ error: 'Organization not found.' });
        return;
      }

      await logAudit({
        actor: req.authUser!,
        action: 'UPDATE_ORGANIZATION_POLICY',
        targetType: 'Organization',
        targetId: updated.id,
        details: `Cross-org search: ${updated.crossOrgSearchAuthorized}`,
      });

      res.json({ organization: updated });
    }
  );

  router.get(
    '/organizations/:id/members',
    requireAuth,
    requireRole(UserRole.ORG_ADMIN, UserRole.PLATFORM_ADMIN),
    (req: AuthenticatedRequest, res) => {
      const orgId = String(req.params.id);
      if (!canAccessOrganization(req.authUser!, orgId)) {
        res.status(403).json({ error: 'Forbidden for this organization.' });
        return;
      }
      const members = store.snapshot().organizationMembers.filter((m) => m.organizationId === orgId);
      res.json({ members });
    }
  );

  router.post(
    '/organizations/:id/members',
    requireAuth,
    requireRole(UserRole.ORG_ADMIN, UserRole.PLATFORM_ADMIN),
    async (req: AuthenticatedRequest, res) => {
      const data = validateBody(AddOrgMemberSchema, req.body, res);
      if (!data) return;

      const orgId = String(req.params.id);
      if (!canAccessOrganization(req.authUser!, orgId)) {
        res.status(403).json({ error: 'Forbidden for this organization.' });
        return;
      }

      const snap = store.snapshot();
      const targetUser = snap.users.find((u) => u.email.toLowerCase() === data.email.toLowerCase());
      if (!targetUser) {
        res.status(404).json({ error: 'User with that email was not found.' });
        return;
      }

      const member = await store.runTransaction((db) => {
        const u = db.users.find((x) => x.id === targetUser.id)!;
        if (u.role !== UserRole.PLATFORM_ADMIN) {
          u.role = data.role;
        }
        u.organizationId = orgId;
        const existingMem = db.organizationMembers.find(
          (m) => m.organizationId === orgId && m.userId === u.id
        );
        if (existingMem) {
          existingMem.role = data.role;
          return existingMem;
        }
        const created = {
          id: `MEM-${crypto.randomUUID().slice(0, 10)}`,
          organizationId: orgId,
          userId: u.id,
          userName: u.name,
          userEmail: u.email,
          role: data.role,
          joinedAt: new Date().toISOString(),
        };
        db.organizationMembers.push(created);
        return created;
      });

      await logAudit({
        actor: req.authUser!,
        action: 'ASSIGN_ORG_MEMBER',
        targetType: 'OrganizationMember',
        targetId: member.id,
        details: `Assigned ${member.userEmail} as ${member.role}`,
      });

      res.status(201).json({ member });
    }
  );

  // ---------------- LOST ITEMS ----------------
  router.get('/lost-items', requireAuth, (req: AuthenticatedRequest, res) => {
    const q = validateBody(PaginationSchema, req.query, res);
    if (!q) return;

    const viewer = req.authUser!;
    const snap = store.snapshot();
    let items = snap.lostItems.filter((item) =>
      viewer.role === UserRole.PLATFORM_ADMIN ||
      item.reporterId === viewer.id ||
      canAccessOrganization(viewer, item.organizationId)
    );

    if (q.organizationId) items = items.filter((i) => i.organizationId === q.organizationId);
    if (q.category) items = items.filter((i) => i.category === q.category);
    if (q.search) {
      const s = q.search.toLowerCase();
      items = items.filter(
        (i) =>
          i.itemName.toLowerCase().includes(s) ||
          i.description.toLowerCase().includes(s) ||
          i.location.toLowerCase().includes(s)
      );
    }

    const paged = paginate(items, q.page, q.limit);
    res.json({
      items: paged.items.map((item) => sanitizeLostItem(item, viewer)),
      pagination: paged.pagination,
    });
  });

  router.post('/lost-items', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(CreateLostItemSchema, req.body, res);
    if (!data) return;

    const user = req.authUser!;
    const snap = store.snapshot();
    const resolvedOrgId = data.organizationId ?? user.organizationId ?? null;
    const org = resolvedOrgId
      ? snap.organizations.find((o) => o.id === resolvedOrgId)
      : null;
    if (resolvedOrgId && !org) {
      res.status(400).json({ error: 'Organization does not exist.' });
      return;
    }

    const now = new Date().toISOString();
    const id = `LOST-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    await store.runTransaction((db) => {
      db.lostItems.unshift({
        id,
        reporterId: user.id,
        reporterName: user.name,
        organizationId: org?.id || '',
        organizationName: org?.name || 'Independent Community',
        itemName: data.itemName,
        category: data.category,
        brand: data.brand || 'Unknown',
        model: data.model || undefined,
        color: data.color,
        shape: data.shape,
        distinguishingFeatures: data.distinguishingFeatures,
        additionalInfo: data.additionalInfo || undefined,
        description: data.description,
        dateLost: data.dateLost,
        approximateTime: data.approximateTime,
        location: data.location,
        coordinates: data.coordinates || null,
        imageUrls: data.imageUrls,
        privateImageUrls: data.privateImageUrls,
        visionAnalysis: null,
        status: 'Active',
        privateIdentifyingCharacteristics: data.privateIdentifyingCharacteristics,
        createdAt: now,
        updatedAt: now,
      });
      const allUrls = new Set([...data.imageUrls, ...data.privateImageUrls]);
      for (const img of db.itemImages) {
        if (allUrls.has(img.url)) {
          img.itemId = id;
          img.itemType = 'lost';
        }
      }
    });

    const orchestration = await orchestrateLostReport(id);
    const saved = store.snapshot().lostItems.find((i) => i.id === id)!;

    await logAudit({
      actor: user,
      action: 'CREATE_LOST_ITEM',
      targetType: 'LostItem',
      targetId: id,
      details: `Reported lost ${data.itemName} at ${data.location}`,
    });

    res.status(201).json({
      item: sanitizeLostItem(saved, user),
      matchesFound: orchestration.matches.length,
      investigations: orchestration.investigations,
    });
  });

  // ---------------- FOUND ITEMS ----------------
  router.get('/found-items', requireAuth, (req: AuthenticatedRequest, res) => {
    const q = validateBody(PaginationSchema, req.query, res);
    if (!q) return;

    const viewer = req.authUser!;
    const snap = store.snapshot();
    let items = snap.foundItems.filter((item) =>
      viewer.role === UserRole.PLATFORM_ADMIN ||
      item.finderId === viewer.id ||
      canAccessOrganization(viewer, item.organizationId)
    );

    if (q.organizationId) items = items.filter((i) => i.organizationId === q.organizationId);
    if (q.category) items = items.filter((i) => i.category === q.category);
    if (q.search) {
      const s = q.search.toLowerCase();
      items = items.filter(
        (i) =>
          i.itemName.toLowerCase().includes(s) ||
          i.publicDescription.toLowerCase().includes(s) ||
          i.foundLocation.toLowerCase().includes(s)
      );
    }

    const paged = paginate(items, q.page, q.limit);
    res.json({
      items: paged.items.map((item) => sanitizeFoundItem(item, viewer)),
      pagination: paged.pagination,
    });
  });

  router.post('/found-items', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(CreateFoundItemSchema, req.body, res);
    if (!data) return;

    const user = req.authUser!;
    const snap = store.snapshot();
    const resolvedOrgId = data.organizationId ?? user.organizationId ?? null;
    const org = resolvedOrgId
      ? snap.organizations.find((o) => o.id === resolvedOrgId)
      : null;
    if (resolvedOrgId && !org) {
      res.status(400).json({ error: 'Organization does not exist.' });
      return;
    }

    const now = new Date().toISOString();
    const id = `FOUND-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    await store.runTransaction((db) => {
      db.foundItems.unshift({
        id,
        finderId: user.id,
        organizationId: org?.id || '',
        organizationName: org?.name || 'Independent Community',
        itemName: data.itemName,
        category: data.category,
        brand: data.brand || 'Unknown',
        color: data.color,
        shape: data.shape,
        publicDescription: data.publicDescription,
        foundLocation: data.foundLocation,
        dateFound: data.dateFound,
        approximateTime: data.approximateTime,
        coordinates: data.coordinates || null,
        imageUrls: data.imageUrls,
        custodyLocation: data.custodyLocation,
        visionAnalysis: null,
        status: 'Available',
        privateDistinguishingCharacteristics: data.privateDistinguishingCharacteristics,
        createdAt: now,
        updatedAt: now,
      });
      const allUrls = new Set(data.imageUrls);
      for (const img of db.itemImages) {
        if (allUrls.has(img.url)) {
          img.itemId = id;
          img.itemType = 'found';
        }
      }
    });

    const orchestration = await orchestrateFoundReport(id);
    const saved = store.snapshot().foundItems.find((i) => i.id === id)!;

    await logAudit({
      actor: user,
      action: 'CREATE_FOUND_ITEM',
      targetType: 'FoundItem',
      targetId: id,
      details: `Reported found ${data.itemName} at ${data.foundLocation}`,
    });

    res.status(201).json({
      item: sanitizeFoundItem(saved, user),
      matchesFound: orchestration.matches.length,
      investigations: orchestration.investigations,
    });
  });

  // ---------------- MATCHES & INVESTIGATIONS ----------------
  router.get('/matches', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.authUser!;
    const snap = store.snapshot();
    const lostById = new Map(snap.lostItems.map((l) => [l.id, l]));
    const foundById = new Map(snap.foundItems.map((f) => [f.id, f]));
    const invByMatchId = new Map(snap.investigations.map((i) => [i.matchCandidateId, i]));

    const matches = snap.matchCandidates.filter((m) => {
      if (viewer.role === UserRole.PLATFORM_ADMIN) return true;
      const lost = lostById.get(m.lostItemId);
      const found = foundById.get(m.foundItemId);
      if (lost?.reporterId === viewer.id || found?.finderId === viewer.id) return true;
      return canAccessOrganization(viewer, m.organizationId);
    });

    const enriched = matches.map((m) => {
      const lost = lostById.get(m.lostItemId);
      const found = foundById.get(m.foundItemId);
      const inv = invByMatchId.get(m.id);
      return {
        ...m,
        investigationId: inv?.id || null,
        investigationStatus: inv?.status || null,
        lostItem: lost ? sanitizeLostItem(lost, viewer) : null,
        foundItem: found ? sanitizeFoundItem(found, viewer) : null,
      };
    });

    res.json({ matches: enriched });
  });

  router.post('/matches/:id/reject', requireAuth, async (req: AuthenticatedRequest, res) => {
    const viewer = req.authUser!;
    const matchId = String(req.params.id);

    const updated = await store.runTransaction((db) => {
      const m = db.matchCandidates.find((x) => x.id === matchId);
      if (!m) return null;
      const lost = db.lostItems.find((l) => l.id === m.lostItemId);
      const allowed =
        viewer.role === UserRole.PLATFORM_ADMIN ||
        (viewer.role === UserRole.ORG_ADMIN && Boolean(m.organizationId) && viewer.organizationId === m.organizationId) ||
        lost?.reporterId === viewer.id;
      if (!allowed) return 'FORBIDDEN' as const;

      m.status = 'Rejected';
      const inv = db.investigations.find((i) => i.matchCandidateId === m.id);
      if (inv) {
        inv.status = InvestigationStatus.CLOSED;
        inv.updatedAt = new Date().toISOString();
      }
      return m;
    });

    if (updated === null) {
      res.status(404).json({ error: 'Match candidate not found.' });
      return;
    }
    if (updated === 'FORBIDDEN') {
      res.status(403).json({ error: 'Forbidden: cannot reject this match.' });
      return;
    }

    res.json({ match: updated });
  });

  router.post('/matches/:id/flag', requireAuth, async (req: AuthenticatedRequest, res) => {
    const viewer = req.authUser!;
    const matchId = String(req.params.id);

    const updated = await store.runTransaction((db) => {
      const m = db.matchCandidates.find((x) => x.id === matchId);
      if (!m) return null;
      const lost = db.lostItems.find((l) => l.id === m.lostItemId);
      const found = db.foundItems.find((f) => f.id === m.foundItemId);
      const allowed =
        viewer.role === UserRole.PLATFORM_ADMIN ||
        lost?.reporterId === viewer.id ||
        found?.finderId === viewer.id ||
        canAccessOrganization(viewer, m.organizationId);
      if (!allowed) return 'FORBIDDEN' as const;
      m.status = 'Flagged';
      return m;
    });

    if (updated === null) {
      res.status(404).json({ error: 'Match candidate not found.' });
      return;
    }
    if (updated === 'FORBIDDEN') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    await logAudit({
      actor: viewer,
      action: 'FLAG_SUSPICIOUS_MATCH',
      targetType: 'MatchCandidate',
      targetId: matchId,
      details: 'Match flagged for administrator review',
    });

    res.json({ match: updated });
  });

  router.get('/investigations', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.authUser!;
    const snap = store.snapshot();
    const lostById = new Map(snap.lostItems.map((l) => [l.id, l]));
    const foundById = new Map(snap.foundItems.map((f) => [f.id, f]));
    const list = snap.investigations.filter((i) => {
      if (viewer.role === UserRole.PLATFORM_ADMIN) return true;
      const lost = lostById.get(i.lostItemId);
      const found = foundById.get(i.foundItemId);
      if (lost?.reporterId === viewer.id || found?.finderId === viewer.id) return true;
      return canAccessOrganization(viewer, i.organizationId);
    });
    res.json({ investigations: list });
  });

  router.get('/investigations/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.authUser!;
    const snap = store.snapshot();
    const inv = snap.investigations.find((i) => i.id === req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'Investigation not found.' });
      return;
    }
    const lost = snap.lostItems.find((l) => l.id === inv.lostItemId);
    const found = snap.foundItems.find((f) => f.id === inv.foundItemId);
    const allowed =
      viewer.role === UserRole.PLATFORM_ADMIN ||
      lost?.reporterId === viewer.id ||
      found?.finderId === viewer.id ||
      canAccessOrganization(viewer, inv.organizationId);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden for this organization.' });
      return;
    }

    const match = snap.matchCandidates.find((m) => m.id === inv.matchCandidateId);
    const verification = snap.verificationSessions.find((v) => v.investigationId === inv.id) || null;
    const recovery = snap.recoveryRequests.find((r) => r.investigationId === inv.id) || null;
    const executions = snap.agentExecutions.filter(
      (e) => e.investigationId === inv.id || e.reportId === inv.lostItemId || e.reportId === inv.foundItemId
    );
    const messages = snap.agentMessages.filter(
      (m) => m.investigationId === inv.id || m.reportId === inv.lostItemId || m.reportId === inv.foundItemId
    );

    res.json({
      investigation: inv,
      match,
      lostItem: lost ? sanitizeLostItem(lost, viewer) : null,
      foundItem: found ? sanitizeFoundItem(found, viewer) : null,
      verification,
      recovery,
      executions,
      messages,
    });
  });

  router.get('/agents/telemetry', requireAuth, (req: AuthenticatedRequest, res) => {
    const viewer = req.authUser!;
    const snap = store.snapshot();

    if (viewer.role === UserRole.PLATFORM_ADMIN) {
      res.json({
        geminiConfigured: isGeminiConfigured(),
        executions: snap.agentExecutions.slice(0, 50),
        messages: snap.agentMessages.slice(0, 60),
      });
      return;
    }

    const allowedIds = new Set<string>([
      ...snap.lostItems
        .filter((l) => l.reporterId === viewer.id || canAccessOrganization(viewer, l.organizationId))
        .map((l) => l.id),
      ...snap.foundItems
        .filter((f) => f.finderId === viewer.id || canAccessOrganization(viewer, f.organizationId))
        .map((f) => f.id),
      ...snap.investigations
        .filter((i) => {
          const lost = snap.lostItems.find((l) => l.id === i.lostItemId);
          const found = snap.foundItems.find((f) => f.id === i.foundItemId);
          return (
            lost?.reporterId === viewer.id ||
            found?.finderId === viewer.id ||
            canAccessOrganization(viewer, i.organizationId)
          );
        })
        .map((i) => i.id),
    ]);

    const executions = snap.agentExecutions
      .filter((e) => allowedIds.has(e.reportId) || (e.investigationId && allowedIds.has(e.investigationId)))
      .slice(0, 50);
    const messages = snap.agentMessages
      .filter((m) => allowedIds.has(m.reportId) || (m.investigationId && allowedIds.has(m.investigationId)))
      .slice(0, 60);

    res.json({
      geminiConfigured: isGeminiConfigured(),
      executions,
      messages,
    });
  });

  // ---------------- OWNERSHIP VERIFICATION ----------------
  router.post('/verifications/request', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(RequestVerificationSchema, req.body, res);
    if (!data) return;

    const user = req.authUser!;
    const snap = store.snapshot();
    const match = snap.matchCandidates.find((m) => m.id === data.matchCandidateId);
    if (!match) {
      res.status(404).json({ error: 'Match candidate not found.' });
      return;
    }

    const lost = snap.lostItems.find((l) => l.id === match.lostItemId);
    const found = snap.foundItems.find((f) => f.id === match.foundItemId);
    const allowed =
      user.role === UserRole.PLATFORM_ADMIN ||
      lost?.reporterId === user.id ||
      found?.finderId === user.id ||
      canAccessOrganization(user, match.organizationId);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden for this organization.' });
      return;
    }

    const session = await startVerificationSession({
      matchCandidateId: match.id,
      claimantUserId: user.id,
    });

    res.status(201).json({ session });
  });

  router.get('/verifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const snap = store.snapshot();
    const sessions = snap.verificationSessions.filter((s) => {
      if (user.role === UserRole.PLATFORM_ADMIN) return true;
      if (user.role === UserRole.ORG_ADMIN && Boolean(s.organizationId) && s.organizationId === user.organizationId) return true;
      return s.claimantUserId === user.id;
    });

    // Reference answers in verificationAnswers are NEVER returned here!
    res.json({ sessions });
  });

  router.get('/verifications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const session = store.snapshot().verificationSessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Verification session not found.' });
      return;
    }

    const allowed =
      user.role === UserRole.PLATFORM_ADMIN ||
      (user.role === UserRole.ORG_ADMIN && Boolean(session.organizationId) && session.organizationId === user.organizationId) ||
      session.claimantUserId === user.id;

    if (!allowed) {
      res.status(403).json({ error: 'Forbidden: cannot access this verification session.' });
      return;
    }

    res.json({ session });
  });

  router.post('/verifications/:id/submit', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(SubmitVerificationAnswersSchema, req.body, res);
    if (!data) return;

    try {
      const updated = await submitClaimantVerificationAnswers({
        sessionId: String(req.params.id),
        claimantUserId: req.authUser!.id,
        answers: data.answers,
      });
      res.json({ session: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit answers.';
      const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.post(
    '/verifications/:id/review',
    requireAuth,
    requireRole(UserRole.ORG_ADMIN, UserRole.PLATFORM_ADMIN),
    async (req: AuthenticatedRequest, res) => {
      const data = validateBody(AdminVerificationDecisionSchema, req.body, res);
      if (!data) return;

      const admin = req.authUser!;
      const sessionId = String(req.params.id);
      const snap = store.snapshot();
      const existing = snap.verificationSessions.find((s) => s.id === sessionId);
      if (!existing) {
        res.status(404).json({ error: 'Verification session not found.' });
        return;
      }

      if (
        admin.role === UserRole.ORG_ADMIN &&
        (!existing.organizationId || existing.organizationId !== admin.organizationId)
      ) {
        res.status(403).json({ error: 'Forbidden: cannot review verification outside your organization.' });
        return;
      }

      const now = new Date().toISOString();
      const updated = await store.runTransaction((db) => {
        const s = db.verificationSessions.find((x) => x.id === sessionId)!;
        s.status = data.decision;
        s.reviewedByAdminId = admin.id;
        s.reviewNotes = data.reviewNotes;
        s.updatedAt = now;

        const inv = db.investigations.find((i) => i.id === s.investigationId);
        const rec = db.recoveryRequests.find((r) => r.verificationSessionId === s.id);
        const match = db.matchCandidates.find((m) => m.id === s.matchCandidateId);

        if (data.decision === VerificationState.APPROVED) {
          if (inv) {
            inv.status = InvestigationStatus.HANDOVER_SCHEDULED;
            inv.updatedAt = now;
          }
          if (match) match.status = 'Verified';
          if (rec) {
            rec.stage = RecoveryStage.HUMAN_REVIEW;
            rec.updatedAt = now;
          }
          const linkedRoom = db.recoveryRooms.find(
            (rm) => rm.id === s.recoveryRoomId || rm.investigationId === s.investigationId
          );
          if (linkedRoom) {
            linkedRoom.status = RecoveryWorkflowStatus.VERIFICATION_APPROVED;
            if (!linkedRoom.sessionApproved) {
              linkedRoom.sessionApproved = true;
              linkedRoom.sessionApprovedAt = now;
              linkedRoom.sessionApprovedByAdminId = admin.id;
              db.notifications.unshift({
                id: `NOTIF-${crypto.randomUUID().slice(0, 10)}`,
                userId: linkedRoom.ownerUserId,
                organizationId: linkedRoom.organizationId,
                type: 'RECOVERY_ROOM_CREATED',
                title: `Your Recovery Session is ready (${linkedRoom.id})`,
                message: 'Your report has passed the initial verification stage. Your Recovery Session is ready. You can now communicate with the person who found your item.',
                relatedId: linkedRoom.id,
                recoveryRoomId: linkedRoom.id,
                read: false,
                createdAt: now,
              });
              db.notifications.unshift({
                id: `NOTIF-${crypto.randomUUID().slice(0, 10)}`,
                userId: linkedRoom.finderUserId,
                organizationId: linkedRoom.organizationId,
                type: 'RECOVERY_ROOM_CREATED',
                title: `Your Recovery Session is ready (${linkedRoom.id})`,
                message: 'The item you reported may belong to another user. Initial verification is complete. Your Recovery Session is ready.',
                relatedId: linkedRoom.id,
                recoveryRoomId: linkedRoom.id,
                read: false,
                createdAt: now,
              });
            }
            linkedRoom.updatedAt = now;
          }
        } else if (data.decision === VerificationState.REJECTED) {
          if (inv) {
            inv.status = InvestigationStatus.CLOSED;
            inv.updatedAt = now;
          }
          if (match) match.status = 'Rejected';
        }

        db.notifications.unshift({
          id: `NOTIF-${crypto.randomUUID().slice(0, 10)}`,
          userId: s.claimantUserId,
          organizationId: s.organizationId,
          type: 'VERIFICATION_RESULT',
          title: `Verification ${data.decision.replace(/_/g, ' ')}`,
          message: `Administrator review for ${s.investigationId}: ${data.reviewNotes}`,
          relatedId: s.id,
          recoveryRoomId: s.recoveryRoomId || null,
          read: false,
          createdAt: now,
        });

        return s;
      });

      await logAudit({
        actor: admin,
        action: 'REVIEW_VERIFICATION',
        targetType: 'VerificationSession',
        targetId: sessionId,
        details: `Admin decision: ${data.decision}`,
      });

      res.json({ session: updated });
    }
  );

  // ---------------- RECOVERY WORKFLOW ----------------
  router.get('/recoveries', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const snap = store.snapshot();
    const requests = snap.recoveryRequests.filter((r) => {
      if (user.role === UserRole.PLATFORM_ADMIN) return true;
      if (user.role === UserRole.ORG_ADMIN && Boolean(r.organizationId) && r.organizationId === user.organizationId) return true;
      return r.claimantUserId === user.id;
    });
    const records = snap.recoveryRecords.filter((r) => {
      if (user.role === UserRole.PLATFORM_ADMIN) return true;
      if (user.role === UserRole.ORG_ADMIN && Boolean(r.organizationId) && r.organizationId === user.organizationId) return true;
      return r.ownerUserId === user.id;
    });
    res.json({ requests, records });
  });

  router.post(
    '/recoveries/:id/schedule-handover',
    requireAuth,
    requireRole(UserRole.ORG_ADMIN, UserRole.PLATFORM_ADMIN),
    async (req: AuthenticatedRequest, res) => {
      const data = validateBody(ScheduleHandoverSchema, req.body, res);
      if (!data) return;

      const admin = req.authUser!;
      const recId = String(req.params.id);
      const snap = store.snapshot();
      const existing = snap.recoveryRequests.find((r) => r.id === recId);
      if (!existing) {
        res.status(404).json({ error: 'Recovery request not found.' });
        return;
      }
      if (
        admin.role === UserRole.ORG_ADMIN &&
        (!existing.organizationId || existing.organizationId !== admin.organizationId)
      ) {
        res.status(403).json({ error: 'Forbidden for this organization.' });
        return;
      }

      const ver = snap.verificationSessions.find((v) => v.id === existing.verificationSessionId);
      if (!ver || ver.status !== VerificationState.APPROVED) {
        res.status(400).json({ error: 'Ownership verification must be APPROVED before scheduling handover.' });
        return;
      }

      const now = new Date().toISOString();
      const handoverCode = `PIN-${crypto.randomInt(100000, 999999)}`;

      const updated = await store.runTransaction((db) => {
        const r = db.recoveryRequests.find((x) => x.id === recId)!;
        r.stage = RecoveryStage.HANDOVER_SCHEDULED;
        r.handoverLocation = data.handoverLocation;
        r.handoverScheduledAt = data.handoverScheduledAt;
        r.handoverCode = handoverCode;
        r.updatedAt = now;

        const inv = db.investigations.find((i) => i.id === r.investigationId);
        if (inv) {
          inv.status = InvestigationStatus.HANDOVER_SCHEDULED;
          inv.updatedAt = now;
        }

        db.notifications.unshift({
          id: `NOTIF-${crypto.randomUUID().slice(0, 10)}`,
          userId: r.claimantUserId,
          organizationId: r.organizationId,
          type: 'HANDOVER_ARRANGEMENT',
          title: 'Handover Scheduled',
          message: `Collect your item at ${data.handoverLocation} on ${data.handoverScheduledAt}. Present pickup code ${handoverCode}.`,
          relatedId: r.id,
          read: false,
          createdAt: now,
        });

        return r;
      });

      await logAudit({
        actor: admin,
        action: 'SCHEDULE_HANDOVER',
        targetType: 'RecoveryRequest',
        targetId: recId,
        details: `Scheduled handover at ${data.handoverLocation}`,
      });

      res.json({ recoveryRequest: updated });
    }
  );

  router.post(
    '/recoveries/:id/confirm',
    requireAuth,
    requireRole(UserRole.ORG_ADMIN, UserRole.PLATFORM_ADMIN),
    async (req: AuthenticatedRequest, res) => {
      const data = validateBody(ConfirmRecoverySchema, req.body || {}, res);
      if (!data) return;

      const admin = req.authUser!;
      const recId = String(req.params.id);
      const snap = store.snapshot();
      const existing = snap.recoveryRequests.find((r) => r.id === recId);
      if (!existing) {
        res.status(404).json({ error: 'Recovery request not found.' });
        return;
      }
      if (
        admin.role === UserRole.ORG_ADMIN &&
        (!existing.organizationId || existing.organizationId !== admin.organizationId)
      ) {
        res.status(403).json({ error: 'Forbidden for this organization.' });
        return;
      }

      const ver = snap.verificationSessions.find((v) => v.id === existing.verificationSessionId);
      if (!ver || ver.status !== VerificationState.APPROVED) {
        res.status(400).json({ error: 'Cannot confirm recovery before verification is APPROVED.' });
        return;
      }

      const now = new Date().toISOString();
      const record: RecoveryRecord = {
        id: `RECREC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        recoveryRequestId: existing.id,
        investigationId: existing.investigationId,
        lostItemId: existing.lostItemId,
        foundItemId: existing.foundItemId,
        organizationId: existing.organizationId,
        ownerUserId: existing.claimantUserId,
        confirmedByAdminId: admin.id,
        recoveredAt: now,
        notes: data.notes,
      };

      await store.runTransaction((db) => {
        const r = db.recoveryRequests.find((x) => x.id === recId)!;
        r.stage = RecoveryStage.RECOVERED;
        r.confirmedByAdminId = admin.id;
        r.updatedAt = now;

        db.recoveryRecords.unshift(record);

        const inv = db.investigations.find((i) => i.id === r.investigationId);
        if (inv) {
          inv.status = InvestigationStatus.RECOVERED;
          inv.updatedAt = now;
        }
        const lost = db.lostItems.find((l) => l.id === r.lostItemId);
        if (lost) lost.status = 'Recovered';
        const found = db.foundItems.find((f) => f.id === r.foundItemId);
        if (found) found.status = 'Recovered';

        db.notifications.unshift({
          id: `NOTIF-${crypto.randomUUID().slice(0, 10)}`,
          userId: r.claimantUserId,
          organizationId: r.organizationId,
          type: 'RECOVERY_CONFIRMED',
          title: 'Item Recovery Confirmed',
          message: `Case ${r.investigationId} has been marked RECOVERED by campus administration.`,
          relatedId: record.id,
          read: false,
          createdAt: now,
        });
      });

      await logAudit({
        actor: admin,
        action: 'CONFIRM_RECOVERY',
        targetType: 'RecoveryRecord',
        targetId: record.id,
        details: `Confirmed recovery for investigation ${existing.investigationId}`,
      });

      res.json({ recoveryRecord: record });
    }
  );

  // ---------------- NOTIFICATIONS, ANALYTICS & AUDIT LOGS ----------------
  router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const list = store.snapshot().notifications.filter((n) => n.userId === user.id);
    res.json({ notifications: list });
  });

  router.post('/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const notifId = String(req.params.id);
    const updated = await store.runTransaction((db) => {
      const n = db.notifications.find((x) => x.id === notifId && x.userId === user.id);
      if (!n) return null;
      n.read = true;
      return n;
    });
    if (!updated) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ notification: updated });
  });

  router.post('/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    await store.runTransaction((db) => {
      for (const n of db.notifications) {
        if (n.userId === user.id) n.read = true;
      }
    });
    res.json({ ok: true });
  });

  router.get('/analytics', requireAuth, (req: AuthenticatedRequest, res) => {
    const analytics = computeDashboardAnalytics(req.authUser!);
    res.json({ analytics });
  });

  router.get(
    '/audit-logs',
    requireAuth,
    requireRole(UserRole.ORG_ADMIN, UserRole.PLATFORM_ADMIN),
    (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const logs =
        user.role === UserRole.PLATFORM_ADMIN
          ? store.snapshot().auditLogs.slice(0, 100)
          : Boolean(user.organizationId)
            ? store
                .snapshot()
                .auditLogs.filter((l) => l.organizationId === user.organizationId)
                .slice(0, 100)
            : [];
      res.json({ logs });
    }
  );

  // ---------------- COMMUNITY LOST & FOUND FEED & FOUND RESPONSES ----------------
  const handleCommunityFeed = (defaultListingType: 'ALL' | 'LOST' | 'FOUND') => (req: express.Request, res: Response) => {
    const q = validateBody(PaginationSchema, req.query, res);
    if (!q) return;

    const db = store.snapshot();
    const feedIndex = buildCommunityFeedIndex(db);
    const viewerCoords =
      typeof q.lat === 'number' && typeof q.lng === 'number'
        ? { lat: q.lat, lng: q.lng }
        : null;

    const effectiveType = q.listingType || defaultListingType;
    const lostEntries =
      effectiveType === 'FOUND'
        ? []
        : db.lostItems
            .filter((i) => i.status !== 'Archived')
            .map((item) => toCommunityLostFeedItem(item, db, viewerCoords, feedIndex));
    const foundEntries =
      effectiveType === 'LOST'
        ? []
        : db.foundItems
            .filter((i) => i.status !== 'Archived')
            .map((item) => toCommunityFoundFeedItem(item, db, viewerCoords, feedIndex));

    let items = [...lostEntries, ...foundEntries];

    if (q.organizationId) {
      items = items.filter((i) => i.organizationId === q.organizationId);
    }
    if (q.category && q.category !== 'All Categories') {
      items = items.filter((i) => i.category === q.category);
    }
    if (q.location) {
      const loc = q.location.toLowerCase();
      items = items.filter(
        (i) =>
          i.location.toLowerCase().includes(loc) ||
          i.organizationName.toLowerCase().includes(loc)
      );
    }
    if (q.search) {
      const s = q.search.toLowerCase();
      items = items.filter(
        (i) =>
          i.itemName.toLowerCase().includes(s) ||
          i.description.toLowerCase().includes(s) ||
          i.location.toLowerCase().includes(s) ||
          i.brand.toLowerCase().includes(s) ||
          i.color.toLowerCase().includes(s) ||
          i.organizationName.toLowerCase().includes(s)
      );
    }

    if (q.sort === 'nearby') {
      items.sort((a, b) => {
        const dA = typeof a.distanceKm === 'number' ? a.distanceKm : Number.POSITIVE_INFINITY;
        const dB = typeof b.distanceKm === 'number' ? b.distanceKm : Number.POSITIVE_INFINITY;
        if (dA !== dB) return dA - dB;
        return b.createdAt.localeCompare(a.createdAt);
      });
    } else if (q.sort === 'recently_reported') {
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } else {
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    const paged = paginate(items, q.page, q.limit);
    res.json({
      items: paged.items,
      pagination: paged.pagination,
      appreciationMessages: db.appreciationMessages.slice(0, 12),
    });
  };

  router.get('/community/lost-feed', handleCommunityFeed('LOST'));
  router.get('/community/feed', handleCommunityFeed('ALL'));

  router.get('/lost-items/:id/public', (req, res) => {
    const db = store.snapshot();
    const lost = db.lostItems.find((i) => i.id === req.params.id);
    if (!lost) {
      res.status(404).json({ error: 'Lost item report not found.' });
      return;
    }
    const feedItem = toCommunityLostFeedItem(lost, db);
    const publicResponses = db.foundResponses
      .filter((r) => r.lostItemId === lost.id)
      .map((r) => ({
        id: r.id,
        finderDisplayName: r.finderDisplayName,
        foundLocation: r.foundLocation,
        dateFound: r.dateFound,
        approximateTime: r.approximateTime,
        itemCondition: r.itemCondition || 'Good',
        observations: r.observations,
        imageUrls: r.imageUrls,
        status: r.status,
        createdAt: r.createdAt,
      }));
    res.json({ item: feedItem, responses: publicResponses });
  });

  router.post('/lost-items/:id/found-responses', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(CreateFoundResponseSchema, req.body, res);
    if (!data) return;

    try {
      const result = await submitFoundResponseAndOrchestrate({
        lostItemId: String(req.params.id),
        finder: req.authUser!,
        foundLocation: data.foundLocation,
        dateFound: data.dateFound,
        approximateTime: data.approximateTime,
        coordinates: data.coordinates || null,
        itemCondition: data.itemCondition,
        observations: data.observations,
        supportingNotes: data.supportingNotes,
        initialMessage: data.initialMessage,
        imageUrls: data.imageUrls,
        brandObserved: data.brandObserved,
        colorObserved: data.colorObserved,
        custodyLocation: data.custodyLocation,
      });

      await logAudit({
        actor: req.authUser!,
        action: 'SUBMIT_FOUND_RESPONSE',
        targetType: 'RecoveryRoom',
        targetId: result.recoveryRoom.id,
        details: `Created FoundResponse ${result.foundResponse.id} -> Room ${result.recoveryRoom.id} (${result.match.weightedScore}%)`,
      });

      res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit found item response.';
      const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });

  // ---------------- USER DASHBOARD SUMMARY & RECOVERY ROOMS ----------------
  router.get('/dashboard/summary', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ summary: computeUserDashboardSummary(req.authUser!) });
  });

  router.get('/recovery-rooms', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const db = store.snapshot();
    const confirmationByRoom = new Map(db.recoveryConfirmations.map((c) => [c.roomId, c]));
    const arrangementByRoom = new Map(db.collectionArrangements.map((a) => [a.roomId, a]));
    const evidenceCountByRoom = new Map<string, number>();
    for (const ev of db.verificationEvidence) {
      evidenceCountByRoom.set(ev.roomId, (evidenceCountByRoom.get(ev.roomId) || 0) + 1);
    }
    const unreadCountByRoom = new Map<string, number>();
    for (const m of db.recoveryMessages) {
      if (!m.readByUserIds.includes(user.id)) {
        unreadCountByRoom.set(m.roomId, (unreadCountByRoom.get(m.roomId) || 0) + 1);
      }
    }
    const lostById = new Map(db.lostItems.map((l) => [l.id, l]));

    const rooms = db.recoveryRooms
      .filter((r) => canUserAccessRoom(r, user))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((room) => {
        const lost = lostById.get(room.lostItemId);
        return {
          ...room,
          organizationName: lost?.organizationName || room.organizationId || 'Independent Community',
          confirmation: confirmationByRoom.get(room.id) || null,
          arrangement: arrangementByRoom.get(room.id) || null,
          evidenceCount: evidenceCountByRoom.get(room.id) || 0,
          unreadCount: unreadCountByRoom.get(room.id) || 0,
        };
      });

    res.json({ rooms });
  });

  router.get('/recovery-rooms/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const db = store.snapshot();
    const room = db.recoveryRooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Recovery room not found.' });
      return;
    }
    if (!canUserAccessRoom(room, user)) {
      res.status(403).json({ error: 'Forbidden: you do not have access to this private Recovery Room.' });
      return;
    }

    if (
      (user.role === UserRole.ORG_ADMIN || user.role === UserRole.PLATFORM_ADMIN) &&
      user.id !== room.ownerUserId &&
      user.id !== room.finderUserId
    ) {
      await logAudit({
        actor: user,
        action: 'ADMIN_VIEW_RECOVERY_ROOM',
        targetType: 'RecoveryRoom',
        targetId: room.id,
        details: `Admin ${user.email} accessed private Recovery Room ${room.id}`,
      });
    }

    const lost = db.lostItems.find((l) => l.id === room.lostItemId) || null;
    const found = db.foundItems.find((f) => f.id === room.foundItemId) || null;
    const foundResponse = room.foundResponseId
      ? db.foundResponses.find((fr) => fr.id === room.foundResponseId) || null
      : null;
    const match = db.matchCandidates.find((m) => m.id === room.matchCandidateId) || null;
    const investigation = db.investigations.find((i) => i.id === room.investigationId) || null;
    const verificationSession =
      db.verificationSessions.find(
        (v) => v.recoveryRoomId === room.id || v.investigationId === room.investigationId
      ) || null;
    const attachments = db.recoveryAttachments.filter((a) => a.roomId === room.id);
    const messages = db.recoveryMessages
      .filter((m) => m.roomId === room.id)
      .map((m) => ({
        ...m,
        attachments: attachments.filter((a) => m.attachmentIds.includes(a.id)),
      }));
    const evidence = db.verificationEvidence.filter((e) => e.roomId === room.id);
    const videoSessions = db.videoCallSessions.filter((v) => v.roomId === room.id);
    const timeline = db.recoveryTimeline.filter((t) => t.roomId === room.id);
    const arrangement = db.collectionArrangements.find((c) => c.roomId === room.id) || null;
    const confirmation = db.recoveryConfirmations.find((c) => c.roomId === room.id) || null;
    const feedback = db.feedback.filter((f) => f.roomId === room.id);

    res.json({
      room,
      lostItem: lost ? sanitizeLostItem(lost, user) : null,
      foundItem: found ? sanitizeFoundItem(found, user) : null,
      foundResponse,
      match,
      investigation,
      verificationSession,
      attachments,
      messages,
      evidence,
      videoSessions,
      timeline,
      arrangement,
      confirmation,
      feedback,
      onlineUserIds: realtimeBus.getOnlineUserIds(room.id),
    });
  });

  router.get('/recovery-rooms/:id/stream', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const room = store.snapshot().recoveryRooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Recovery room not found.' });
      return;
    }
    if (!canUserAccessRoom(room, user)) {
      res.status(403).json({ error: 'Forbidden: cannot subscribe to this Recovery Room.' });
      return;
    }

    const unsubscribe = realtimeBus.subscribe(room.id, user.id, res);
    req.on('close', () => {
      unsubscribe();
    });
  });

  router.post('/recovery-rooms/:id/typing', requireAuth, (req: AuthenticatedRequest, res) => {
    const data = validateBody(TypingSignalSchema, req.body, res);
    if (!data) return;

    const user = req.authUser!;
    const room = store.snapshot().recoveryRooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Recovery room not found.' });
      return;
    }
    if (!canUserAccessRoom(room, user)) {
      res.status(403).json({ error: 'Forbidden: cannot send typing updates to this Recovery Room.' });
      return;
    }

    realtimeBus.emit(room.id, 'typing:update', {
      userId: user.id,
      displayName: user.name,
      isTyping: data.isTyping,
    });
    res.json({ ok: true });
  });

  router.post('/recovery-rooms/:id/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(SendRecoveryMessageSchema, req.body, res);
    if (!data) return;

    try {
      const message = await sendRoomMessage({
        roomId: String(req.params.id),
        sender: req.authUser!,
        messageType: data.messageType,
        body: data.body,
        attachmentIds: data.attachmentIds,
      });
      res.status(201).json({ message });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send message.';
      const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.post('/recovery-rooms/:id/messages/read', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const readIds = await markRoomMessagesRead(String(req.params.id), req.authUser!);
      res.json({ readIds });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to mark read.';
      const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.post('/recovery-rooms/:id/attachments', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(UploadRecoveryAttachmentSchema, req.body, res);
    if (!data) return;

    try {
      const attachment = await uploadRoomAttachment({
        roomId: String(req.params.id),
        uploader: req.authUser!,
        fileName: data.fileName,
        mimeType: data.mimeType,
        visibilityScope: data.visibilityScope,
        dataBase64: data.dataBase64,
      });
      res.status(201).json({ attachment });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to upload attachment.';
      const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.get('/recovery-rooms/:id/attachments/:attId/file', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const db = store.snapshot();
    const room = db.recoveryRooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Recovery room not found.' });
      return;
    }
    if (!canUserAccessRoom(room, user)) {
      res.status(403).json({ error: 'Forbidden: unauthorized attachment access.' });
      return;
    }

    const att = db.recoveryAttachments.find(
      (a) => a.id === req.params.attId && a.roomId === room.id
    );
    if (!att) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }

    const file = resolveSafeRoomAttachmentFile(att.id, att.mimeType);
    if (!file) {
      res.status(404).json({ error: 'Attachment binary not found.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', file.mimeType);
    res.sendFile(file.path);
  });

  router.post('/recovery-rooms/:id/evidence', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(SubmitVerificationEvidenceSchema, req.body, res);
    if (!data) return;

    try {
      const result = await submitRoomEvidence({
        roomId: String(req.params.id),
        submitter: req.authUser!,
        evidenceType: data.evidenceType,
        description: data.description,
        attachmentId: data.attachmentId || null,
      });
      await logAudit({
        actor: req.authUser!,
        action: 'SUBMIT_VERIFICATION_EVIDENCE',
        targetType: 'VerificationEvidence',
        targetId: result.evidence.id,
        details: `Room ${result.room.id}: ${data.evidenceType} (${result.evidence.aiConsistencyScore}/100)`,
      });
      res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit evidence.';
      const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.post(
    '/recovery-rooms/:id/evidence/:evId/review',
    requireAuth,
    requireRole(UserRole.ORG_ADMIN, UserRole.PLATFORM_ADMIN),
    async (req: AuthenticatedRequest, res) => {
      const data = validateBody(ReviewEvidenceSchema, req.body, res);
      if (!data) return;

      try {
        const result = await reviewRoomEvidence({
          roomId: String(req.params.id),
          evidenceId: String(req.params.evId),
          reviewer: req.authUser!,
          decision: data.decision,
          reviewNotes: data.reviewNotes,
        });
        await logAudit({
          actor: req.authUser!,
          action: 'REVIEW_VERIFICATION_EVIDENCE',
          targetType: 'VerificationEvidence',
          targetId: result.evidence.id,
          details: `Room ${result.room.id}: ${data.decision}`,
        });
        res.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to review evidence.';
        const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
        res.status(status).json({ error: msg });
      }
    }
  );

  router.post(
    '/recovery-rooms/:id/approve-session',
    requireAuth,
    requireRole(UserRole.ORG_ADMIN, UserRole.PLATFORM_ADMIN),
    async (req: AuthenticatedRequest, res) => {
      const data = validateBody(ApproveRecoverySessionSchema, req.body || {}, res);
      if (!data) return;

      try {
        const result = await approveRecoverySession({
          roomId: String(req.params.id),
          reviewer: req.authUser!,
          reviewNotes: data.reviewNotes,
        });
        await logAudit({
          actor: req.authUser!,
          action: 'APPROVE_RECOVERY_SESSION',
          targetType: 'RecoveryRoom',
          targetId: result.room.id,
          details: `Unlocked Recovery Session ${result.room.id}: ${data.reviewNotes}`,
        });
        res.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to approve Recovery Session.';
        const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
        res.status(status).json({ error: msg });
      }
    }
  );

  router.post('/recovery-rooms/:id/assistant', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(AssistantActionSchema, req.body, res);
    if (!data) return;

    try {
      const message = await runAssistantGuidance({
        roomId: String(req.params.id),
        user: req.authUser!,
        action: data.action,
        question: data.question,
      });
      res.status(201).json({ message });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to invoke AI verification assistant.';
      const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.get('/recovery-rooms/:id/video', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const db = store.snapshot();
    const room = db.recoveryRooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Recovery room not found.' });
      return;
    }
    if (!canUserAccessRoom(room, user)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    const sessions = db.videoCallSessions.filter((v) => v.roomId === room.id);
    res.json({ sessions, latestSession: sessions[0] || null });
  });

  router.post('/recovery-rooms/:id/video/signal', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(VideoSignalSchema, req.body, res);
    if (!data) return;

    try {
      const session = await handleVideoSignal({
        roomId: String(req.params.id),
        actor: req.authUser!,
        action: data.action,
        callId: data.callId,
        sdp: data.sdp,
        candidate: data.candidate,
      });
      res.json({ videoSession: session });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Video signaling error.';
      const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.post('/recovery-rooms/:id/collection', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(ProposeCollectionSchema, req.body, res);
    if (!data) return;

    try {
      const result = await proposeCollectionArrangement({
        roomId: String(req.params.id),
        proposer: req.authUser!,
        ...data,
      });
      await logAudit({
        actor: req.authUser!,
        action: 'PROPOSE_COLLECTION',
        targetType: 'CollectionArrangement',
        targetId: result.arrangement.id,
        details: `Room ${result.room.id}: ${data.collectionLocation}`,
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to propose collection details.';
      const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.post('/recovery-rooms/:id/collection/respond', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(RespondCollectionSchema, req.body, res);
    if (!data) return;

    try {
      const result = await respondToCollectionArrangement({
        roomId: String(req.params.id),
        owner: req.authUser!,
        decision: data.decision,
        ownerNotes: data.ownerNotes,
      });
      await logAudit({
        actor: req.authUser!,
        action: 'RESPOND_COLLECTION',
        targetType: 'CollectionArrangement',
        targetId: result.arrangement.id,
        details: `Room ${result.room.id}: ${data.decision}`,
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to respond to collection proposal.';
      const status = msg.startsWith('Forbidden') ? 403 : msg.includes('not found') ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.post('/recovery-rooms/:id/confirm-handover', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(ConfirmHandoverPartySchema, req.body || {}, res);
    if (!data) return;

    try {
      const result = await confirmHandoverForParty({
        roomId: String(req.params.id),
        actor: req.authUser!,
      });
      await logAudit({
        actor: req.authUser!,
        action: 'CONFIRM_HANDOVER_PARTY',
        targetType: 'RecoveryRoom',
        targetId: result.room.id,
        details: `Completed: ${result.confirmation.completed}`,
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to confirm handover.';
      const status = msg.startsWith('Forbidden')
        ? 403
        : msg.startsWith('Conflict')
          ? 409
          : msg.includes('not found')
            ? 404
            : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.post('/recovery-rooms/:id/feedback', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(SubmitRecoveryFeedbackSchema, req.body, res);
    if (!data) return;

    try {
      const result = await submitRoomFeedback({
        roomId: String(req.params.id),
        author: req.authUser!,
        overallRating: data.overallRating,
        counterpartFeedback: data.counterpartFeedback,
        platformFeedback: data.platformFeedback,
        improvementSuggestions: data.improvementSuggestions,
        thankYouMessage: data.thankYouMessage,
        isPublicAppreciation: data.isPublicAppreciation,
        allowItemPhotoPublic: data.allowItemPhotoPublic,
      });
      res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to submit feedback.';
      const status = msg.startsWith('Forbidden')
        ? 403
        : msg.startsWith('Conflict')
          ? 409
          : msg.includes('not found')
            ? 404
            : 400;
      res.status(status).json({ error: msg });
    }
  });

  router.post('/recovery-rooms/:id/flag-suspicious', requireAuth, async (req: AuthenticatedRequest, res) => {
    const data = validateBody(FlagSuspiciousSchema, req.body || {}, res);
    if (!data) return;

    const user = req.authUser!;
    const roomId = String(req.params.id);
    const reason = data.reason;
    const now = new Date().toISOString();

    const updated = await store.runTransaction((db) => {
      const r = db.recoveryRooms.find((x) => x.id === roomId);
      if (!r) return null;
      if (!canUserAccessRoom(r, user)) return 'FORBIDDEN' as const;
      r.suspiciousFlagged = true;
      r.updatedAt = now;
      db.recoveryTimeline.push({
        id: `RTL-${crypto.randomUUID().slice(0, 10)}`,
        roomId: r.id,
        eventType: 'SUSPICIOUS_FLAGGED',
        title: 'Flagged for administrator review',
        description: reason,
        actorName: user.name,
        timestamp: now,
      });
      const admins = db.users.filter(
        (u) =>
          u.role === UserRole.PLATFORM_ADMIN ||
          (u.role === UserRole.ORG_ADMIN && Boolean(r.organizationId) && u.organizationId === r.organizationId)
      );
      for (const admin of admins) {
        db.notifications.unshift({
          id: `NOTIF-${crypto.randomUUID().slice(0, 10)}`,
          userId: admin.id,
          organizationId: r.organizationId,
          type: 'ADMIN_REVIEW',
          title: `Suspicious Activity Flagged (${r.id})`,
          message: `${user.name} flagged Recovery Room ${r.id}: ${reason}`,
          relatedId: r.id,
          recoveryRoomId: r.id,
          read: false,
          createdAt: now,
        });
      }
      return r;
    });

    if (updated === null) {
      res.status(404).json({ error: 'Recovery room not found.' });
      return;
    }
    if (updated === 'FORBIDDEN') {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    await logAudit({
      actor: user,
      action: 'FLAG_SUSPICIOUS_ROOM',
      targetType: 'RecoveryRoom',
      targetId: roomId,
      details: reason,
    });

    realtimeBus.emit(roomId, 'room:updated', updated);
    res.json({ room: updated });
  });

  router.get(
    '/admin/overview',
    requireAuth,
    requireRole(UserRole.ORG_ADMIN, UserRole.PLATFORM_ADMIN),
    (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const db = store.snapshot();
      const scopeByOrg = user.role !== UserRole.PLATFORM_ADMIN;

      const rooms = scopeByOrg
        ? Boolean(user.organizationId)
          ? db.recoveryRooms.filter((r) => r.organizationId === user.organizationId)
          : []
        : db.recoveryRooms;

      const roomIds = new Set(rooms.map((r) => r.id));
      const pendingEvidence = db.verificationEvidence.filter(
        (e) => roomIds.has(e.roomId) && e.reviewDecision === 'PENDING'
      );
      const roomsNeedingReview = rooms.filter(
        (r) =>
          r.status === RecoveryWorkflowStatus.EVIDENCE_SUBMITTED ||
          r.status === RecoveryWorkflowStatus.HUMAN_REVIEW_PENDING ||
          r.suspiciousFlagged
      );
      const suspiciousRooms = rooms.filter((r) => r.suspiciousFlagged);
      const collections = db.collectionArrangements.filter((c) => roomIds.has(c.roomId));

      res.json({
        rooms,
        roomsNeedingReview,
        suspiciousRooms,
        pendingEvidence,
        collections,
        stats: {
          totalRooms: rooms.length,
          recoveredRooms: rooms.filter(
            (r) =>
              r.status === RecoveryWorkflowStatus.RECOVERED ||
              r.status === RecoveryWorkflowStatus.CLOSED
          ).length,
          flaggedCount: suspiciousRooms.length,
          pendingEvidenceCount: pendingEvidence.length,
        },
      });
    }
  );

  return router;
}
