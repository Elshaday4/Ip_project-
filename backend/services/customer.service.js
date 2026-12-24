import * as customerModel from '../models/customer.model.js';
import { conflict, notFound } from '../utils/AppError.js';
import { roundMoney } from '../utils/money.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';

export async function listCustomers(filters, pagination) {
  return customerModel.findAll({ ...filters, ...pagination });
}

export async function getCustomerById(id) {
  const customer = await customerModel.findById(id);
  if (!customer) throw notFound('Customer not found');
  return customer;
}

export async function createCustomer(payload, actor, meta = {}) {
  const phone = payload.phone ? String(payload.phone).trim() : null;
  if (phone) {
    const existing = await customerModel.findByPhone(phone);
    if (existing) throw conflict('A customer with this phone number already exists');
  }

  const customer = await customerModel.create({
    full_name: payload.full_name.trim(),
    phone,
    email: payload.email ? payload.email.trim().toLowerCase() : null,
    address: payload.address ? payload.address.trim() : null,
    credit_limit: roundMoney(payload.credit_limit ?? 0),
    notes: payload.notes || null,
  });

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.CUSTOMER_CREATE,
    entityType: 'customer',
    entityId: customer.id,
    details: { full_name: customer.full_name, credit_limit: customer.credit_limit },
    ...meta,
  });

  return customer;
}

export async function updateCustomer(id, payload, actor, meta = {}) {
  const existing = await customerModel.findById(id);
  if (!existing) throw notFound('Customer not found');

  if (payload.phone !== undefined) {
    const nextPhone = payload.phone ? String(payload.phone).trim() : null;
    if (nextPhone && nextPhone !== existing.phone) {
      const dup = await customerModel.findByPhone(nextPhone);
      if (dup && dup.id !== existing.id) {
        throw conflict('A customer with this phone number already exists');
      }
    }
  }

  const updates = {};
  if (payload.full_name !== undefined) updates.full_name = payload.full_name.trim();
  if (payload.phone !== undefined) updates.phone = payload.phone ? String(payload.phone).trim() : null;
  if (payload.email !== undefined) updates.email = payload.email ? payload.email.trim().toLowerCase() : null;
  if (payload.address !== undefined) updates.address = payload.address ? payload.address.trim() : null;
  if (payload.credit_limit !== undefined) updates.credit_limit = roundMoney(payload.credit_limit);
  if (payload.notes !== undefined) updates.notes = payload.notes;
  if (payload.is_active !== undefined) updates.is_active = Boolean(payload.is_active);

  const updated = await customerModel.update(id, updates);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.CUSTOMER_UPDATE,
    entityType: 'customer',
    entityId: id,
    details: { fields: Object.keys(updates) },
    ...meta,
  });

  return updated;
}

export async function deactivateCustomer(id, actor, meta = {}) {
  const existing = await customerModel.findById(id);
  if (!existing) throw notFound('Customer not found');

  const deactivated = await customerModel.remove(id);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.CUSTOMER_DELETE,
    entityType: 'customer',
    entityId: id,
    details: { full_name: existing.full_name },
    ...meta,
  });

  return deactivated;
}
