import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { type AppRole, ForbiddenGoogleError, getOrCreateFirebaseUser } from '../db/queries.ts';

export interface SessionUser {
  userId: string;
  username: string;
  role: AppRole;
}

export interface AuthRequest extends Request {
  authUser?: SessionUser;
}

const SESSION_SECRET = process.env['SESSION_SECRET']?.trim() || randomBytes(32).toString('hex');

export function createSessionToken(user: SessionUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      userId: user.userId,
      username: user.username,
      role: user.role,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): SessionUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionUser & {
      exp: number;
    };
    if (!decoded.userId || !decoded.role || decoded.exp < Date.now()) return null;
    return { userId: decoded.userId, username: decoded.username, role: decoded.role };
  } catch {
    return null;
  }
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  const localUser = verifySessionToken(token);
  if (localUser) {
    req.authUser = localUser;
    next();
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email || decoded.email_verified === false) {
      res.status(403).json({ error: 'A verified Google email address is required.' });
      return;
    }
    const dbUser = await getOrCreateFirebaseUser(decoded.uid, decoded.email);
    req.authUser = {
      userId: dbUser.userId,
      username: dbUser.username,
      role: dbUser.role as AppRole,
    };
    next();
  } catch (error) {
    if (error instanceof ForbiddenGoogleError) {
      res.status(403).json({ error: error.message });
      return;
    }
    console.error('Error verifying auth token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const requireRole = (...roles: AppRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Forbidden: Insufficient permissions' });
      return;
    }
    next();
  };
};
