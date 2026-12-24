import * as userModel from '../models/user.model.js';
import { hashPassword, comparePassword } from '../utils/password.js';
import { signToken } from '../utils/token.js';
import { conflict, forbidden, notFound, unauthorized } from '../utils/AppError.js';
import { AUDIT_ACTIONS, ROLES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';

export async function registerBootstrapOwner(payload, meta = {}) {
  const totalUsers = await userModel.countAll();
  if (totalUsers > 0) {
    throw forbidden(
      'Public registration is closed. Please ask the shop owner to create an account.',
      'REGISTRATION_CLOSED'
    );
  }

  const existingUsername = await userModel.findByUsername(payload.username.trim());
  if (existingUsername) {
    throw conflict('Username is already taken');
  }

  if (payload.email) {
    const existingEmail = await userModel.findByEmail(payload.email.trim().toLowerCase());
    if (existingEmail) {
      throw conflict('Email is already registered');
    }
  }

  const passwordHash = await hashPassword(payload.password);
  const user = await userModel.create({
    full_name: payload.full_name.trim(),
    username: payload.username.trim(),
    email: payload.email ? payload.email.trim().toLowerCase() : null,
    phone: payload.phone ? String(payload.phone).trim() : null,
    password_hash: passwordHash,
    role: ROLES.OWNER,
    is_active: true,
  });

  await recordAudit({
    userId: user.id,
    action: AUDIT_ACTIONS.USER_REGISTER,
    entityType: 'user',
    entityId: user.id,
    details: { role: user.role, bootstrap: true },
    ...meta,
  });

  const token = signToken({ sub: user.id, role: user.role, username: user.username });
  return { token, user };
}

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

  const updatedUser = await userModel.update(userRecord.id, {
    last_login_at: new Date(),
  });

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
  });

  return { token, user: updatedUser };
}

export async function getProfile(userId) {
  const user = await userModel.findById(userId);
  if (!user) {
    throw notFound('User not found');
  }
  return user;
}

export async function changePassword(userId, payload, meta = {}) {
  const userRecord = await userModel.findByIdWithPassword(userId);
  if (!userRecord) {
    throw notFound('User not found');
  }

  const valid = await comparePassword(payload.current_password, userRecord.password_hash);
  if (!valid) {
    throw unauthorized('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
  }

  const passwordHash = await hashPassword(payload.new_password);
  await userModel.update(userId, { password_hash: passwordHash });

  await recordAudit({
    userId,
    action: AUDIT_ACTIONS.USER_PASSWORD_CHANGE,
    entityType: 'user',
    entityId: userId,
    ...meta,
  });

  return { updated: true };
}
