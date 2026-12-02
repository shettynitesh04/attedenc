import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { getDb } from '../db/schema.ts';
import {
  hashPassword,
  verifyPassword,
  signToken,
  requireAuth,
  requireRoles,
  recordAuditLog,
  type AuthenticatedRequest,
} from '../utils/auth.ts';

const router = Router();

const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(4, 'Password is required'),
});

const registerSchema = z.object({
  full_name: z.string().min(2, 'Full name must be at least 2 characters').max(120),
  email: z.string().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  role_slug: z.enum(['student', 'faculty', 'tester']).optional().default('student'),
});

router.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials payload' });
  }

  const { email, password } = parsed.data;
  const db = getDb();

  const user = db
    .prepare(
      `SELECT u.*, r.slug as roleSlug, r.name as roleName, r.permissions_json as permissionsJson
       FROM users u JOIN roles r ON u.role_id = r.id
       WHERE lower(u.email) = lower(?)`
    )
    .get(email) as
    | {
        id: number;
        role_id: number;
        full_name: string;
        email: string;
        password_hash: string;
        is_active: number;
        failed_attempts: number;
        locked_until: string | null;
        roleSlug: string;
        roleName: string;
        permissionsJson: string;
      }
    | undefined;

  if (!user) {
    recordAuditLog({
      actorEmail: email,
      actorRole: 'anonymous',
      action: 'LOGIN_FAILED',
      entityType: 'users',
      details: 'Unknown email attempted sign-in',
      ipAddress: req.ip,
      status: 'Failure',
    });
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  if (user.is_active !== 1) {
    recordAuditLog({
      userId: user.id,
      actorEmail: user.email,
      actorRole: user.roleSlug,
      action: 'LOGIN_BLOCKED_INACTIVE',
      entityType: 'users',
      entityId: user.id,
      details: 'Deactivated account attempted sign-in',
      ipAddress: req.ip,
      status: 'Failure',
    });
    return res.status(403).json({ error: 'Account is deactivated. Contact Super Administrator.' });
  }

  if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
    return res.status(423).json({
      error: `Account temporarily locked due to repeated failed attempts until ${user.locked_until}.`,
    });
  }

  const valid = verifyPassword(password, user.password_hash);
  if (!valid) {
    const settingRow = db
      .prepare("SELECT value FROM academic_settings WHERE key = 'max_login_attempts'")
      .get() as { value: string } | undefined;
    const maxAttempts = Number(settingRow?.value || 5);
    const nextFailed = user.failed_attempts + 1;
    const lockedUntil =
      nextFailed >= maxAttempts ? new Date(Date.now() + 10 * 60 * 1000).toISOString() : null;

    db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ?, updated_at = datetime(\'now\') WHERE id = ?').run(
      nextFailed,
      lockedUntil,
      user.id
    );

    recordAuditLog({
      userId: user.id,
      actorEmail: user.email,
      actorRole: user.roleSlug,
      action: 'LOGIN_FAILED',
      entityType: 'users',
      entityId: user.id,
      details: `Invalid password attempt (${nextFailed}/${maxAttempts})`,
      ipAddress: req.ip,
      status: 'Failure',
    });

    return res.status(401).json({
      error: lockedUntil
        ? `Invalid credentials. Account locked for 10 minutes until ${lockedUntil}.`
        : `Invalid email or password. (${maxAttempts - nextFailed} attempts remaining)`,
    });
  }

  db.prepare(
    "UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
  ).run(user.id);

  const token = signToken({
    userId: user.id,
    email: user.email,
    fullName: user.full_name,
    roleSlug: user.roleSlug,
    roleName: user.roleName,
  });

  recordAuditLog({
    userId: user.id,
    actorEmail: user.email,
    actorRole: user.roleSlug,
    action: 'LOGIN_SUCCESS',
    entityType: 'users',
    entityId: user.id,
    details: 'Authenticated via JWT session',
    ipAddress: req.ip,
    status: 'Success',
  });

  return res.json({
    token,
    user: {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      roleSlug: user.roleSlug,
      roleName: user.roleName,
      permissions: JSON.parse(user.permissionsJson || '[]'),
    },
  });
});

