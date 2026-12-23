import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { officers, users } from '../db/schema.ts';

export interface AppUserRecord {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  mobile: string | null;
  role: string;
  officer?: {
    id: number;
    badgeNumber: string;
    stationName: string;
    rank: string;
    zone: string;
    isActive: boolean;
  } | null;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  appUser?: AppUserRecord;
}

export async function syncUserFromToken(decoded: DecodedIdToken): Promise<AppUserRecord> {
  const email = decoded.email ?? `${decoded.uid}@unknown.local`;
  const displayName =
    typeof decoded.name === 'string' && decoded.name.trim()
      ? decoded.name.trim()
      : email.split('@')[0];

  try {
    const upserted = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email,
        fullName: displayName,
        role: 'user',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();

    const userRow = upserted[0];
    const [officerRow] = await db
      .select()
      .from(officers)
      .where(eq(officers.userId, userRow.id));

    return {
      id: userRow.id,
      uid: userRow.uid,
      email: userRow.email,
      fullName: userRow.fullName,
      mobile: userRow.mobile,
      role: officerRow?.isActive ? 'officer' : userRow.role,
      officer: officerRow ?? null,
    };
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Account synchronization failed. Please try again.', { cause: error });
  }
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.appUser = await syncUserFromToken(decoded);
  } catch {
    // Optional auth leaves req.user unset
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Please sign in first.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.appUser = await syncUserFromToken(decoded);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session.' });
  }
};

export const requireOfficer = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAuth(req, res, () => {
    if (!req.appUser || req.appUser.role !== 'officer' || !req.appUser.officer?.isActive) {
      res.status(403).json({
        error: 'Forbidden: Police Officer authorization is required for this action.',
      });
      return;
    }
    next();
  });
};
