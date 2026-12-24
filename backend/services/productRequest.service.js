import * as productRequestModel from '../models/productRequest.model.js';
import { forbidden, notFound } from '../utils/AppError.js';
import { roundQty } from '../utils/money.js';
import { AUDIT_ACTIONS, ROLES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { createNotification } from './notification.service.js';

export async function listRequests(filters, pagination, actor) {
  const effective = { ...filters };
  if (actor.role === ROLES.CASHIER) {
    effective.requestedBy = actor.id;
  }
  return productRequestModel.findAll({ ...effective, ...pagination });
}

export async function getRequestById(id, actor) {
  const request = await productRequestModel.findById(id);
  if (!request) throw notFound('Product request not found');
  if (actor.role === ROLES.CASHIER && request.requested_by !== actor.id) {
    throw forbidden('You can only view your own product requests');
  }
  return request;
}

export async function createRequest(payload, actor, meta = {}) {
  const request = await productRequestModel.create({
    product_name: payload.product_name.trim(),
    category: payload.category ? payload.category.trim() : null,
    requested_quantity: roundQty(payload.requested_quantity ?? 1),
    unit: payload.unit ? payload.unit.trim() : 'pcs',
    notes: payload.notes || null,
    requested_by: actor.id,
  });

  await createNotification({
    target_role: ROLES.OWNER,
    type: 'PRODUCT_REQUEST',
    title: `Product Request: ${request.product_name}`,
    message: `${actor.full_name} requested ${request.requested_quantity} ${request.unit} of ${request.product_name}.`,
    reference_type: 'product_request',
    reference_id: request.id,
  });
  await createNotification({
    target_role: ROLES.SUPPLIER_MANAGER,
    type: 'PRODUCT_REQUEST',
    title: `Product Request: ${request.product_name}`,
    message: `${actor.full_name} requested ${request.requested_quantity} ${request.unit} of ${request.product_name}.`,
    reference_type: 'product_request',
    reference_id: request.id,
  });

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.PRODUCT_REQUEST_CREATE,
    entityType: 'product_request',
    entityId: request.id,
    metadata: { product_name: request.product_name, requested_quantity: request.requested_quantity },
    ...meta,
  });

  return request;
}

export async function updateRequestStatus(id, payload, actor, meta = {}) {
  const existing = await productRequestModel.findById(id);
  if (!existing) throw notFound('Product request not found');

  const updated = await productRequestModel.updateStatus(id, {
    status: payload.status,
    handledBy: actor.id,
    handlerNotes: payload.handler_notes || null,
  });

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.PRODUCT_REQUEST_UPDATE,
    entityType: 'product_request',
    entityId: id,
    metadata: { status: payload.status },
    ...meta,
  });

  return updated;
}
