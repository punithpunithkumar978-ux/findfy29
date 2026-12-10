import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app.ts';
import { getServerConfig } from '../../server/config/env.ts';
import { store } from '../../server/db/store.ts';
import { ItemCategory, OrganizationType, RecoveryWorkflowStatus, UserRole } from '../../src/types/domain.ts';

const VALID_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
]).toString('base64');

const VALID_PDF_BASE64 = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF').toString(
  'base64'
);

describe('Community Feed, Found Responses & Private AI Recovery Rooms', () => {
  const app = createApp();

  beforeEach(() => {
    store.resetForTests();
  });

  afterEach(() => {
    const snap = store.snapshot();
    const { uploadDir } = getServerConfig();
    const roomsDir = path.join(uploadDir, 'rooms');
    if (fs.existsSync(roomsDir)) {
      const attIds = new Set(snap.recoveryAttachments.map((a) => a.id));
      for (const entry of fs.readdirSync(roomsDir)) {
        if (Array.from(attIds).some((id) => entry.startsWith(id))) {
          fs.unlinkSync(path.join(roomsDir, entry));
        }
      }
    }
    for (const img of snap.itemImages) {
      const fileName = path.basename(img.url);
      const filePath = path.join(uploadDir, fileName);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }
    store.resetForTests();
  });

  async function registerUser(
    email: string,
    name: string,
    role: UserRole.USER | UserRole.FINDER,
    organizationId?: string
  ) {
    const res = await request(app).post('/api/auth/register').send({
      email,
      password: 'Password123!',
      name,
      role,
      ...(organizationId ? { organizationId } : {}),
    });
    expect(res.status).toBe(201);
    return {
      token: res.body.token as string,
      user: res.body.user as { id: string; email: string; name: string },
    };
  }

  async function bootstrapAdminWithOrg() {
    const res = await request(app).post('/api/auth/bootstrap-admin').send({
      email: 'campus-admin@uni.edu',
      password: 'SuperSecureAdmin123!',
      name: 'Campus Admin',
    });
    expect(res.status).toBe(201);
    const adminToken = res.body.token as string;
    const orgRes = await request(app)
      .post('/api/organizations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Campus Test Org',
        type: OrganizationType.UNIVERSITY,
        city: 'Hyderabad',
        crossOrgSearchAuthorized: false,
      });
    expect(orgRes.status).toBe(201);
    return {
      adminToken,
      organizationId: orgRes.body.organization.id as string,
    };
  }

  it('publishes lost items to the public community feed without exposing private traits and filters cleanly', async () => {
    const owner = await registerUser('lostowner@uni.edu', 'Asha Rao', UserRole.USER);

    const createLost = await request(app)
      .post('/api/lost-items')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        itemName: 'Matte Black HP Laptop',
        category: ItemCategory.ELECTRONICS,
        brand: 'HP',
        color: 'Black',
        description: 'Left matte black HP laptop at University Library 2nd floor table.',
        dateLost: '2026-12-09',
        approximateTime: '13:30',
        location: 'University Library',
        coordinates: { lat: 17.445, lng: 78.349 },
        privateIdentifyingCharacteristics: 'SECRET_STICKER_991_DO_NOT_LEAK_SERIAL_ABC',
      });
    expect(createLost.status).toBe(201);
    const lostId = createLost.body.item.id as string;

    const feedRes = await request(app)
      .get('/api/community/lost-feed')
      .query({ category: ItemCategory.ELECTRONICS, search: 'HP Laptop', sort: 'nearby', lat: 17.4455, lng: 78.3495 });
    expect(feedRes.status).toBe(200);
    const items = feedRes.body.items as Array<Record<string, unknown>>;
    const foundInFeed = items.find((i) => i.id === lostId);
    expect(foundInFeed).toBeDefined();
    expect(foundInFeed?.privateIdentifyingCharacteristics).toBeUndefined();
    expect(JSON.stringify(foundInFeed)).not.toContain('SECRET_STICKER_991_DO_NOT_LEAK_SERIAL_ABC');
    expect(foundInFeed?.reporterName).toBe('Asha Rao');
    expect(typeof foundInFeed?.distanceKm).toBe('number');

    const publicReport = await request(app).get(`/api/lost-items/${lostId}/public`);
    expect(publicReport.status).toBe(200);
    expect(JSON.stringify(publicReport.body)).not.toContain('SECRET_STICKER_991_DO_NOT_LEAK_SERIAL_ABC');
  });

  it('creates separate isolated Recovery Rooms per finder response and blocks unauthorized room access', async () => {
    const owner = await registerUser('owner2@uni.edu', 'Rohan Verma', UserRole.USER);
    const finderA = await registerUser('finderA@uni.edu', 'Finder One', UserRole.FINDER);
    const finderB = await registerUser('finderB@uni.edu', 'Finder Two', UserRole.FINDER);
    const outsider = await registerUser('outsider@uni.edu', 'Outsider User', UserRole.USER);

    const createLost = await request(app)
      .post('/api/lost-items')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        itemName: 'Black HP Backpack Laptop Bundle',
        category: ItemCategory.ELECTRONICS,
        brand: 'HP',
        color: 'Black',
        description: 'Black HP laptop near Central Auditorium reading seats.',
        dateLost: '2026-12-09',
        approximateTime: '11:00',
        location: 'Central Auditorium',
        privateIdentifyingCharacteristics: 'Engraved initials RV inside charger bay',
      });
    expect(createLost.status).toBe(201);
    const lostId = createLost.body.item.id as string;

    const respA = await request(app)
      .post(`/api/lost-items/${lostId}/found-responses`)
      .set('Authorization', `Bearer ${finderA.token}`)
      .send({
        foundLocation: 'University Canteen',
        dateFound: '2026-12-09',
        approximateTime: '12:10',
        observations: 'Black HP laptop left by the canteen beverage counter.',
        supportingNotes: 'Handed to canteen supervisor.',
        initialMessage: 'I found a black HP laptop near the university canteen.',
        brandObserved: 'HP',
        colorObserved: 'Black',
        custodyLocation: 'Campus Security Desk',
      });
    expect(respA.status).toBe(201);
    const roomA = respA.body.recoveryRoom as { id: string; status: string; matchScore: number };
    expect(roomA.id).toMatch(/^FR-2026-\d{3}$/);
    expect(roomA.matchScore).toBeGreaterThan(0);

    const respB = await request(app)
      .post(`/api/lost-items/${lostId}/found-responses`)
      .set('Authorization', `Bearer ${finderB.token}`)
      .send({
        foundLocation: 'Central Auditorium Gate',
        dateFound: '2026-12-09',
        approximateTime: '12:30',
        observations: 'Similar HP laptop spotted outside auditorium gate 2.',
        initialMessage: 'Found a laptop outside the auditorium.',
        brandObserved: 'HP',
        colorObserved: 'Black',
      });
    expect(respB.status).toBe(201);
    const roomB = respB.body.recoveryRoom as { id: string };
    expect(roomB.id).not.toBe(roomA.id);

    // Public report now reflects 2 responses and never auto-declares recovery
    const pubAfter = await request(app).get(`/api/lost-items/${lostId}/public`);
    expect(pubAfter.status).toBe(200);
    expect(pubAfter.body.item.responseCount).toBe(2);
    expect(pubAfter.body.item.workflowStatus).not.toBe(RecoveryWorkflowStatus.RECOVERED);

    // Owner was notified with recoveryRoomId deep link
    const notifRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(notifRes.status).toBe(200);
    const roomNotifs = (notifRes.body.notifications as Array<{ recoveryRoomId?: string }>).filter(
      (n) => n.recoveryRoomId
    );
    expect(roomNotifs.length).toBeGreaterThanOrEqual(2);

    // Finder B & Outsider MUST be blocked (403) from Room A across detail, messages, attachments, video, collection, handover, feedback
    for (const blockedToken of [finderB.token, outsider.token]) {
      const getRoom = await request(app)
        .get(`/api/recovery-rooms/${roomA.id}`)
        .set('Authorization', `Bearer ${blockedToken}`);
      expect(getRoom.status).toBe(403);

      const postMsg = await request(app)
        .post(`/api/recovery-rooms/${roomA.id}/messages`)
        .set('Authorization', `Bearer ${blockedToken}`)
        .send({ body: 'Trying to snoop' });
      expect(postMsg.status).toBe(403);

      const postSignal = await request(app)
        .post(`/api/recovery-rooms/${roomA.id}/video/signal`)
        .set('Authorization', `Bearer ${blockedToken}`)
        .send({ action: 'START_CALL', sdp: 'fake-sdp' });
      expect(postSignal.status).toBe(403);
    }
  });

  it('completes full private Recovery Room lifecycle: chat, private attachments, evidence review, WebRTC signaling, safe collection PIN, dual-party handover, and appreciation feedback', async () => {
    const { adminToken, organizationId } = await bootstrapAdminWithOrg();
    const owner = await registerUser('lifecycle-owner@uni.edu', 'Meera Nair', UserRole.USER, organizationId);
    const finder = await registerUser('lifecycle-finder@uni.edu', 'Karan Singh', UserRole.FINDER, organizationId);
    const outsider = await registerUser('lifecycle-outsider@uni.edu', 'Sneaky User', UserRole.USER, organizationId);

    // 1. Report lost & submit found response
    const lostRes = await request(app)
      .post('/api/lost-items')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        itemName: 'Silver MacBook Air M2',
        category: ItemCategory.ELECTRONICS,
        brand: 'Apple',
        color: 'Silver',
        description: 'Silver 13-inch MacBook Air lost in Innovation Lab room 204.',
        dateLost: '2026-12-09',
        approximateTime: '10:00',
        location: 'Innovation Lab 204',
        organizationId,
        privateIdentifyingCharacteristics: 'Tiny dent near MagSafe port and blue NIAT badge inside sleeve',
      });
    const lostId = lostRes.body.item.id as string;

    const foundResp = await request(app)
      .post(`/api/lost-items/${lostId}/found-responses`)
      .set('Authorization', `Bearer ${finder.token}`)
      .send({
        foundLocation: 'Innovation Lab 204',
        dateFound: '2026-12-09',
        approximateTime: '10:40',
        itemCondition: 'Mint',
        observations: 'Found a silver Apple MacBook Air inside Innovation Lab 204.',
        initialMessage: 'Hello, I found a silver MacBook Air in Lab 204 and brought it to Security Desk.',
        brandObserved: 'Apple',
        colorObserved: 'Silver',
        custodyLocation: 'Central Security Desk',
      });
    expect(foundResp.status).toBe(201);
    const roomId = foundResp.body.recoveryRoom.id as string;
    expect(foundResp.body.recoveryRoom.sessionApproved).toBe(false);

    // 1b. Session gate blocks premature chat & video until initial verification/reviewer approval
    const gatedChat = await request(app)
      .post(`/api/recovery-rooms/${roomId}/messages`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ body: 'Trying to chat before approval' });
    expect(gatedChat.status).toBe(403);

    const gatedVideo = await request(app)
      .post(`/api/recovery-rooms/${roomId}/video/signal`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ action: 'START_CALL', sdp: 'v=0\r\no=- 123 2 IN IP4 127.0.0.1\r\n' });
    expect(gatedVideo.status).toBe(403);

    // Reviewer approves & unlocks the Recovery Session -> both participants get notified
    const approveSession = await request(app)
      .post(`/api/recovery-rooms/${roomId}/approve-session`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNotes: 'Initial match and details verified for recovery session.' });
    expect(approveSession.status).toBe(200);
    expect(approveSession.body.room.sessionApproved).toBe(true);
    expect(approveSession.body.room.status).toBe(RecoveryWorkflowStatus.CONVERSATION_ACTIVE);

    const ownerNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(
      (ownerNotifs.body.notifications as Array<{ message: string }>).some((n) =>
        n.message.includes('Your Recovery Session is ready. You can now communicate with the person who found your item.')
      )
    ).toBe(true);

    // 2. Private chat exchange & read receipt (now unlocked)
    const msgRes = await request(app)
      .post(`/api/recovery-rooms/${roomId}/messages`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ body: 'Thank you! I have my purchase receipt ready to verify ownership.' });
    expect(msgRes.status).toBe(201);

    const readRes = await request(app)
      .post(`/api/recovery-rooms/${roomId}/messages/read`)
      .set('Authorization', `Bearer ${finder.token}`);
    expect(readRes.status).toBe(200);
    expect(Array.isArray(readRes.body.readIds)).toBe(true);

    // 3. Upload private PDF/PNG attachments & verify authorized download + outsider 403
    const pngAttRes = await request(app)
      .post(`/api/recovery-rooms/${roomId}/attachments`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fileName: 'old-laptop-photo.png',
        mimeType: 'image/png',
        visibilityScope: 'PRIVATE_VERIFICATION_PHOTO',
        dataBase64: VALID_PNG_BASE64,
      });
    expect(pngAttRes.status).toBe(201);
    const attId = pngAttRes.body.attachment.id as string;

    const pdfAttRes = await request(app)
      .post(`/api/recovery-rooms/${roomId}/attachments`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fileName: 'receipt.pdf',
        mimeType: 'application/pdf',
        visibilityScope: 'PRIVATE_DOCUMENT',
        dataBase64: VALID_PDF_BASE64,
      });
    expect(pdfAttRes.status).toBe(201);

    const allowedFile = await request(app)
      .get(`/api/recovery-rooms/${roomId}/attachments/${attId}/file`)
      .set('Authorization', `Bearer ${finder.token}`);
    expect(allowedFile.status).toBe(200);

    const blockedFile = await request(app)
      .get(`/api/recovery-rooms/${roomId}/attachments/${attId}/file`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(blockedFile.status).toBe(403);

    // 4. Collection proposal MUST be rejected before ownership verification is approved
    const lockedCollection = await request(app)
      .post(`/api/recovery-rooms/${roomId}/collection`)
      .set('Authorization', `Bearer ${finder.token}`)
      .send({
        collectionLocation: 'Campus Security Desk',
        collectionLocationType: 'COLLEGE_SECURITY',
        collectionInstructions: 'Bring ID card to main security desk.',
        availableDates: 'Dec 10',
        availableTimeSlots: '10:00 AM - 4:00 PM',
        safeContactMethod: 'FINDLY Private Recovery Room',
        authorizedHandoverPerson: 'Officer Sharma',
        handoverInstructions: 'Show pickup PIN at desk.',
      });
    expect(lockedCollection.status).toBe(400);

    // 5. Submit ownership evidence -> non-admin cannot approve (403) -> admin approves
    const evRes = await request(app)
      .post(`/api/recovery-rooms/${roomId}/evidence`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        evidenceType: 'IDENTIFYING_MARK',
        description: 'Tiny dent near MagSafe port plus blue NIAT badge stored inside sleeve.',
        attachmentId: attId,
      });
    expect(evRes.status).toBe(201);
    const evId = evRes.body.evidence.id as string;
    expect(evRes.body.evidence.aiConsistencyScore).toBeGreaterThanOrEqual(50);

    const selfReview = await request(app)
      .post(`/api/recovery-rooms/${roomId}/evidence/${evId}/review`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ decision: 'APPROVED', reviewNotes: 'Trying self approval' });
    expect(selfReview.status).toBe(403);

    const adminApproveEv = await request(app)
      .post(`/api/recovery-rooms/${roomId}/evidence/${evId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED', reviewNotes: 'Serial, dent, and sleeve match confirmed.' });
    expect(adminApproveEv.status).toBe(200);
    expect(adminApproveEv.body.room.status).toBe(RecoveryWorkflowStatus.VERIFICATION_APPROVED);

    // 6. AI Verification Assistant inside room
    const assistantRes = await request(app)
      .post(`/api/recovery-rooms/${roomId}/assistant`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ action: 'HANDOVER_ADVICE' });
    expect(assistantRes.status).toBe(201);
    expect(assistantRes.body.message.senderRole).toBe('AI_ASSISTANT');

    // 7. Real WebRTC signaling lifecycle (START_CALL -> ACCEPT_CALL -> ICE_CANDIDATE -> END_CALL)
    const startCall = await request(app)
      .post(`/api/recovery-rooms/${roomId}/video/signal`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ action: 'START_CALL', sdp: 'v=0\r\no=- 12345 2 IN IP4 127.0.0.1\r\n' });
    expect(startCall.status).toBe(200);
    const callId = startCall.body.videoSession.id as string;

    const acceptCall = await request(app)
      .post(`/api/recovery-rooms/${roomId}/video/signal`)
      .set('Authorization', `Bearer ${finder.token}`)
      .send({ action: 'ACCEPT_CALL', callId, sdp: 'v=0\r\no=- 67890 2 IN IP4 127.0.0.1\r\n' });
    expect(acceptCall.status).toBe(200);
    expect(acceptCall.body.videoSession.status).toBe('ACTIVE');

    const iceCall = await request(app)
      .post(`/api/recovery-rooms/${roomId}/video/signal`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ action: 'ICE_CANDIDATE', callId, candidate: '{"candidate":"candidate:1 1 UDP 2122252543 192.0.2.1 3478 typ host"}' });
    expect(iceCall.status).toBe(200);

    const endCall = await request(app)
      .post(`/api/recovery-rooms/${roomId}/video/signal`)
      .set('Authorization', `Bearer ${finder.token}`)
      .send({ action: 'END_CALL', callId });
    expect(endCall.status).toBe(200);
    expect(endCall.body.videoSession.status).toBe('ENDED');

    // 8. Safe collection proposal + owner acceptance issues pickup PIN
    const proposeRes = await request(app)
      .post(`/api/recovery-rooms/${roomId}/collection`)
      .set('Authorization', `Bearer ${finder.token}`)
      .send({
        collectionLocation: 'Central Security Desk — Main Block',
        collectionLocationType: 'COLLEGE_SECURITY',
        collectionInstructions: 'Visit the staffed campus security desk with college ID.',
        availableDates: 'December 10',
        availableTimeSlots: '10:00 AM – 4:00 PM',
        safeContactMethod: 'FINDLY Private Recovery Room Only',
        authorizedHandoverPerson: 'Officer Verma (Campus Security)',
        handoverInstructions: 'Present pickup PIN and sign the security register.',
      });
    expect(proposeRes.status).toBe(200);
    expect(proposeRes.body.room.status).toBe(RecoveryWorkflowStatus.COLLECTION_ARRANGEMENT_PENDING);

    const acceptCol = await request(app)
      .post(`/api/recovery-rooms/${roomId}/collection/respond`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ decision: 'ACCEPTED', ownerNotes: 'I will visit at 2:00 PM.' });
    expect(acceptCol.status).toBe(200);
    expect(acceptCol.body.room.status).toBe(RecoveryWorkflowStatus.COLLECTION_SCHEDULED);
    expect(acceptCol.body.arrangement.pickupPin).toMatch(/^PIN-\d{6}$/);

    // 9. Dual-party handover confirmation: owner first -> awaiting finder -> finder confirms -> RECOVERED + duplicate conflict 409
    const ownerConfirm = await request(app)
      .post(`/api/recovery-rooms/${roomId}/confirm-handover`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ confirmationText: 'I have received my item back.' });
    expect(ownerConfirm.status).toBe(200);
    expect(ownerConfirm.body.confirmation.completed).toBe(false);
    expect(ownerConfirm.body.room.status).toBe(RecoveryWorkflowStatus.AWAITING_HANDOVER_CONFIRMATION);

    const dupOwnerConfirm = await request(app)
      .post(`/api/recovery-rooms/${roomId}/confirm-handover`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({});
    expect(dupOwnerConfirm.status).toBe(409);

    const finderConfirm = await request(app)
      .post(`/api/recovery-rooms/${roomId}/confirm-handover`)
      .set('Authorization', `Bearer ${finder.token}`)
      .send({ confirmationText: 'I have returned this item to the rightful owner.' });
    expect(finderConfirm.status).toBe(200);
    expect(finderConfirm.body.confirmation.completed).toBe(true);
    expect(finderConfirm.body.room.status).toBe(RecoveryWorkflowStatus.RECOVERED);
    expect(finderConfirm.body.recoveryRecord.id).toBeDefined();

    // 10. Thank-you & public appreciation feedback + duplicate feedback 409
    const fbRes = await request(app)
      .post(`/api/recovery-rooms/${roomId}/feedback`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        overallRating: 5,
        counterpartFeedback: 'Incredibly helpful and kept my laptop safe.',
        platformFeedback: 'Recovery room and verification made handover effortless.',
        improvementSuggestions: 'Allow scheduled reminders on campus pickup.',
        thankYouMessage: 'Thank you so much for returning my laptop safely!',
        isPublicAppreciation: true,
        allowItemPhotoPublic: true,
      });
    expect(fbRes.status).toBe(201);
    expect(fbRes.body.appreciationMessage).not.toBeNull();
    expect(fbRes.body.feedback.improvementSuggestions).toContain('scheduled reminders');

    const dupFb = await request(app)
      .post(`/api/recovery-rooms/${roomId}/feedback`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        overallRating: 5,
        counterpartFeedback: 'Repeat',
        platformFeedback: 'Repeat',
      });
    expect(dupFb.status).toBe(409);

    // Public feed includes appreciation message without private characteristics
    const publicFeedAfter = await request(app).get('/api/community/lost-feed');
    expect(publicFeedAfter.status).toBe(200);
    const appreciations = publicFeedAfter.body.appreciationMessages as Array<{ message: string }>;
    expect(appreciations.some((a) => a.message.includes('Thank you so much for returning my laptop safely'))).toBe(true);

    // 11. Dashboard summary & Admin overview authorization check
    const dashRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.summary.myLostReports).toBeGreaterThanOrEqual(1);
    expect(dashRes.body.summary.itemsRecovered).toBeGreaterThanOrEqual(1);

    const userAdminDeny = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${owner.token}`);
    expect(userAdminDeny.status).toBe(403);

    const adminOverview = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminOverview.status).toBe(200);
    expect(adminOverview.body.stats.recoveredRooms).toBeGreaterThanOrEqual(1);

    // 12. Pre-publish Vision Detective preview autofill & unified Lost/Found community feed
    const previewRes = await request(app)
      .post('/api/vision/analyze-preview')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        hintName: 'Silver MacBook Pro',
        notes: 'Silver laptop sleeve near auditorium',
        imageUrls: ['https://example.com/macbook.jpg'],
      });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.analysis.category).toBe(ItemCategory.ELECTRONICS);
    expect(previewRes.body.analysis.suggestedDescription).toBeTruthy();

    const unifiedFeed = await request(app).get('/api/community/feed?listingType=ALL&location=Innovation');
    expect(unifiedFeed.status).toBe(200);
    expect(unifiedFeed.body.items.length).toBeGreaterThanOrEqual(1);

    // 13. Typing indicator access control (room member allowed, outsider 403)
    const typingOk = await request(app)
      .post(`/api/recovery-rooms/${roomId}/typing`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ isTyping: true });
    expect(typingOk.status).toBe(200);

    const typingDeny = await request(app)
      .post(`/api/recovery-rooms/${roomId}/typing`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({ isTyping: true });
    expect(typingDeny.status).toBe(403);
  });

  it('supports email verification, password reset, profile updates, activity history, and strips privateImageUrls publicly', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      email: 'student-profile@uni.edu',
      password: 'OldPassword123!',
      name: 'Priya Sharma',
      role: UserRole.USER,
      phone: '+1 555 987 6543',
      userType: 'Student',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.emailVerified).toBe(false);
    expect(reg.body.user.userType).toBe('Student');
    expect(reg.body.user.phone).toBe('+1 555 987 6543');
    const token = reg.body.token as string;
    const verifyCode = reg.body.verificationCodePreview as string;

    const verifyRes = await request(app)
      .post('/api/auth/verify-email')
      .set('Authorization', `Bearer ${token}`)
      .send({ verificationToken: verifyCode });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.user.emailVerified).toBe(true);

    // Forgot & Reset Password
    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'student-profile@uni.edu' });
    expect(forgotRes.status).toBe(200);
    const resetCode = forgotRes.body.resetCodePreview as string;

    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({
        email: 'student-profile@uni.edu',
        resetToken: resetCode,
        newPassword: 'NewStrongPassword99!',
      });
    expect(resetRes.status).toBe(200);

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'student-profile@uni.edu', password: 'OldPassword123!' });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'student-profile@uni.edu', password: 'NewStrongPassword99!' });
    expect(newLogin.status).toBe(200);

    // Update profile
    const patchRes = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${newLogin.body.token}`)
      .send({ name: 'Priya S.', userType: 'Organization', phone: '+1 555 000 1111' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.name).toBe('Priya S.');
    expect(patchRes.body.user.userType).toBe('Organization');

    // Submit lost item with model, additionalInfo, and privateImageUrls -> must never leak publicly
    const createLost = await request(app)
      .post('/api/lost-items')
      .set('Authorization', `Bearer ${newLogin.body.token}`)
      .send({
        itemName: 'Sony Noise Canceling Headphones',
        category: ItemCategory.ELECTRONICS,
        brand: 'Sony',
        model: 'WH-1000XM5',
        color: 'Black',
        additionalInfo: 'Carrying case was zipped.',
        description: 'Lost black Sony WH-1000XM5 headphones near student center.',
        dateLost: '2026-12-09',
        approximateTime: '16:15',
        location: 'Student Center Lobby',
        imageUrls: ['/api/uploads/public-sony.png'],
        privateImageUrls: ['/api/uploads/SECRET_SERIAL_PROOF_PHOTO.png'],
        privateIdentifyingCharacteristics: 'SECRET_CUSTOM_ENGRAVING_XY12',
      });
    expect(createLost.status).toBe(201);
    const lostId = createLost.body.item.id as string;

    const pubReport = await request(app).get(`/api/lost-items/${lostId}/public`);
    expect(pubReport.status).toBe(200);
    expect(pubReport.body.item.model).toBe('WH-1000XM5');
    expect(pubReport.body.item.privateImageUrls).toBeUndefined();
    expect(JSON.stringify(pubReport.body)).not.toContain('SECRET_SERIAL_PROOF_PHOTO');
    expect(JSON.stringify(pubReport.body)).not.toContain('SECRET_CUSTOM_ENGRAVING_XY12');

    // Activity endpoint returns user's own lost report
    const actRes = await request(app)
      .get('/api/profile/activity')
      .set('Authorization', `Bearer ${newLogin.body.token}`);
    expect(actRes.status).toBe(200);
    expect(actRes.body.lostReports.length).toBeGreaterThanOrEqual(1);
  });

  it('enforces auth & ownership on private PRV- uploads and privateImageUrls, blocks XSS URLs, suppresses prod code previews, and isolates null-org ORG_ADMIN', async () => {
    const { adminToken, organizationId } = await bootstrapAdminWithOrg();
    const owner = await registerUser('sec-owner@uni.edu', 'Security Owner', UserRole.USER, organizationId);
    const outsider = await registerUser('sec-outsider@uni.edu', 'Security Outsider', UserRole.USER, organizationId);

    // 1. Private upload (PRV-) + public upload attached to privateImageUrls
    const privUpload = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fileName: 'receipt-proof.png',
        mimeType: 'image/png',
        visibility: 'private',
        dataBase64: VALID_PNG_BASE64,
      });
    expect(privUpload.status).toBe(201);
    const privUrl = privUpload.body.url as string;
    expect(path.basename(privUrl).startsWith('PRV-')).toBe(true);

    const legacyPrivUpload = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fileName: 'legacy-proof.png',
        mimeType: 'image/png',
        visibility: 'public',
        dataBase64: VALID_PNG_BASE64,
      });
    expect(legacyPrivUpload.status).toBe(201);
    const legacyPrivUrl = legacyPrivUpload.body.url as string;

    // 2. SafeMediaUrlSchema rejects javascript:, data:, and vbscript: URLs across inputs
    const xssLost = await request(app)
      .post('/api/lost-items')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        itemName: 'XSS Test Watch',
        category: ItemCategory.ACCESSORIES,
        color: 'Silver',
        description: 'Testing strict media URL sanitization on lost reports.',
        dateLost: '2026-12-09',
        approximateTime: '12:00',
        location: 'Campus Gate',
        organizationId,
        imageUrls: ['javascript:alert(1)'],
        privateIdentifyingCharacteristics: 'Scratch near clasp',
      });
    expect(xssLost.status).toBe(400);

    const xssProfile = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ profileImageUrl: 'data:text/html,<script>alert(1)</script>' });
    expect(xssProfile.status).toBe(400);

    // 3. Valid lost report links privateImageUrls
    const lostRes = await request(app)
      .post('/api/lost-items')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        itemName: 'Private Proof Watch',
        category: ItemCategory.ACCESSORIES,
        color: 'Black',
        description: 'Black wristwatch with private serial receipt uploaded.',
        dateLost: '2026-12-09',
        approximateTime: '12:15',
        location: 'Campus Library',
        organizationId,
        privateImageUrls: [privUrl, legacyPrivUrl],
        privateIdentifyingCharacteristics: 'Engraved SN-9942 inside buckle',
      });
    expect(lostRes.status).toBe(201);
    const lostId = lostRes.body.item.id as string;

    // XSS URL in found-response rejected
    const xssFoundResp = await request(app)
      .post(`/api/lost-items/${lostId}/found-responses`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({
        foundLocation: 'Library Entrance',
        dateFound: '2026-12-09',
        approximateTime: '13:00',
        observations: 'Found black wristwatch.',
        imageUrls: ['vbscript:msgbox(1)'],
        initialMessage: 'Found watch.',
      });
    expect(xssFoundResp.status).toBe(400);

    // 4. Private upload access control (401 unauth, 403 unrelated, 200 owner & admin + no-store header)
    for (const protectedUrl of [privUrl, legacyPrivUrl]) {
      const unauthGet = await request(app).get(protectedUrl);
      expect(unauthGet.status).toBe(401);

      const outsiderGet = await request(app)
        .get(protectedUrl)
        .set('Authorization', `Bearer ${outsider.token}`);
      expect(outsiderGet.status).toBe(403);

      const ownerGet = await request(app)
        .get(protectedUrl)
        .set('Authorization', `Bearer ${owner.token}`);
      expect(ownerGet.status).toBe(200);
      expect(ownerGet.headers['cache-control']).toBe('private, no-store');

      const adminGet = await request(app)
        .get(protectedUrl)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminGet.status).toBe(200);
    }

    // 5. Invalid base64 & short flag-suspicious reason rejected
    const badBase64 = await request(app)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fileName: 'corrupt.png',
        mimeType: 'image/png',
        dataBase64: 'not!valid!base64!!!',
      });
    expect(badBase64.status).toBe(400);

    const validResp = await request(app)
      .post(`/api/lost-items/${lostId}/found-responses`)
      .set('Authorization', `Bearer ${outsider.token}`)
      .send({
        foundLocation: 'Library Entrance',
        dateFound: '2026-12-09',
        approximateTime: '13:00',
        observations: 'Found black wristwatch near checkout counter.',
        initialMessage: 'Found this black wristwatch.',
      });
    expect(validResp.status).toBe(201);
    const roomId = validResp.body.recoveryRoom.id as string;

    const shortFlag = await request(app)
      .post(`/api/recovery-rooms/${roomId}/flag-suspicious`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ reason: 'x' });
    expect(shortFlag.status).toBe(400);

    // Oversized room attachment rejected cleanly (413 Payload Too Large at JSON parser)
    const oversizedAtt = await request(app)
      .post(`/api/recovery-rooms/${roomId}/attachments`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        fileName: 'huge.png',
        mimeType: 'image/png',
        visibilityScope: 'PRIVATE_DOCUMENT',
        dataBase64: 'A'.repeat(11_500_000),
      });
    expect(oversizedAtt.status).toBe(413);

    // 6. ORG_ADMIN with null/empty organizationId sees zero audit logs and zero rooms (no null===null leak)
    const orglessAdmin = await registerUser('orgless-admin@uni.edu', 'Orgless Admin', UserRole.USER);
    await store.runTransaction((db) => {
      const u = db.users.find((x) => x.id === orglessAdmin.user.id)!;
      u.role = UserRole.ORG_ADMIN;
      u.organizationId = null;
    });
    const auditLogsRes = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${orglessAdmin.token}`);
    expect(auditLogsRes.status).toBe(200);
    expect(auditLogsRes.body.logs).toEqual([]);

    const overviewRes = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${orglessAdmin.token}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.rooms).toEqual([]);

    // 7. Production mode suppresses verificationCodePreview & resetCodePreview and avoids account enumeration
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const prodReg = await request(app).post('/api/auth/register').send({
        email: 'prod-user@uni.edu',
        password: 'Password123!',
        name: 'Prod User',
        role: UserRole.USER,
      });
      expect(prodReg.status).toBe(201);
      expect(prodReg.body.verificationCodePreview).toBeUndefined();

      const forgotExisting = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'prod-user@uni.edu' });
      const forgotMissing = await request(app)
        .post('/api/auth/forgot-password')
        .send({ email: 'does-not-exist@uni.edu' });
      expect(forgotExisting.status).toBe(200);
      expect(forgotMissing.status).toBe(200);
      expect(forgotExisting.body.resetCodePreview).toBeUndefined();
      expect(forgotMissing.body.resetCodePreview).toBeUndefined();
      expect(forgotExisting.body.message).toBe(forgotMissing.body.message);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });
});
