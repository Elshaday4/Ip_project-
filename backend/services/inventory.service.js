import { withTransaction } from '../config/db.js';
import * as productModel from '../models/product.model.js';
import * as supplierModel from '../models/supplier.model.js';
import * as inventoryModel from '../models/inventory.model.js';
import { badRequest, notFound } from '../utils/AppError.js';
import { roundMoney, roundQty } from '../utils/money.js';
import { AUDIT_ACTIONS, INBOUND_MOVEMENT_TYPES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { checkAndNotifyStockLevel } from './notification.service.js';

export async function listMovements(filters, pagination) {
  return inventoryModel.findMovements({ ...filters, ...pagination });
}

export async function restockProduct(payload, actor, meta = {}) {
  const qty = roundQty(payload.quantity);
  if (qty <= 0) throw badRequest('Restock quantity must be positive');

  if (payload.supplier_id) {
    const supplier = await supplierModel.findById(payload.supplier_id);
    if (!supplier) throw badRequest('Supplier does not exist');
  }

  return withTransaction(async (connection) => {
    const product = await productModel.findByIdForUpdate(payload.product_id, connection);
    if (!product) throw notFound('Product not found');

    const before = roundQty(product.stock_quantity);
    const after = roundQty(before + qty);
    const unitCost = payload.unit_cost !== undefined ? roundMoney(payload.unit_cost) : undefined;

    const updatedProduct = await productModel.updateStock(product.id, after, unitCost, connection);

    const movement = await inventoryModel.createMovement(
      {
        product_id: product.id,
        supplier_id: payload.supplier_id || product.supplier_id || null,
        movement_type: 'restock',
        quantity_change: qty,
        quantity_before: before,
        quantity_after: after,
        unit_cost: unitCost !== undefined ? unitCost : product.cost_price,
        reference_type: 'restock',
        reference_id: null,
        reason: payload.reason || 'Supplier restock',
        performed_by: actor.id,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.INVENTORY_RESTOCK,
        entityType: 'product',
        entityId: product.id,
        details: { quantity_added: qty, before, after, unit_cost: unitCost ?? product.cost_price },
        ...meta,
      },
      connection
    );

    return { product: updatedProduct, movement };
  });
}

export async function adjustInventory(payload, actor, meta = {}) {
  const qty = roundQty(payload.quantity);
  if (qty <= 0) throw badRequest('Adjustment quantity must be positive');

  const isInbound = INBOUND_MOVEMENT_TYPES.includes(payload.movement_type);
  const delta = isInbound ? qty : -qty;

  return withTransaction(async (connection) => {
    const product = await productModel.findByIdForUpdate(payload.product_id, connection);
    if (!product) throw notFound('Product not found');

    const before = roundQty(product.stock_quantity);
    const after = roundQty(before + delta);

    if (after < 0) {
      throw badRequest(
        `Insufficient stock for ${product.name}. Available: ${before}, requested reduction: ${qty}`
      );
    }

    const updatedProduct = await productModel.updateStock(product.id, after, undefined, connection);

    const movement = await inventoryModel.createMovement(
      {
        product_id: product.id,
        supplier_id: product.supplier_id || null,
        movement_type: payload.movement_type,
        quantity_change: delta,
        quantity_before: before,
        quantity_after: after,
        unit_cost: product.cost_price,
        reference_type: 'adjustment',
        reference_id: null,
        reason: payload.reason.trim(),
        performed_by: actor.id,
      },
      connection
    );

    if (!isInbound) {
      await checkAndNotifyStockLevel(updatedProduct, connection);
    }

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.INVENTORY_ADJUST,
        entityType: 'product',
        entityId: product.id,
        details: {
          movement_type: payload.movement_type,
          quantity_change: delta,
          before,
          after,
          reason: payload.reason.trim(),
        },
        ...meta,
      },
      connection
    );

    return { product: updatedProduct, movement };
  });
}
