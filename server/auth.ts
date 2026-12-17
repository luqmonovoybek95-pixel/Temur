import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from './db.ts';
import type { UserAccount, UserRole } from '../src/types/index.ts';

export const SESSION_COOKIE_NAME = 'syt_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOCKOUT_MAX_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

export interface SessionPayload {
  id: string;
  userId: string;
  texnikumId: string;
  login: string;
  fullName: string;
  role: UserRole;
  linkedEntityId?: string;
  mustChangePassword?: boolean;
  createdAt: number;
  expiresAt: number;
}

export interface AuthedRequest extends Request {
  session?: SessionPayload;
}

// Scrypt password hashing
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | undefined): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function timingSafeStringMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateTempPassword(length = 10): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const xfProto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim();
  return req.secure || xfProto === 'https';
}

export function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (https) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export async function createSession(user: UserAccount): Promise<{ rawToken: string; session: SessionPayload }> {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const sessionId = hashSessionToken(rawToken);
  const now = Date.now();
  const session: SessionPayload = {
    id: sessionId,
    userId: user.id,
    texnikumId: user.texnikumId || 'tex-syt',
    login: user.login,
    fullName: user.fullName,
    role: user.role,
    linkedEntityId: user.linkedEntityId,
    mustChangePassword: Boolean(user.mustChangePassword),
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  await db.collection('sessions').doc(sessionId).set(session);
  return { rawToken, session };
}

export async function getSessionFromRequest(req: Request): Promise<SessionPayload | null> {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const sessionId = hashSessionToken(rawToken);
  const db = getDb();
  const snap = await db.collection('sessions').doc(sessionId).get();
  if (!snap.exists) return null;
  const session = snap.data() as SessionPayload;
  if (!session.expiresAt || session.expiresAt < Date.now()) {
    await db.collection('sessions').doc(sessionId).delete().catch(() => {});
    return null;
  }
  return session;
}

export async function deleteSessionFromRequest(req: Request): Promise<void> {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return;
  const sessionId = hashSessionToken(rawToken);
  const db = getDb();
  await db.collection('sessions').doc(sessionId).delete().catch(() => {});
}

export async function updateSessionFlag(sessionId: string, mustChangePassword: boolean): Promise<void> {
  const db = getDb();
  await db.collection('sessions').doc(sessionId).set({ mustChangePassword }, { merge: true });
}

export async function deleteSessionsByUserIds(userIds: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;
  const db = getDb();
  for (const uid of uniqueIds) {
    const snap = await db.collection('sessions').where('userId', '==', uid).get();
    if (!snap.empty) {
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = db.batch();
        snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
  }
}

// Login lockout (5 consecutive failed attempts -> 15 min block)
function attemptDocId(texnikumId: string, login: string): string {
  return crypto
    .createHash('sha256')
    .update(`${texnikumId}::${login.toLowerCase().trim()}`)
    .digest('hex');
}

export async function checkLoginLockout(
  texnikumId: string,
  login: string
): Promise<{ locked: boolean; remainingMinutes: number }> {
  const db = getDb();
  const id = attemptDocId(texnikumId, login);
  const snap = await db.collection('loginAttempts').doc(id).get();
  if (!snap.exists) return { locked: false, remainingMinutes: 0 };
  const data = snap.data() as { count: number; lockedUntil?: number };
  if (data.lockedUntil && data.lockedUntil > Date.now()) {
    const remainingMinutes = Math.max(1, Math.ceil((data.lockedUntil - Date.now()) / 60000));
    return { locked: true, remainingMinutes };
  }
  return { locked: false, remainingMinutes: 0 };
}

export async function recordFailedLogin(
  texnikumId: string,
  login: string
): Promise<{ locked: boolean; attemptsLeft: number; remainingMinutes: number }> {
  const db = getDb();
  const id = attemptDocId(texnikumId, login);
  const ref = db.collection('loginAttempts').doc(id);
  const snap = await ref.get();
  const now = Date.now();
  let count = 1;

  if (snap.exists) {
    const prev = snap.data() as { count: number; lockedUntil?: number };
    if (prev.lockedUntil && prev.lockedUntil <= now) {
      count = 1;
    } else {
      count = (prev.count || 0) + 1;
    }
  }

  if (count >= LOCKOUT_MAX_ATTEMPTS) {
    const lockedUntil = now + LOCKOUT_DURATION_MS;
    await ref.set({ id, count, lastAttemptAt: now, lockedUntil });
    return { locked: true, attemptsLeft: 0, remainingMinutes: 15 };
  }

  await ref.set({ id, count, lastAttemptAt: now, lockedUntil: null });
  return {
    locked: false,
    attemptsLeft: LOCKOUT_MAX_ATTEMPTS - count,
    remainingMinutes: 0,
  };
}

export async function clearFailedLogins(texnikumId: string, login: string): Promise<void> {
  const db = getDb();
  const id = attemptDocId(texnikumId, login);
  await db.collection('loginAttempts').doc(id).delete().catch(() => {});
}

// Middleware: require authenticated session + CSRF verification on mutations
export function verifyCsrfIfMutation(req: Request): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    if (!verifyCsrfIfMutation(req)) {
      return res.status(403).json({
        success: false,
        error: 'Xavfsizlik tekshiruvi muvaffaqiyatsiz tugadi (CSRF).',
      });
    }
    const session = await getSessionFromRequest(req);
    if (!session) {
      return res.status(401).json({
        success: false,
        error: 'Sessiya muddati tugagan yoki tizimga kirmagansiz. Qaytadan kiring.',
      });
    }
    req.session = session;
    next();
  } catch (err) {
    console.error('[AUTH MIDDLEWARE ERROR]', err);
    return res.status(500).json({
      success: false,
      error: 'Sessiyani tekshirishda server xatoligi yuz berdi.',
    });
  }
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const session = req.session;
    if (!session) {
      return res.status(401).json({ success: false, error: 'Avtorizatsiya talab qilinadi.' });
    }
    if (!allowedRoles.includes(session.role)) {
      return res.status(403).json({
        success: false,
        error: 'Sizda ushbu amalni bajarish uchun yetarli huquq yo‘q.',
      });
    }
    next();
  };
}

export function sanitizeUserForClient(u: UserAccount): UserAccount {
  const { passwordHash: _ignored, ...rest } = u;
  return rest;
}
