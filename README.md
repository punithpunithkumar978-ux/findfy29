# FINDLY AI — Competition Edition

**"LOST SOMETHING? LET AI FIND IT."**

FINDLY AI is an intelligent, multi-organization Lost & Found investigation platform powered by Google Gemini and five collaborative backend AI agents.

---

## 1. Project Overview
FINDLY AI connects individuals who lose personal belongings with finders across universities, colleges, schools, hospitals, airports, corporate campuses, shopping malls, and event venues. Rather than relying on manual bulletin boards or exposing sensitive item details publicly, FINDLY AI orchestrates automated image understanding, weighted multi-signal matching, geographic and timestamp scoring, private ownership verification, and human-approved recovery workflows.

## 2. Problem Statement
Develop an AI-powered Lost & Found platform that intelligently matches lost and found items using images, descriptions, timestamps, and locations. The system autonomously identifies potential matches, verifies ownership through relevant questions, notifies users, and facilitates item recovery through an agentic workflow.

## 3. Solution
FINDLY AI separates public item metadata from private identifying traits, publishes sanitized lost-item listings to the public **"LOST AROUND YOU"** community feed, orchestrates a five-agent investigation pipeline whenever a report or `"I Found This Item"` response is submitted, opens isolated **Private AI Recovery Rooms (`FR-2026-XXX`)** per finder/match pair, supports SSE real-time chat + authenticated proof uploads + optional WebRTC video checks + Gemini Verification Assistant guidance, enforces authorized administrator sign-off before safe collection scheduling with pickup PINs, and completes **dual-party handover confirmation** before recording public thank-you appreciations.

## 4. Architecture
- **Frontend (`src/`)**: React 19, TypeScript (strict mode), Vite, Tailwind CSS v4, React Router, Lucide React, Recharts. Includes the public `"LOST AROUND YOU"` community feed (`LandingPage.tsx`), `FoundResponseModal`, `RecoveryRoomsListPage`, full `RecoveryRoomPage` workspace (SSE chat, WebRTC signaling, evidence verification, AI Verification Assistant sidebar, collection coordination, dual-party handover), User Dashboard summary, Notification deep-links, and Admin Oversight Console.
- **Backend (`server/`)**: Node.js, Express, TypeScript, Zod request validation, HMAC-SHA256 Bearer authentication, scrypt password hashing, path-confined image & private room attachment uploads (`<= 5 MB` public / `<= 8 MB` private room attachments with magic-byte verification), SSE event bus (`server/services/realtimeBus.ts`), Recovery Room state machine (`server/services/recoveryRoomService.ts`), and Firestore persistence with in-memory fallback (`server/db/firestoreRepository.ts`, `server/db/store.ts`).
- **Shared Domain Types (`src/types/domain.ts`)**: End-to-end typed models across frontend, API controllers, and agents.

## 5. Technology Stack
- **Frontend**: React, TypeScript, Vite, Tailwind CSS, React Router, Lucide React, Recharts, WebRTC (`RTCPeerConnection`), Fetch `ReadableStream` SSE client.
- **Backend**: Node.js, Express, TypeScript, Zod, CORS, Express Rate Limit, Server-Sent Events (SSE).
- **AI & Cloud**: Google Gemini API (`@google/genai` using `gemini-4-hydrogen`), Docker, Google Cloud Run.
- **Testing**: Vitest, React Testing Library, Supertest.

## 6. AI Agent Descriptions
1. **Vision Detective (`server/agents/visionDetective.ts`)**: Extracts structured category, object type, brand, color, and visible features from item images via Gemini multimodal `responseSchema` with SHA-256 caching and deterministic fallback.
2. **Match Intelligence (`server/agents/matchIntelligence.ts`)**: Pre-filters by organization isolation and category compatibility, then computes a transparent weighted score:
   - Image similarity: **30%**
   - Description similarity: **25%**
   - Category match: **15%**
   - Location relevance: **15%**
   - Timestamp relevance: **10%**
   - Brand & color: **5%**
3. **Location Detective (`server/agents/locationDetective.ts`)**: Computes deterministic Haversine geographic distance (`km`), campus building proximity, and chronological timestamp alignment without inventing missing coordinates.
4. **Ownership Verifier (`server/agents/ownershipVerifier.ts`)**: Generates private non-leading verification questions from sealed distinguishing details, scores claimant responses and private proof attachments (`analyzeVerificationEvidenceWithGemini`), flags inconsistencies, provides contextual room guidance (`generateVerificationAssistantGuidance`), and requires authorized human administrator sign-off.
5. **Chief Detective (`server/agents/orchestrator.ts`)**: Coordinates report and `"I Found This Item"` response pipelines, persists `agentExecutions` and `agentMessages`, opens investigations (`INV-...`) and private Recovery Rooms (`FR-2026-...`), and dispatches deep-linked notifications.