router.post('/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
  }
  const { full_name, email, password, role_slug } = parsed.data;
  const db = getDb();

  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const role = db.prepare('SELECT id, name, slug FROM roles WHERE slug = ?').get(role_slug) as
    | { id: number; name: string; slug: string }
    | undefined;
  if (!role) {
    return res.status(400).json({ error: 'Invalid role selected.' });
  }

  const passHash = hashPassword(password);
  const result = db
    .prepare('INSERT INTO users (role_id, full_name, email, password_hash, is_active) VALUES (?, ?, ?, ?, 1)')
    .run(role.id, full_name.trim(), email.toLowerCase(), passHash);
  const newUserId = Number(result.lastInsertRowid);

  recordAuditLog({
    userId: newUserId,
    actorEmail: email,
    actorRole: role.slug,
    action: 'USER_REGISTER',
    entityType: 'users',
    entityId: newUserId,
    details: `Self-registered as ${role.name}`,
    ipAddress: req.ip,
  });

  return res.status(201).json({
    message: 'Registration successful. You can now sign in.',
    user: { id: newUserId, fullName: full_name.trim(), email: email.toLowerCase(), roleSlug: role.slug, roleName: role.name },
  });
});

router.post('/forgot-password', (req, res) => {
  const email = String(req.body?.email || '').trim();
  if (!email) return res.status(400).json({ error: 'Email is required.' });

  const db = getDb();
  const user = db.prepare('SELECT id, email, full_name FROM users WHERE lower(email) = lower(?)').get(email) as
    | { id: number; email: string; full_name: string }
    | undefined;

  if (!user) {
    return res.json({ message: 'If that email exists, a password reset code has been generated.' });
  }

  const resetToken = crypto.randomBytes(4).toString('hex').toUpperCase();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  db.prepare('UPDATE users SET reset_token = ?, reset_token_expires_at = ? WHERE id = ?').run(
    resetToken,
    expiresAt,
    user.id
  );

  recordAuditLog({
    userId: user.id,
    actorEmail: user.email,
    actorRole: 'user',
    action: 'PASSWORD_RESET_REQUESTED',
    entityType: 'users',
    entityId: user.id,
    details: 'Password reset token issued (15 min expiry)',
    ipAddress: req.ip,
  });

  // In this academic sandbox without SMTP, return resetCode for immediate QA verification
  return res.json({
    message: 'Password reset code generated (valid for 15 minutes).',
    resetCode: resetToken,
    expiresAt,
  });
});

router.post('/reset-password', (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    resetCode: z.string().min(4),
    newPassword: z.string().min(8, 'New password must be at least 8 characters'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset input' });
  }
  const { email, resetCode, newPassword } = parsed.data;
  const db = getDb();

  const user = db
    .prepare('SELECT id, email, reset_token, reset_token_expires_at FROM users WHERE lower(email) = lower(?)')
    .get(email) as
    | { id: number; email: string; reset_token: string | null; reset_token_expires_at: string | null }
    | undefined;

  if (
    !user ||
    !user.reset_token ||
    user.reset_token !== resetCode.trim().toUpperCase() ||
    !user.reset_token_expires_at ||
    new Date(user.reset_token_expires_at).getTime() < Date.now()
  ) {
    return res.status(400).json({ error: 'Invalid or expired reset code.' });
  }

  const newHash = hashPassword(newPassword);
  db.prepare(
    `UPDATE users
     SET password_hash = ?, reset_token = NULL, reset_token_expires_at = NULL, failed_attempts = 0, locked_until = NULL, updated_at = datetime('now')
     WHERE id = ?`
  ).run(newHash, user.id);

  recordAuditLog({
    userId: user.id,
    actorEmail: user.email,
    actorRole: 'user',
    action: 'PASSWORD_RESET_COMPLETED',
    entityType: 'users',
    entityId: user.id,
    details: 'Password reset successfully via token',
    ipAddress: req.ip,
  });

  return res.json({ message: 'Password updated successfully.' });
});

