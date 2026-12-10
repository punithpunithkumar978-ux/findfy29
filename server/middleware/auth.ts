import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { getServerConfig } from '../config/env.ts';
import { store, toSafeUser } from '../db/store.ts';
import { SafeUser, UserRole } from '../../src/types/domain.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: SafeUser | null;
}

interface TokenPayload {
  sub: string;
  iat: number;
  exp: number;
}

const TOKEN_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export function signAuthToken(userId: string): string {
  const { sessionSecret } = getServerConfig();
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    sub: userId,
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', sessionSecret)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encodedPayload, sig] = parts;
    const { sessionSecret } = getServerConfig();
    const expectedSig = crypto
      .createHmac('sha256', sessionSecret)
      .update(encodedPayload)
      .digest('base64url');

    const sigBuf = Buffer.from(sig, 'utf-8');
    const expectedBuf = Buffer.from(expectedSig, 'utf-8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf-8')) as TokenPayload;
    if (!decoded.sub || typeof decoded.exp !== 'number') return null;
    if (Math.floor(Date.now() / 1000) >= decoded.exp) return null;
    return decoded;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    req.authUser = null;
    next();
    return;
  }
  const payload = verifyAuthToken(token);
  if (!payload) {
    req.authUser = null;
    next();
    return;
  }
  const user = store.snapshot().users.find((u) => u.id === payload.sub);
  req.authUser = user ? toSafeUser(user) : null;
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return;
  }
  const user = store.snapshot().users.find((u) => u.id === payload.sub);
  if (!user) {
    res.status(401).json({ error: 'Authenticated user account no longer exists.' });
    return;
  }
  req.authUser = toSafeUser(user);
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Forbidden: insufficient role privileges.' });
      return;
    }
    next();
  };
}

export function canAccessOrganization(user: SafeUser, organizationId: string | null | undefined): boolean {
  if (user.role === UserRole.PLATFORM_ADMIN) return true;
  if (!organizationId) return false;
  if (user.organizationId === organizationId) return true;
  const org = store.snapshot().organizations.find((o) => o.id === organizationId);
  if (!org) return false;
  const isMember = store.snapshot().organizationMembers.some(
    (m) => m.organizationId === organizationId && m.userId === user.id
  );
  return isMember;
}
