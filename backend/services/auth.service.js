import * as userModel from '../models/user.model.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { signToken } from '../utils/token.js';
import { notFound, unauthorized } from '../utils/AppError.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';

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
