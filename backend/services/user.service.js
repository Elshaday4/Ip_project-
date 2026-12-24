import * as userModel from '../models/user.model.js';
import { hashPassword } from '../utils/password.js';
import { badRequest, conflict, notFound } from '../utils/AppError.js';
import { AUDIT_ACTIONS, ROLES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';

export async function listUsers(filters, pagination) {
  return userModel.findAll({ ...filters, ...pagination });
}

export async function getUserById(id) {
  const user = await userModel.findById(id);
  if (!user) throw notFound('User not found');
  return user;
}

export async function createUser(payload, actor, meta = {}) {
  if (payload.role === ROLES.OWNER) {
    throw badRequest('Owner accounts cannot be created via the API');
  }

  const existingUsername = await userModel.findByUsername(payload.username.trim());
  if (existingUsername) throw conflict('Username is already taken');

  if (payload.email) {
    const existingEmail = await userModel.findByEmail(payload.email.trim().toLowerCase());
    if (existingEmail) throw conflict('Email is already registered');
  }

  const passwordHash = await hashPassword(payload.password);
  const user = await userModel.create({
    full_name: payload.full_name.trim(),
    username: payload.username.trim(),
    email: payload.email ? payload.email.trim().toLowerCase() : null,
    phone: payload.phone ? String(payload.phone).trim() : null,
    password_hash: passwordHash,
    role: payload.role,
    is_active: true,
  });

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.USER_CREATE,
    entityType: 'user',
    entityId: user.id,
    metadata: { username: user.username, role: user.role },
    ...meta,
  });

  return user;
}

export async function updateUser(id, payload, actor, meta = {}) {
  const existing = await userModel.findById(id);
  if (!existing) throw notFound('User not found');

  if (payload.email && payload.email.trim().toLowerCase() !== existing.email) {
    const emailOwner = await userModel.findByEmail(payload.email.trim().toLowerCase());
    if (emailOwner && emailOwner.id !== existing.id) {
      throw conflict('Email is already registered');
    }
  }

  if (id === actor.id && payload.is_active === false) {
    throw badRequest('You cannot deactivate your own account');
  }

  if (existing.role === ROLES.OWNER && payload.role && payload.role !== ROLES.OWNER) {
    throw badRequest('Cannot demote an OWNER account');
  }

  const updates = {};
  if (payload.full_name !== undefined) updates.full_name = payload.full_name.trim();
  if (payload.email !== undefined) updates.email = payload.email ? payload.email.trim().toLowerCase() : null;
  if (payload.phone !== undefined) updates.phone = payload.phone ? String(payload.phone).trim() : null;
  if (payload.role !== undefined) updates.role = payload.role;
  if (payload.is_active !== undefined) updates.is_active = Boolean(payload.is_active);
  if (payload.password !== undefined) {
    updates.password_hash = await hashPassword(payload.password);
    updates.token_version = Number(existing.token_version || 0) + 1;
  }

  const updated = await userModel.update(id, updates);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.USER_UPDATE,
    entityType: 'user',
    entityId: updated.id,
    metadata: { fields: Object.keys(updates).filter((f) => f !== 'password_hash') },
    ...meta,
  });

  return updated;
}

export async function deactivateUser(id, actor, meta = {}) {
  const existing = await userModel.findById(id);
  if (!existing) throw notFound('User not found');
  if (existing.id === actor.id) {
    throw badRequest('You cannot deactivate your own account');
  }

  const deactivated = await userModel.deactivate(id);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.USER_DEACTIVATE,
    entityType: 'user',
    entityId: id,
    metadata: { username: existing.username },
    ...meta,
  });

  return deactivated;
}
