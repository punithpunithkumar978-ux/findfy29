import crypto from 'crypto';
import path from 'path';

const runtimeFallbackSecret = crypto.randomBytes(32).toString('hex');

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  geminiApiKey: string;
  sessionSecret: string;
  appUrl: string;
  corsAllowedOrigins: string[];
  dataDir: string;
  uploadDir: string;
  firestoreProjectId: string;
  firestoreDatabaseId: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
}

function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'MY_SUPABASE_URL') return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function getServerConfig(): ServerConfig {
  const port = Number(process.env.PORT || 3000);
  const nodeEnv = process.env.NODE_ENV || 'development';
  const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
  const sessionSecret = (process.env.SESSION_SECRET || '').trim() || runtimeFallbackSecret;
  const appUrl = (process.env.APP_URL || 'http://localhost:3000').trim();
  const extraOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const dataDir = path.resolve(process.cwd(), process.env.DATA_DIR || 'data');
  const uploadDir = path.resolve(dataDir, 'uploads');
  const firestoreProjectId = (
    process.env.FIRESTORE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT ||
    ''
  ).trim();
  const firestoreDatabaseId = (process.env.FIRESTORE_DATABASE_ID || '').trim();
  const supabaseUrl = normalizeSupabaseUrl(process.env.SUPABASE_URL || '');
  const rawSupabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const supabaseServiceRoleKey =
    rawSupabaseKey === 'MY_SUPABASE_SERVICE_ROLE_KEY' ? '' : rawSupabaseKey;

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    nodeEnv,
    geminiApiKey: geminiApiKey === 'MY_GEMINI_API_KEY' ? '' : geminiApiKey,
    sessionSecret,
    appUrl,
    corsAllowedOrigins: Array.from(
      new Set([
        'http://localhost:3000',
        'http://127.0.0.1:3000',
        appUrl,
        ...extraOrigins,
      ].filter((o) => o && o !== 'MY_APP_URL'))
    ),
    dataDir,
    uploadDir,
    firestoreProjectId,
    firestoreDatabaseId,
    supabaseUrl,
    supabaseServiceRoleKey,
  };
}
