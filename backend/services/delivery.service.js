import { withTransaction } from '../config/db.js';
import * as deliveryModel from '../models/delivery.model.js';
import { badRequest, conflict, notFound } from '../utils/AppError.js';
import { AUDIT_ACTIONS, ROLES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { createNotification } from './notification.service.js';

export async function listDeliveries(filters, pagination, actor) {
  const effective = { ...filters };
  if (actor.role === ROLES.CASHIER) {
    effective.cashierId = actor.id;
  }
  return deliveryModel.findAll({ ...effective, ...pagination });
}

export async function getDeliveryById(id) {
  const record = await deliveryModel.findById(id);
  if (!record) throw notFound('Delivery request not found');
  return record;
}

/**
 * Supplier Manager advances delivery status (PENDING -> PREPARING -> READY_FOR_CUSTOMER -> DELIVERED).
 * Never creates a sale and never deducts stock again.
 */
export async function updateDeliveryStatus(id, payload, actor, meta = {}) {
  const nextStatus = payload.status;
  const allowed = ['PREPARING', 'READY_FOR_CUSTOMER', 'DELIVERED'];
  if (!allowed.includes(nextStatus)) {
    throw badRequest(`Invalid delivery status. Allowed: ${allowed.join(', ')}`);
  }

  return withTransaction(async (connection) => {
    const existing = await deliveryModel.findByIdForUpdate(id, connection);
    if (!existing) throw notFound('Delivery request not found');
    if (existing.status === 'CANCELLED') {
      throw conflict('Cannot update a cancelled sale delivery request', 'DELIVERY_CANCELLED');
    }
    if (existing.status === 'DELIVERED') {
      throw conflict('Delivery has already been confirmed', 'ALREADY_DELIVERED');
    }

    const updated = await deliveryModel.updateStatus(
      id,
      {
        status: nextStatus,
        confirmedBy: nextStatus === 'DELIVERED' ? actor.id : null,
        notes: payload.notes !== undefined ? payload.notes : undefined,
      },
      connection
    );

    if (nextStatus === 'DELIVERED' || nextStatus === 'READY_FOR_CUSTOMER') {
      await createNotification(
        {
          user_id: existing.cashier_id,
          target_role: null,
          type: 'DELIVERY_CONFIRMED',
          title:
            nextStatus === 'DELIVERED'
              ? `Delivered: ${existing.customer_name}`
              : `Ready for Customer: ${existing.customer_name}`,
          message:
            nextStatus === 'DELIVERED'
              ? `${actor.full_name} confirmed delivery for ${existing.customer_name} (Receipt: ${existing.receipt_number}).`
              : `${actor.full_name} marked order ${existing.receipt_number} for ${existing.customer_name} ready for handover.`,
          reference_type: 'delivery_request',
          reference_id: id,
        },
        connection
      );
    }

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.DELIVERY_STATUS_UPDATE,
        entityType: 'delivery_request',
        entityId: id,
        metadata: {
          delivery_code: existing.delivery_code,
          receipt_number: existing.receipt_number,
          from: existing.status,
          to: nextStatus,
        },
        ...meta,
      },
      connection
    );

    return updated;
  });
}
