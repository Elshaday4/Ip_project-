import * as supplierModel from '../models/supplier.model.js';
import { notFound } from '../utils/AppError.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';

export async function listSuppliers(filters, pagination) {
  return supplierModel.findAll({ ...filters, ...pagination });
}

export async function getSupplierById(id) {
  const supplier = await supplierModel.findById(id);
  if (!supplier) throw notFound('Supplier not found');
  return supplier;
}

export async function createSupplier(payload, actor, meta = {}) {
  const supplier = await supplierModel.create({
    name: payload.name.trim(),
    contact_person: payload.contact_person ? payload.contact_person.trim() : null,
    phone: payload.phone ? String(payload.phone).trim() : null,
    email: payload.email ? payload.email.trim().toLowerCase() : null,
    address: payload.address ? payload.address.trim() : null,
    notes: payload.notes || null,
  });

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.SUPPLIER_CREATE,
    entityType: 'supplier',
    entityId: supplier.id,
    details: { name: supplier.name },
    ...meta,
  });

  return supplier;
}

export async function updateSupplier(id, payload, actor, meta = {}) {
  const existing = await supplierModel.findById(id);
  if (!existing) throw notFound('Supplier not found');

  const updates = {};
  if (payload.name !== undefined) updates.name = payload.name.trim();
  if (payload.contact_person !== undefined) {
    updates.contact_person = payload.contact_person ? payload.contact_person.trim() : null;
  }
  if (payload.phone !== undefined) updates.phone = payload.phone ? String(payload.phone).trim() : null;
  if (payload.email !== undefined) updates.email = payload.email ? payload.email.trim().toLowerCase() : null;
  if (payload.address !== undefined) updates.address = payload.address ? payload.address.trim() : null;
  if (payload.notes !== undefined) updates.notes = payload.notes;
  if (payload.is_active !== undefined) updates.is_active = Boolean(payload.is_active);

  const updated = await supplierModel.update(id, updates);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.SUPPLIER_UPDATE,
    entityType: 'supplier',
    entityId: id,
    details: { fields: Object.keys(updates) },
    ...meta,
  });

  return updated;
}

export async function deactivateSupplier(id, actor, meta = {}) {
  const existing = await supplierModel.findById(id);
  if (!existing) throw notFound('Supplier not found');

  const deactivated = await supplierModel.remove(id);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.SUPPLIER_DELETE,
    entityType: 'supplier',
    entityId: id,
    details: { name: existing.name },
    ...meta,
  });

  return deactivated;
}
