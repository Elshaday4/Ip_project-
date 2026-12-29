import { withTransaction } from '../config/db.js';
import * as productModel from '../models/product.model.js';
import * as variantModel from '../models/variant.model.js';
import * as supplierModel from '../models/supplier.model.js';
import * as inventoryModel from '../models/inventory.model.js';
import * as expenseModel from '../models/expense.model.js';
import { badRequest, notFound } from '../utils/AppError.js';
import { roundMoney, roundQty } from '../utils/money.js';
import { AUDIT_ACTIONS, ROLES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { checkAndNotifyLowStock, createNotification } from './notification.service.js';

export async function listMovements(filters, pagination) {
  return inventoryModel.findMovements({ ...filters, ...pagination });
}

/**
 * Product IN (Supplier delivery / stock addition):
 * Records purchase cost, supplier, transport/loading/other expenses, total acquisition cost,
 * increases product stock inside transaction, links expense records, notifies OWNER, and audits.
 */
export async function recordProductIn(payload, actor, meta = {}) {
  const qty = roundQty(payload.quantity);
  const purchaseCost = roundMoney(payload.purchase_cost);
  const transportExpense = roundMoney(payload.transport_expense || 0);
  const loadingExpense = roundMoney(payload.loading_expense || 0);
  const otherExpense = roundMoney(payload.other_expense || 0);
  const totalAcquisitionCost = roundMoney(
    qty * purchaseCost + transportExpense + loadingExpense + otherExpense
  );
  const movementDate = payload.movement_date
    ? String(payload.movement_date).slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  if (payload.supplier_id) {
    const supplier = await supplierModel.findById(payload.supplier_id);
    if (!supplier) throw badRequest('Supplier does not exist');
  }

  return withTransaction(async (connection) => {
    const variantId = payload.variant_id ? Number(payload.variant_id) : null;
    if (variantId) {
      const variant = await variantModel.findByIdForUpdate(variantId, connection);
      if (!variant) throw notFound('Package variant not found');
      const before = roundQty(variant.stock_quantity);
      const after = roundQty(before + qty);
      const movement = await inventoryModel.createMovement(
        {
          product_id: variant.product_id,
          variant_id: variantId,
          variant_label: variant.package_label,
          movement_type: 'PRODUCT_IN',
          quantity: qty,
          quantity_before: before,
          quantity_after: after,
          unit_cost: purchaseCost,
          transport_expense: transportExpense,
          loading_expense: loadingExpense,
          other_expense: otherExpense,
          total_acquisition_cost: totalAcquisitionCost,
          supplier_id: payload.supplier_id || null,
          reason: payload.reason || `Product IN (${variant.package_label})`,
          movement_date: movementDate,
          reference_type: 'PRODUCT_IN',
          reference_id: null,
          performed_by: actor.id,
        },
        connection
      );
      const updatedVariant = await variantModel.updateStock(
        variantId,
        after,
        { purchasePrice: purchaseCost, resetRestockBaseline: true },
        connection
      );
      await createNotification(
        {
          target_role: ROLES.OWNER,
          type: 'PRODUCT_IN',
          title: `Stock IN: ${variant.product_name} (${variant.package_label})`,
          message: `${qty} added to ${variant.product_name} — ${variant.package_label}. Total cost: ${totalAcquisitionCost.toFixed(2)} ETB.`,
          reference_type: 'inventory_movement',
          reference_id: movement.id,
        },
        connection
      );
      await recordAudit(
        {
          userId: actor.id,
          action: AUDIT_ACTIONS.INVENTORY_PRODUCT_IN,
          entityType: 'inventory_movement',
          entityId: movement.id,
          metadata: { variant_id: variantId, product_id: variant.product_id, quantity: qty, before, after },
          ...meta,
        },
        connection
      );
      return { variant: updatedVariant, movement };
    }

    const product = await productModel.findByIdForUpdate(payload.product_id, connection);
    if (!product) throw notFound('Product not found');

    const before = roundQty(product.stock_quantity);
    const after = roundQty(before + qty);

    const movement = await inventoryModel.createMovement(
      {
        product_id: product.id,
        movement_type: 'PRODUCT_IN',
        quantity: qty,
        quantity_before: before,
        quantity_after: after,
        unit_cost: purchaseCost,
        transport_expense: transportExpense,
        loading_expense: loadingExpense,
        other_expense: otherExpense,
        total_acquisition_cost: totalAcquisitionCost,
        supplier_id: payload.supplier_id || null,
        reason: payload.reason || 'Product IN delivery',
        movement_date: movementDate,
        reference_type: 'PRODUCT_IN',
        reference_id: null,
        performed_by: actor.id,
      },
      connection
    );

    const updatedProduct = await productModel.updateStock(product.id, after, purchaseCost, connection);

    // Record acquisition expenses automatically for financial accuracy
    const linkedExpenses = [
      { amount: transportExpense, category: 'TRANSPORT', label: 'Transport' },
      { amount: loadingExpense, category: 'LOADING', label: 'Loading' },
      { amount: otherExpense, category: 'OTHER', label: 'Other acquisition' },
    ];
    for (const exp of linkedExpenses) {
      if (exp.amount > 0) {
        await expenseModel.create(
          {
            category: exp.category,
            title: `${exp.label} expense — ${product.name}`,
            amount: exp.amount,
            payment_method: 'CASH',
            expense_date: movementDate,
            reference_type: 'PRODUCT_IN',
            reference_id: movement.id,
            notes: `Recorded during Product IN for ${qty} ${product.unit || 'units'} of ${product.name}`,
            recorded_by: actor.id,
          },
          connection
        );
      }
    }

    await createNotification(
      {
        target_role: ROLES.OWNER,
        type: 'PRODUCT_IN',
        title: `Product IN: ${product.name}`,
        message: `${qty} ${product.unit || 'units'} added to ${product.name}. Total acquisition cost: ${totalAcquisitionCost.toFixed(2)} ETB.`,
        reference_type: 'inventory_movement',
        reference_id: movement.id,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.INVENTORY_PRODUCT_IN,
        entityType: 'inventory_movement',
        entityId: movement.id,
        metadata: {
          product_id: product.id,
          quantity: qty,
          purchase_cost: purchaseCost,
          transport_expense: transportExpense,
          loading_expense: loadingExpense,
          other_expense: otherExpense,
          total_acquisition_cost: totalAcquisitionCost,
          before,
          after,
        },
        ...meta,
      },
      connection
    );

    return { product: updatedProduct, movement };
  });
}

/**
 * Product OUT (Damage / Expiry / Stock removal):
 * Decreases stock after verifying availability inside a transaction.
 */
export async function recordProductOut(payload, actor, meta = {}) {
  const qty = roundQty(payload.quantity);
  const movementDate = payload.movement_date
    ? String(payload.movement_date).slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  return withTransaction(async (connection) => {
    const variantId = payload.variant_id ? Number(payload.variant_id) : null;
    if (variantId) {
      const variant = await variantModel.findByIdForUpdate(variantId, connection);
      if (!variant) throw notFound('Package variant not found');
      const before = roundQty(variant.stock_quantity);
      if (before < qty) {
        throw badRequest(
          `Insufficient stock for ${variant.product_name} (${variant.package_label}). Available: ${before}, requested removal: ${qty}`,
          null,
          'INSUFFICIENT_STOCK'
        );
      }
      const after = roundQty(before - qty);
      const movement = await inventoryModel.createMovement(
        {
          product_id: variant.product_id,
          variant_id: variantId,
          variant_label: variant.package_label,
          movement_type: 'PRODUCT_OUT',
          quantity: qty,
          quantity_before: before,
          quantity_after: after,
          unit_cost: variant.purchase_price,
          reason: `${payload.reason.trim()} (${variant.package_label})`,
          damage_or_expiry_details: payload.damage_or_expiry_details || null,
          movement_date: movementDate,
          reference_type: 'PRODUCT_OUT',
          reference_id: null,
          performed_by: actor.id,
        },
        connection
      );
      const updatedVariant = await variantModel.updateStock(variantId, after, {}, connection);
      await createNotification(
        {
          target_role: ROLES.OWNER,
          type: 'PRODUCT_OUT',
          title: `Stock OUT: ${variant.product_name} (${variant.package_label})`,
          message: `${qty} removed from ${variant.product_name} — ${variant.package_label}. Reason: ${payload.reason.trim()}`,
          reference_type: 'inventory_movement',
          reference_id: movement.id,
        },
        connection
      );
      return { variant: updatedVariant, movement };
    }

    const product = await productModel.findByIdForUpdate(payload.product_id, connection);
    if (!product) throw notFound('Product not found');

    const before = roundQty(product.stock_quantity);
    if (before < qty) {
      throw badRequest(
        `Insufficient stock for ${product.name}. Available: ${before}, requested removal: ${qty}`,
        null,
        'INSUFFICIENT_STOCK'
      );
    }

    const after = roundQty(before - qty);

    const movement = await inventoryModel.createMovement(
      {
        product_id: product.id,
        movement_type: 'PRODUCT_OUT',
        quantity: qty,
        quantity_before: before,
        quantity_after: after,
        unit_cost: product.cost_price,
        reason: payload.reason.trim(),
        damage_or_expiry_details: payload.damage_or_expiry_details || null,
        movement_date: movementDate,
        reference_type: 'PRODUCT_OUT',
        reference_id: null,
        performed_by: actor.id,
      },
      connection
    );

    const updatedProduct = await productModel.updateStock(product.id, after, undefined, connection);

    await createNotification(
      {
        target_role: ROLES.OWNER,
        type: 'PRODUCT_OUT',
        title: `Product OUT: ${product.name}`,
        message: `${qty} ${product.unit || 'units'} removed from ${product.name}. Reason: ${payload.reason.trim()}`,
        reference_type: 'inventory_movement',
        reference_id: movement.id,
      },
      connection
    );

    await checkAndNotifyLowStock(updatedProduct, connection);

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.INVENTORY_PRODUCT_OUT,
        entityType: 'inventory_movement',
        entityId: movement.id,
        metadata: {
          product_id: product.id,
          quantity: qty,
          reason: payload.reason.trim(),
          damage_or_expiry_details: payload.damage_or_expiry_details || null,
          before,
          after,
        },
        ...meta,
      },
      connection
    );

    return { product: updatedProduct, movement };
  });
}
