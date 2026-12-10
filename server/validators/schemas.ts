import { z } from 'zod';
import { ItemCategory, OrganizationType, UserRole, VerificationState } from '../../src/types/domain.ts';

export const CoordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const SafeMediaUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) => {
      if (!val) return false;
      if (/[\s<>"'`]/.test(val)) return false;
      if (val.startsWith('/api/uploads/') || val.startsWith('/src/assets/images/')) {
        return !val.includes('..');
      }
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'URL must be a safe upload path, bundled asset path, or HTTP(S) URL.' }
  );

export const RegisterSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(2).max(100),
  role: z.enum([UserRole.USER, UserRole.FINDER]).default(UserRole.USER),
  organizationId: z.string().trim().min(1).max(128).optional().nullable(),
  phone: z.string().trim().max(32).optional().nullable(),
  userType: z.enum(['Individual', 'Student', 'Organization', 'Company']).default('Individual'),
  profileImageUrl: SafeMediaUrlSchema.optional().nullable(),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().email().max(160),
});

export const ResetPasswordSchema = z.object({
  email: z.string().trim().email().max(160),
  resetToken: z.string().trim().min(6).max(128),
  newPassword: z.string().min(8).max(128),
});

export const VerifyEmailSchema = z.object({
  verificationToken: z.string().trim().min(6).max(128),
});

export const UpdateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(32).optional().nullable(),
  userType: z.enum(['Individual', 'Student', 'Organization', 'Company']).optional(),
  organizationId: z.string().trim().min(1).max(128).optional().nullable(),
  profileImageUrl: SafeMediaUrlSchema.optional().nullable(),
});

export const LoginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});

export const BootstrapAdminSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(10).max(128),
  name: z.string().trim().min(2).max(100),
});

export const UploadImageSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  dataBase64: z.string().min(16).max(8_000_000),
  visibility: z.enum(['public', 'private']).default('public'),
});

export const UploadRecoveryAttachmentSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.enum([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    'audio/webm',
    'audio/ogg',
  ]),
  visibilityScope: z.enum([
    'PUBLIC_ITEM',
    'PRIVATE_VERIFICATION_PHOTO',
    'PRIVATE_DOCUMENT',
  ]),
  dataBase64: z.string().min(16).max(10_000_000),
});

const DateRegex = /^\d{4}-\d{2}-\d{2}$/;
const TimeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const VisionPreviewSchema = z.object({
  imageUrls: z.array(SafeMediaUrlSchema).min(1).max(5),
  hintName: z.string().trim().max(120).optional(),
  category: z.nativeEnum(ItemCategory).optional(),
  notes: z.string().trim().max(600).optional(),
});

export const TypingSignalSchema = z.object({
  isTyping: z.boolean(),
});

const OptionalOrgIdSchema = z
  .string()
  .trim()
  .max(128)
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null));

export const CreateLostItemSchema = z.object({
  itemName: z.string().trim().min(2).max(120),
  category: z.nativeEnum(ItemCategory),
  brand: z.string().trim().max(80).default('Unknown'),
  model: z.string().trim().max(80).optional(),
  color: z.string().trim().min(2).max(50),
  shape: z.string().trim().max(80).optional(),
  distinguishingFeatures: z.string().trim().max(300).optional(),
  additionalInfo: z.string().trim().max(800).optional(),
  description: z.string().trim().min(10).max(1500),
  dateLost: z.string().regex(DateRegex, 'Date must be YYYY-MM-DD'),
  approximateTime: z.string().regex(TimeRegex, 'Time must be HH:MM (24h)'),
  location: z.string().trim().min(2).max(160),
  organizationId: OptionalOrgIdSchema,
  coordinates: CoordinatesSchema.nullable().optional(),
  imageUrls: z.array(SafeMediaUrlSchema).max(5).default([]),
  privateImageUrls: z.array(SafeMediaUrlSchema).max(5).default([]),
  privateIdentifyingCharacteristics: z.string().trim().min(5).max(1200),
});

export const CreateFoundItemSchema = z.object({
  itemName: z.string().trim().min(2).max(120),
  category: z.nativeEnum(ItemCategory),
  brand: z.string().trim().max(80).default('Unknown'),
  color: z.string().trim().min(2).max(50),
  shape: z.string().trim().max(80).optional(),
  publicDescription: z.string().trim().min(10).max(1500),
  foundLocation: z.string().trim().min(2).max(160),
  dateFound: z.string().regex(DateRegex, 'Date must be YYYY-MM-DD'),
  approximateTime: z.string().regex(TimeRegex, 'Time must be HH:MM (24h)'),
  organizationId: OptionalOrgIdSchema,
  coordinates: CoordinatesSchema.nullable().optional(),
  imageUrls: z.array(SafeMediaUrlSchema).max(5).default([]),
  custodyLocation: z.string().trim().min(2).max(200),
  privateDistinguishingCharacteristics: z.string().trim().min(5).max(1200),
});

export const CreateFoundResponseSchema = z.object({
  foundLocation: z.string().trim().min(2).max(180),
  dateFound: z.string().regex(DateRegex, 'Date must be YYYY-MM-DD'),
  approximateTime: z.string().regex(TimeRegex, 'Time must be HH:MM (24h)'),
  coordinates: CoordinatesSchema.nullable().optional(),
  itemCondition: z.enum(['Mint', 'Good', 'Fair', 'Damaged', 'Unknown']).default('Good'),
  observations: z.string().trim().min(8).max(1500),
  supportingNotes: z.string().trim().max(1000).default(''),
  initialMessage: z.string().trim().min(4).max(1000),
  imageUrls: z.array(SafeMediaUrlSchema).max(5).default([]),
  brandObserved: z.string().trim().max(80).default('Unknown'),
  colorObserved: z.string().trim().max(50).default(''),
  custodyLocation: z.string().trim().max(200).default('Safe custody with finder until handover'),
});