## 7. Google Services Integration
- **Google Gemini API (`server/services/geminiService.ts`)**: Server-side `@google/genai` client (`gemini-4-hydrogen`) for multimodal image analysis, semantic description comparison, verification question generation, answer consistency evaluation, private proof attachment evaluation, AI Verification Assistant room guidance, and investigation summaries. Automatically falls back to deterministic scoring if `GEMINI_API_KEY` is unconfigured or unavailable, and labels every output's `source` (`gemini` vs `deterministic_fallback`).
- **Google Cloud Run (`Dockerfile`, `/health`, graceful shutdown)**: Production multi-stage container listening on `PORT`, serving bundled frontend static assets, REST API endpoints, and SSE streams from a single service.
- **Google Cloud Firestore (`server/db/firestoreRepository.ts`, `server/db/store.ts`)**: Primary persistence layer via `@google-cloud/firestore` so submitted users, organizations, items, matches, notifications, and agent activity logs persist across Cloud Run restarts. When Firestore is unavailable (e.g., local offline dev without GCP credentials), the server logs a clear warning and activates the in-memory repository fallback.
- **Google Cloud Logging (`server/services/logger.ts`)**: Structured JSON severity/component logging in production and Cloud Run (`K_SERVICE`) environments for observability without exposing sensitive credentials.

