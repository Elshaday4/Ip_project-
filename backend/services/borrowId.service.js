import * as borrowIdModel from '../models/borrowId.model.js';
import * as customerModel from '../models/customer.model.js';
import { badRequest, notFound } from '../utils/AppError.js';
import { generateBorrowId } from '../utils/receipt.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';

export async function listBorrowIds(filters, pagination) {
  return borrowIdModel.findAll({ ...filters, ...pagination });
}

export async function getBorrowIdById(id) {
  const record = await borrowIdModel.findById(id);
  if (!record) throw notFound('Borrow ID not found');
  return record;
}

export async function issueBorrowId(payload, actor, meta = {}) {
  const customer = await customerModel.findById(payload.customer_id);
  if (!customer || !customer.is_active) {
    throw badRequest('Selected customer does not exist or is inactive');
  }

  let code = generateBorrowId();
  for (let i = 0; i < 5; i++) {
    const existing = await borrowIdModel.findByCode(code);
    if (!existing) break;
    code = generateBorrowId();
  }

  const record = await borrowIdModel.create({
    borrow_id: code,
    customer_id: customer.id,
    issued_by: actor.id,
    notes: payload.notes ? String(payload.notes).trim() : null,
  });

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.BORROW_ID_ISSUE,
    entityType: 'borrow_id',
    entityId: record.id,
    metadata: { borrow_id: record.borrow_id, customer_id: customer.id, customer_name: customer.full_name },
    ...meta,
  });

  return record;
}

export async function updateBorrowIdStatus(id, payload, actor, meta = {}) {
  const existing = await borrowIdModel.findById(id);
  if (!existing) throw notFound('Borrow ID not found');

  const updated = await borrowIdModel.updateStatus(
    id,
    payload.status,
    payload.notes !== undefined ? (payload.notes ? String(payload.notes).trim() : null) : undefined
  );

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.BORROW_ID_STATUS_CHANGE,
    entityType: 'borrow_id',
    entityId: id,
    metadata: { borrow_id: existing.borrow_id, from: existing.status, to: payload.status },
    ...meta,
  });

  return updated;
}

/**
 * Validates an Owner-issued Borrow ID for credit sales.
 * Rejects missing, unknown, inactive, revoked, or inactive-customer Borrow IDs.
 */
export async function validateBorrowIdCode(rawCode, connection = null) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    throw badRequest('Borrow ID is required for credit sales', null, 'BORROW_ID_REQUIRED');
  }

  const record = await borrowIdModel.findByCode(code, connection);
  if (!record) {
    throw badRequest(`Invalid Borrow ID: ${code} was not issued by the Owner`, null, 'INVALID_BORROW_ID');
  }
  if (record.status !== 'ACTIVE') {
    throw badRequest(
      `Borrow ID ${code} is ${record.status} and cannot be used for credit sales`,
      null,
      'BORROW_ID_NOT_ACTIVE'
    );
  }
  if (!record.customer_is_active) {
    throw badRequest(
      `Customer associated with Borrow ID ${code} is inactive`,
      null,
      'CUSTOMER_INACTIVE'
    );
  }

  return record;
}