export const SendRecoveryMessageSchema = z.object({
  messageType: z.enum(['TEXT', 'IMAGE', 'DOCUMENT', 'AUDIO']).default('TEXT'),
  body: z.string().trim().min(1).max(2000),
  attachmentIds: z.array(z.string().trim().max(128)).max(5).default([]),
});

export const SubmitVerificationEvidenceSchema = z.object({
  evidenceType: z.enum([
    'OLD_PHOTO',
    'PURCHASE_RECEIPT',
    'WARRANTY_DOC',
    'SERIAL_EVIDENCE',
    'UNIQUE_STICKER',
    'IDENTIFYING_MARK',
    'ACCESSORY',
    'OTHER',
  ]),
  description: z.string().trim().min(6).max(1200),
  attachmentId: z.string().trim().max(128).nullable().optional(),
});

export const ReviewEvidenceSchema = z.object({
  decision: z.enum(['APPROVED', 'ADDITIONAL_EVIDENCE_REQUIRED', 'REJECTED']),
  reviewNotes: z.string().trim().min(3).max(800),
});

export const AssistantActionSchema = z.object({
  action: z.enum(['GUIDE', 'SUMMARIZE', 'CHECK_MISSING', 'HANDOVER_ADVICE']).default('GUIDE'),
  question: z.string().trim().max(500).optional(),
});

export const VideoSignalSchema = z.object({
  action: z.enum(['START_CALL', 'ACCEPT_CALL', 'REJECT_CALL', 'ICE_CANDIDATE', 'END_CALL']),
  callId: z.string().trim().max(128).optional(),
  sdp: z.string().max(40_000).optional(),
  candidate: z.string().max(4_000).optional(),
});

export const ProposeCollectionSchema = z.object({
  collectionLocation: z.string().trim().min(3).max(200),
  collectionLocationType: z.enum([
    'COLLEGE_SECURITY',
    'UNIVERSITY_LOST_FOUND',
    'ORG_RECEPTION',
    'AIRPORT_DESK',
    'PUBLIC_COUNTER',
  ]),
  collectionInstructions: z.string().trim().min(5).max(800),
  availableDates: z.string().trim().min(3).max(200),
  availableTimeSlots: z.string().trim().min(3).max(200),
  safeContactMethod: z.string().trim().min(3).max(200),
  authorizedHandoverPerson: z.string().trim().min(2).max(140),
  handoverInstructions: z.string().trim().min(3).max(800),
});

export const RespondCollectionSchema = z.object({
  decision: z.enum(['ACCEPTED', 'CHANGES_REQUESTED']),
  ownerNotes: z.string().trim().max(600).default(''),
});

export const ConfirmHandoverPartySchema = z.object({
  confirmationText: z.string().trim().min(3).max(300).optional(),
});

export const ApproveRecoverySessionSchema = z.object({
  reviewNotes: z.string().trim().min(3).max(800).default('Initial AI analysis and verification requirements reviewed and approved.'),
});

export const SubmitRecoveryFeedbackSchema = z.object({
  overallRating: z.number().int().min(1).max(5),
  counterpartFeedback: z.string().trim().min(3).max(800),
  platformFeedback: z.string().trim().min(3).max(800),
  improvementSuggestions: z.string().trim().max(800).optional().default(''),
  thankYouMessage: z.string().trim().max(800).default(''),
  isPublicAppreciation: z.boolean().default(false),
  allowItemPhotoPublic: z.boolean().default(false),
});

export const RequestVerificationSchema = z.object({
  matchCandidateId: z.string().trim().min(1).max(128),
});

export const SubmitVerificationAnswersSchema = z.object({
  answers: z.record(z.string().min(1).max(64), z.string().trim().min(1).max(600)),
});

export const AdminVerificationDecisionSchema = z.object({
  decision: z.enum([
    VerificationState.APPROVED,
    VerificationState.REJECTED,
    VerificationState.ADDITIONAL_EVIDENCE_REQUIRED,
  ]),
  reviewNotes: z.string().trim().min(3).max(800),
});

export const ScheduleHandoverSchema = z.object({
  handoverLocation: z.string().trim().min(3).max(200),
  handoverScheduledAt: z.string().trim().min(8).max(64),
});

export const ConfirmRecoverySchema = z.object({
  notes: z.string().trim().max(600).default('Identity verified and item returned to rightful owner.'),
});

export const CreateOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.nativeEnum(OrganizationType),
  city: z.string().trim().min(2).max(80),
  crossOrgSearchAuthorized: z.boolean().default(false),
});

export const UpdateOrganizationSchema = z.object({
  crossOrgSearchAuthorized: z.boolean().optional(),
  authorizedPartnerOrgIds: z.array(z.string().trim().min(1).max(128)).max(30).optional(),
});

export const AddOrgMemberSchema = z.object({
  email: z.string().trim().email().max(160),
  role: z.enum([UserRole.USER, UserRole.FINDER, UserRole.ORG_ADMIN]),
});

export const FlagSuspiciousSchema = z.object({
  reason: z.string().trim().min(3).max(300).default('Suspicious activity reported'),
});

export const PaginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  organizationId: z.string().trim().max(128).optional(),
  category: z.string().trim().max(64).optional(),
  location: z.string().trim().max(120).optional(),
  listingType: z.enum(['ALL', 'LOST', 'FOUND']).optional(),
  search: z.string().trim().max(120).optional(),
  sort: z.enum(['latest', 'newest', 'recently_reported', 'nearby']).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});
