import crypto from 'crypto';
import config from '../config/environment.js';
import { query } from '../config/db.js';
import * as userModel from '../models/user.model.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { signToken } from '../utils/token.js';
import { badRequest, forbidden, notFound, unauthorized } from '../utils/AppError.js';
import { AUDIT_ACTIONS, ROLES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { createNotification } from './notification.service.js';

export async function login(payload, meta = {}) {
  const identifier = (payload.username || payload.email || '').trim();
  const userRecord = await userModel.findByLoginIdentifier(identifier);

  if (!userRecord || !userRecord.is_active) {
    throw unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
  }

  const valid = await comparePassword(payload.password, userRecord.password_hash);
  if (!valid) {
    throw unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
  }

  // Strictly enforce chosen workspace side BEFORE issuing any JWT token
  const expectedRole = payload.expected_role ? String(payload.expected_role).trim().toUpperCase() : null;
  if (expectedRole && userRecord.role !== expectedRole) {
    const labelMap = {
      OWNER: 'Owner',
      CASHIER: 'Cashier',
      SUPPLIER_MANAGER: 'Stock Manager',
    };
    const expectedLabel = labelMap[expectedRole] || expectedRole;
    const actualLabel = labelMap[userRecord.role] || userRecord.role;
    throw forbidden(
      `Wrong account for the ${expectedLabel} side (this account is ${actualLabel}). Please enter your ${expectedLabel} username and password.`,
      'ROLE_MISMATCH'
    );
  }

  const updatedUser = await userModel.update(userRecord.id, { last_login_at: new Date() });

  await recordAudit({
    userId: userRecord.id,
    action: AUDIT_ACTIONS.USER_LOGIN,
    entityType: 'user',
    entityId: userRecord.id,
    ...meta,
  });

  const token = signToken({
    sub: userRecord.id,
    role: userRecord.role,
    username: userRecord.username,
    tv: Number(userRecord.token_version || 0),
  });

  return { token, user: updatedUser };
}

export async function logout(userId, meta = {}) {
  await userModel.incrementTokenVersion(userId);
  await recordAudit({
    userId,
    action: AUDIT_ACTIONS.USER_LOGOUT,
    entityType: 'user',
    entityId: userId,
    ...meta,
  });
  return { logged_out: true };
}

export async function getProfile(userId) {
  const user = await userModel.findById(userId);
  if (!user) throw notFound('User not found');
  return user;
}

export async function changePassword(userId, payload, meta = {}) {
  const userRecord = await userModel.findByIdWithPassword(userId);
  if (!userRecord) throw notFound('User not found');

  const valid = await comparePassword(payload.current_password, userRecord.password_hash);
  if (!valid) {
    throw unauthorized('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
  }

  const passwordHash = await hashPassword(payload.new_password);
  const nextVersion = Number(userRecord.token_version || 0) + 1;
  await userModel.update(userId, {
    password_hash: passwordHash,
    token_version: nextVersion,
  });

  await recordAudit({
    userId,
    action: AUDIT_ACTIONS.USER_PASSWORD_CHANGE,
    entityType: 'user',
    entityId: userId,
    ...meta,
  });

  return { updated: true };
}

function hashResetToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function isStrongPassword(pwd) {
  return typeof pwd === 'string' && pwd.length >= 8 && /[A-Za-z]/.test(pwd) && /\d/.test(pwd);
}

/**
 * Staff forgot-password request (#1):
 * - Matches strictly against the user's registered email address.
 * - Generates a cryptographically secure, SHA-256 hashed, 1-hour single-use reset token.
 * - Prevents email enumeration with a consistent generic response.
 * - Sends an Owner notification & audit log.
 * - Never exposes passwords or password hashes.
 */
export async function requestPasswordReset(payload, meta = {}) {
  const email = String(payload.email || payload.identifier || '').trim().toLowerCase();
  if (!email) {
    throw badRequest('Registered email address is required', null, 'EMAIL_REQUIRED');
  }

  const rows = await query(
    'SELECT id, full_name, username, email, role, is_active FROM users WHERE LOWER(email) = ? LIMIT 1',
    [email]
  );
  const userRecord = rows[0];

  let devTokenInfo = {};
  if (userRecord && userRecord.is_active) {
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    const expiresSql = expiresAt.toISOString().slice(0, 19).replace('T', ' ');

    // Invalidate any previous unused tokens for this user
    await query('UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [userRecord.id]);
    await query(
      `INSERT INTO password_reset_tokens (user_id, email, token_hash, expires_at)
       VALUES (?, ?, ?, ?)`,
      [userRecord.id, userRecord.email, tokenHash, expiresSql]
    );

    const roleText = userRecord.role === ROLES.SUPPLIER_MANAGER ? 'Stock Manager' : userRecord.role;
    await createNotification({
      target_role: ROLES.OWNER,
      type: 'SYSTEM',
      title: `Password Reset Requested: ${userRecord.username}`,
      message: `${userRecord.full_name} (${roleText}, ${userRecord.email}) requested a password reset. Token expires in 1 hour.`,
      reference_type: 'user',
      reference_id: userRecord.id,
    });

    await recordAudit({
      userId: userRecord.id,
      action: AUDIT_ACTIONS.USER_PASSWORD_CHANGE,
      entityType: 'user',
      entityId: userRecord.id,
      metadata: { event: 'FORGOT_PASSWORD_TOKEN_CREATED', expires_at: expiresSql },
      ...meta,
    });

    // When no SMTP mail server is configured in local/test mode, expose verification code ONLY outside production
    if (!config.isProduction && !process.env.SMTP_HOST) {
      devTokenInfo = {
        delivery_mode: 'LOCAL_NO_SMTP',
        reset_token: rawToken,
        expires_at: expiresAt.toISOString(),
      };
    }
  }

  return {
    requested: true,
    message:
      'If an active staff account matches that registered email, a secure password reset token has been generated (valid for 1 hour, single use).',
    ...devTokenInfo,
  };
}

/**
 * Completes a password reset using a valid, unexpired, unused token (#1).
 */
export async function resetPasswordWithToken(payload, meta = {}) {
  const token = String(payload.token || '').trim();
  const newPassword = String(payload.new_password || '');
  const confirmPassword = String(payload.confirm_password || '');

  if (!token) throw badRequest('Reset token is required', null, 'TOKEN_REQUIRED');
  if (!isStrongPassword(newPassword)) {
    throw badRequest(
      'Password must be at least 8 characters and include both letters and numbers',
      null,
      'WEAK_PASSWORD'
    );
  }
  if (newPassword !== confirmPassword) {
    throw badRequest('New password and confirmation do not match', null, 'PASSWORD_MISMATCH');
  }

  const tokenHash = hashResetToken(token);
  const rows = await query(
    `SELECT * FROM password_reset_tokens WHERE token_hash = ? LIMIT 1`,
    [tokenHash]
  );
  const record = rows[0];

  if (!record || record.used_at) {
    throw badRequest('Reset token is invalid or has already been used', null, 'INVALID_RESET_TOKEN');
  }
  const expiresRaw = record.expires_at;
  const expiresMs = expiresRaw instanceof Date
    ? expiresRaw.getTime()
    : new Date(String(expiresRaw).includes('T') || String(expiresRaw).endsWith('Z')
        ? String(expiresRaw)
        : `${String(expiresRaw).replace(' ', 'T')}Z`
      ).getTime();
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    throw badRequest('Reset token has expired. Please request a new one.', null, 'RESET_TOKEN_EXPIRED');
  }

  const userRecord = await userModel.findByIdWithPassword(record.user_id);
  if (!userRecord || !userRecord.is_active) {
    throw badRequest('Associated account is inactive or no longer exists', null, 'INVALID_ACCOUNT');
  }

  const passwordHash = await hashPassword(newPassword);
  const nextVersion = Number(userRecord.token_version || 0) + 1;

  await userModel.update(userRecord.id, {
    password_hash: passwordHash,
    token_version: nextVersion,
  });
  await query('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ?', [record.id]);

  await recordAudit({
    userId: userRecord.id,
    action: AUDIT_ACTIONS.USER_PASSWORD_CHANGE,
    entityType: 'user',
    entityId: userRecord.id,
    metadata: { event: 'PASSWORD_RESET_COMPLETED' },
    ...meta,
  });

  return { reset: true, message: 'Password has been reset successfully. You can now log in with your new password.' };
}

/**
 * Allows the Owner to update their own profile details (full_name, username, email, phone).
 */
export async function updateOwnProfile(userId, payload, meta = {}) {
  const existing = await userModel.findById(userId);
  if (!existing) throw notFound('User not found');

  const updates = {};
  if (payload.full_name !== undefined) {
    const fn = String(payload.full_name || '').trim();
    if (!fn) throw badRequest('Full name cannot be empty', null, 'INVALID_NAME');
    updates.full_name = fn;
  }
  if (payload.username !== undefined) {
    const un = String(payload.username || '').trim();
    if (!un || un.length < 3 || !/[A-Za-z]/.test(un)) {
      throw badRequest('Username must be at least 3 characters and include at least one letter', null, 'INVALID_USERNAME');
    }
    const dup = await query('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id <> ? LIMIT 1', [un, userId]);
    if (dup.length) throw badRequest('Username is already taken', null, 'USERNAME_EXISTS');
    updates.username = un;
  }
  if (payload.email !== undefined) {
    const em = payload.email ? String(payload.email).trim().toLowerCase() : null;
    if (em) {
      const dup = await query('SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id <> ? LIMIT 1', [em, userId]);
      if (dup.length) throw badRequest('Email is already registered to another account', null, 'EMAIL_EXISTS');
    }
    updates.email = em;
  }
  if (payload.phone !== undefined) {
    updates.phone = payload.phone ? String(payload.phone).trim() : null;
  }

  if (!Object.keys(updates).length) {
    return existing;
  }

  const updated = await userModel.update(userId, updates);
  await recordAudit({
    userId,
    action: AUDIT_ACTIONS.USER_UPDATE || 'USER_UPDATE',
    entityType: 'user',
    entityId: userId,
    metadata: { event: 'OWNER_PROFILE_UPDATED', fields: Object.keys(updates) },
    ...meta,
  });
  return updated;
}