## 8. Key Community & Recovery Room Workflows
- **User Accounts, Verification & Profile Activity (`/api/auth/*`, `/api/profile/*`)**: Registration supports optional phone, user type (`Individual`, `Student`, `Organization`, `Company`), and profile photo, plus email verification (`POST /api/auth/verify-email`, `POST /api/auth/resend-verification`), password reset (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`), editable profiles (`PATCH /api/profile`), and personal activity tracking (`GET /api/profile/activity`).
- **Public Community Feed (`GET /api/community/lost-feed`, `GET /api/lost-items/:id/public`)**: Publishes non-sensitive fields (`itemName`, `category`, `brand`, `model`, `color`, `location`, `dateLost`, `approximateTime`, `organizationName`, `reporterDisplayName`, `responseCount`, `recoveryStatus`) with search, category tabs, `Recently Reported`/`Nearby` distance sorting, and **COMMUNITY SUCCESS STORIES**. Never leaks `privateIdentifyingCharacteristics`, `privateImageUrls`, or verification answers.
- **Found Item Response (`POST /api/lost-items/:id/found-responses`)**: Allows community members to upload multi-photo evidence, `itemCondition` (`Mint`, `Good`, `Fair`, `Damaged`, `Unknown`), found location/timestamp, observations, and an initial message; runs all 5 AI agents, updates response counts without auto-closing the item, notifies the original reporter, and opens an isolated `RecoveryRoom` per responder (`sessionApproved: false` initially).
- **Private AI Recovery Sessions (`/api/recovery-rooms/:id/*`)**: Participant/admin-isolated rooms enforce initial verification approval (`POST /api/recovery-rooms/:id/approve-session` or evidence/Q&A review) before unlocking SSE chat (`/stream`, `/messages`, `/messages/read`), private attachments (`/attachments`, `/attachments/:attId/file`), and WebRTC peer-to-peer signaling (`/video/signal`). Also includes Gemini Verification Assistant (`/assistant`), safe public collection proposals & pickup PINs (`/collection`, `/collection/respond`), dual-party handover confirmation (`/confirm-handover`), suspicious room flagging (`/flag-suspicious`), and recovery experience + improvement feedback (`/feedback`).

## 9. Getting Started
The application starts **completely empty** with zero pre-stored, seeded, or sample items, users, organizations, matches, notifications, or agent logs—only real data submitted after startup is stored.

```bash
npm install
cp .env.example .env
npm run dev
```
The development server runs at `http://localhost:3000`. Create an account via `/auth` (or claim the first administrator account via `Claim Admin`) to begin submitting lost or found reports.

## 10. Environment Variables
| Variable | Purpose |
| :--- | :--- |
| `GEMINI_API_KEY` | Server-side Gemini API key (configured via Secrets; never exposed to client). |
| `PORT` | HTTP listening port (defaults to `3000`; Cloud Run injects `8080`). |
| `APP_URL` | Public deployment URL for CORS allowlisting. |
| `CORS_ALLOWED_ORIGINS` | Optional comma-separated additional allowed origins. |
| `SESSION_SECRET` | Optional HMAC signing secret (falls back to runtime CSPRNG key if unset). |
| `FIRESTORE_PROJECT_ID` | Optional GCP project ID for Firestore primary storage (uses ADC default on Cloud Run). |
| `FIRESTORE_DATABASE_ID` | Optional Firestore database ID (defaults to `(default)`). |
| `SUPABASE_URL` | Optional Supabase project URL (`https://<project-ref>.supabase.co`) to use Supabase as primary store. |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional server-side Supabase `service_role` or `sb_secret_...` key (never expose to client or use `sb_publishable_`). |

### Supabase Persistence Setup
1. Create the backing table and enable RLS by running [`supabase/schema.sql`](supabase/schema.sql) in your Supabase **SQL Editor**.
2. Set `SUPABASE_URL` and your server-side `SUPABASE_SERVICE_ROLE_KEY` (the `service_role` / `sb_secret_...` key, not the publishable key) in `.env` or AI Studio Secrets.
3. Verify the active storage backend via `GET /api/health` (`"storageMode": "supabase"`).

## 11. Testing Instructions
```bash
npm test
npm run lint
```
Tests run via Vitest, Supertest, and React Testing Library without calling external paid AI APIs.

## 12. Cloud Run & Vercel Deployment Instructions

### Vercel (GitHub + Supabase)
Vercel configuration (`vercel.json`) and the Express serverless entry point (`api/index.ts`) route all `/api/*` requests to the backend and SPA routes to `dist/index.html`.
1. Connect your GitHub repository to Vercel (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
2. Add these **Environment Variables** in Vercel Project Settings:
   - `SUPABASE_URL` (`https://<project-ref>.supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY` (your server-side `sb_secret_...` / `service_role` key — never `sb_publishable_`)
   - `GEMINI_API_KEY` (optional for Gemini AI vision/reasoning; deterministic fallback runs if omitted)
   - `SESSION_SECRET` (recommended 32+ character random string for auth token signing)
3. Ensure you have run `supabase/schema.sql` in your Supabase **SQL Editor**, then redeploy and verify `GET /api/health` returns `"storageMode": "supabase"`.

### Google Cloud Run
```bash
gcloud builds submit --tag gcr.io/PROJECT_ID/findly-ai
gcloud run deploy findly-ai \
  --image gcr.io/PROJECT_ID/findly-ai \
  --platform managed \
  --allow-unauthenticated \
  --set-secrets GEMINI_API_KEY=GEMINI_API_KEY:latest
```
Verify readiness with `GET /health`.

## 13. Security, Performance & Accessibility
- `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are read strictly server-side (`server/config/env.ts`) and never bundled into client code.
- Passwords are hashed with `scrypt` + per-user random salt and verified using `crypto.timingSafeEqual`. Verification/reset preview codes are suppressed in production builds (`NODE_ENV === 'production'`).
- Bearer session tokens are HMAC-SHA256 signed and held in React memory only (not `localStorage`, and never passed in query URLs).
- Private identifying characteristics, verification reference answers, and private proof images (`PRV-*` prefix and `privateImageUrls`) are isolated from public feeds; private image downloads enforce authenticated ownership/admin authorization (`401`/`403`) with `Cache-Control: private, no-store`.
- Media URLs and user-supplied links are validated against `SafeMediaUrlSchema` (rejecting `javascript:`, `data:`, `vbscript:`, and traversal segments), and uploaded files require valid MIME types, matching extensions, binary magic bytes, and strict byte caps.
- Ownership decisions, evidence approvals, and oversight actions require server-verified `ORG_ADMIN` (with non-empty tenant org verification) or `PLATFORM_ADMIN` authorization, and final Recovery Room closure requires confirmed sign-off by both owner and finder.
- Frontend routes use `React.lazy()` code-splitting and shared upload helpers (`src/services/uploadClient.ts`), and interactive components follow WCAG 2.2 AA semantics (Modal/drawer focus management, ARIA pressed/selected/current states, breadcrumb landmarks, table `<caption>` and `<th scope="col">`, and high-contrast inputs).

