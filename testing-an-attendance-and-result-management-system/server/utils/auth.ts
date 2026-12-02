import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from '../db/schema.ts';

const RUNTIME_JWT_FALLBACK = crypto.randomBytes(32).toString('hex');

export function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : RUNTIME_JWT_FALLBACK;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derivedBuf.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, originalBuf);
}

export interface JwtUserPayload {
  userId: number;
  email: string;
  fullName: string;
  roleSlug: string;
  roleName: string;
}

export function signToken(payload: JwtUserPayload): string {
  const expiresIn = (process.env.JWT_EXPIRES_IN || '8h') as jwt.SignOptions['expiresIn'];
  return jwt.sign(payload, getJwtSecret(), { expiresIn });
}

export function verifyToken(token: string): JwtUserPayload {
  return jwt.verify(token, getJwtSecret()) as JwtUserPayload;
}

export interface AuthenticatedRequest extends Request {
  user?: JwtUserPayload;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
  }
  const token = header.slice(7).trim();
  try {
    const decoded = verifyToken(token);
    const db = getDb();
    const dbUser = db.prepare('SELECT id, is_active FROM users WHERE id = ?').get(decoded.userId) as
      | { id: number; is_active: number }
      | undefined;
    if (!dbUser || dbUser.is_active !== 1) {
      return res.status(401).json({ error: 'Account is inactive or no longer exists.' });
    }
    req.user = decoded;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function requireRoles(...allowedSlugs: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedSlugs.includes(req.user.roleSlug)) {
      return res.status(403).json({
        error: `Access denied. Required role: ${allowedSlugs.join(' or ')}.`,
      });
    }
    return next();
  };
}

export function recordAuditLog(params: {
  userId?: number | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: string;
  ipAddress?: string;
  status?: 'Success' | 'Failure';
}) {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO audit_logs (user_id, actor_email, actor_role, action, entity_type, entity_id, details, ip_address, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      params.userId ?? null,
      params.actorEmail,
      params.actorRole,
      params.action,
      params.entityType,
      params.entityId != null ? String(params.entityId) : null,
      params.details ?? '',
      params.ipAddress ?? '127.0.0.1',
      params.status ?? 'Success'
    );
  } catch {
    // Audit logging should not crash primary flow if DB is shutting down
  }
}