router.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const user = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.is_active, u.last_login_at, r.slug as roleSlug, r.name as roleName, r.permissions_json as permissionsJson
       FROM users u JOIN roles r ON u.role_id = r.id WHERE u.id = ?`
    )
    .get(req.user!.userId) as Record<string, unknown> | undefined;
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const studentProfile = db.prepare('SELECT id, student_uid, section_id FROM students WHERE user_id = ?').get(req.user!.userId);
  const facultyProfile = db.prepare('SELECT id, employee_code, department_id FROM faculty WHERE user_id = ?').get(req.user!.userId);

  return res.json({
    user: {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      roleSlug: user.roleSlug,
      roleName: user.roleName,
      lastLoginAt: user.last_login_at,
      permissions: JSON.parse(String(user.permissionsJson || '[]')),
      studentProfile: studentProfile || null,
      facultyProfile: facultyProfile || null,
    },
  });
});

router.post('/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'LOGOUT',
    entityType: 'users',
    entityId: req.user!.userId,
    details: 'User logged out cleanly',
    ipAddress: req.ip,
  });
  return res.json({ message: 'Logged out.' });
});

router.get('/login-history', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const isAdmin = ['super_admin', 'dept_admin', 'tester'].includes(req.user!.roleSlug);
  const rows = isAdmin
    ? db
        .prepare(
          `SELECT * FROM audit_logs WHERE action IN ('LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGIN_BLOCKED_INACTIVE', 'LOGOUT')
           ORDER BY created_at DESC LIMIT 50`
        )
        .all()
    : db
        .prepare(
          `SELECT * FROM audit_logs WHERE actor_email = ? AND action IN ('LOGIN_SUCCESS', 'LOGIN_FAILED', 'LOGOUT')
           ORDER BY created_at DESC LIMIT 25`
        )
        .all(req.user!.email);
  return res.json({ history: rows });
});

// Admin User & Permission Management
router.get('/users', requireAuth, requireRoles('super_admin', 'dept_admin'), (_req, res) => {
  const db = getDb();
  const users = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.is_active, u.failed_attempts, u.locked_until, u.last_login_at, u.created_at,
              r.id as role_id, r.name as role_name, r.slug as role_slug
       FROM users u JOIN roles r ON u.role_id = r.id ORDER BY u.id ASC`
    )
    .all();
  const roles = db.prepare('SELECT id, name, slug, description, permissions_json FROM roles ORDER BY id ASC').all();
  return res.json({ users, roles });
});

router.patch('/users/:id/status', requireAuth, requireRoles('super_admin'), (req: AuthenticatedRequest, res) => {
  const userId = Number(req.params.id);
  const isActive = req.body?.is_active ? 1 : 0;
  if (userId === req.user!.userId && isActive === 0) {
    return res.status(400).json({ error: 'You cannot deactivate your own active administrator account.' });
  }
  const db = getDb();
  db.prepare('UPDATE users SET is_active = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?').run(
    isActive,
    userId
  );
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: isActive ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
    entityType: 'users',
    entityId: userId,
    details: `Set account active=${isActive}`,
    ipAddress: req.ip,
  });
  return res.json({ message: `User ${isActive ? 'activated' : 'deactivated'} successfully.` });
});

router.patch('/users/:id/role', requireAuth, requireRoles('super_admin'), (req: AuthenticatedRequest, res) => {
  const userId = Number(req.params.id);
  const roleId = Number(req.body?.role_id);
  const db = getDb();
  const role = db.prepare('SELECT id, name FROM roles WHERE id = ?').get(roleId) as { id: number; name: string } | undefined;
  if (!role) return res.status(400).json({ error: 'Invalid role ID.' });

  db.prepare('UPDATE users SET role_id = ?, updated_at = datetime(\'now\') WHERE id = ?').run(roleId, userId);
  recordAuditLog({
    userId: req.user!.userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'UPDATE_USER_ROLE',
    entityType: 'users',
    entityId: userId,
    details: `Changed role to ${role.name}`,
    ipAddress: req.ip,
  });
  return res.json({ message: 'User role updated.' });
});

export default router;
