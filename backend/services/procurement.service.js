import { withTransaction } from '../config/db.js';
import * as procurementModel from '../models/procurement.model.js';
import * as productModel from '../models/product.model.js';
import * as supplierModel from '../models/supplier.model.js';
import * as inventoryModel from '../models/inventory.model.js';
import * as expenseModel from '../models/expense.model.js';
import { badRequest, conflict, notFound } from '../utils/AppError.js';
import { roundMoney, roundQty } from '../utils/money.js';
import { generateProcurementCode, generateProductId } from '../utils/receipt.js';
import { AUDIT_ACTIONS, ROLES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { createNotification } from './notification.service.js';

export async function listProcurements(filters, pagination) {
  return procurementModel.findAll({ ...filters, ...pagination });
}

export async function getProcurementById(id) {
  const record = await procurementModel.findById(id);
  if (!record) throw notFound('Procurement request not found');
  return record;
}

async function resolveSupplierId(payload, actorId) {
  if (payload.supplier_id) {
    const supplier = await supplierModel.findById(Number(payload.supplier_id));
    if (!supplier) throw badRequest('Selected supplier does not exist');
    return supplier.id;
  }
  const rawName = String(payload.supplier_name || '').trim();
  if (!rawName) return null;

  // Match existing supplier by name (case-insensitive) or create one cleanly
  const { rows } = await supplierModel.findAll({ search: rawName, limit: 20, offset: 0 });
  const exact = rows.find((s) => String(s.name || '').trim().toLowerCase() === rawName.toLowerCase());
  if (exact) return exact.id;

  const created = await supplierModel.create({
    name: rawName,
    contact_person: null,
    phone: null,
    email: null,
    address: null,
    notes: 'Added from purchase request',
    created_by: actorId,
  });
  return created.id;
}

/**
 * Owner creates a purchase request (for an existing product OR a new product).
 * Does NOT add stock yet — Supplier Manager must check & confirm Stock In.
 */
export async function createProcurement(payload, actor, meta = {}) {
  const isNewProduct = !payload.product_id;
  let existingProduct = null;

  if (!isNewProduct) {
    existingProduct = await productModel.findById(Number(payload.product_id));
    if (!existingProduct) throw badRequest('Selected product does not exist');
  }

  const supplierId = await resolveSupplierId(payload, actor.id);

  const quantity = roundQty(payload.quantity);
  const purchaseCost = roundMoney(payload.purchase_cost);
  const transportExpense = roundMoney(payload.transport_expense || 0);
  const loadingExpense = roundMoney(payload.loading_expense || 0);
  const otherExpense = roundMoney(payload.other_expense || 0);
  const totalAcquisitionCost = roundMoney(
    quantity * purchaseCost + transportExpense + loadingExpense + otherExpense
  );
  const purchaseDate = payload.purchase_date
    ? String(payload.purchase_date).slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const productName = existingProduct ? existingProduct.name : String(payload.product_name || '').trim();
  if (!productName) {
    throw badRequest('product_name is required for a new product procurement request');
  }

  return withTransaction(async (connection) => {
    const request = await procurementModel.create(
      {
        request_code: generateProcurementCode(),
        product_id: existingProduct ? existingProduct.id : null,
        is_new_product: isNewProduct,
        product_name: productName,
        category: existingProduct ? existingProduct.category : (payload.category || 'General').trim(),
        unit: existingProduct ? existingProduct.unit : (payload.unit || 'pcs').trim(),
        selling_price: existingProduct
          ? roundMoney(existingProduct.selling_price)
          : roundMoney(payload.selling_price ?? 0),
        reorder_level: existingProduct
          ? roundQty(existingProduct.reorder_level)
          : roundQty(payload.reorder_level ?? 5),
        description: existingProduct ? existingProduct.description : (payload.description || null),
        supplier_id: supplierId,
        quantity,
        purchase_cost: purchaseCost,
        transport_expense: transportExpense,
        loading_expense: loadingExpense,
        other_expense: otherExpense,
        total_acquisition_cost: totalAcquisitionCost,
        purchase_date: purchaseDate,
        requested_by: actor.id,
      },
      connection
    );

    await createNotification(
      {
        target_role: ROLES.SUPPLIER_MANAGER,
        type: 'PROCUREMENT_REQUEST',
        title: `New Procurement: ${request.request_code}`,
        message: `Owner requested verification for ${quantity} ${request.unit} of ${productName} (Cost: ${totalAcquisitionCost.toFixed(2)} ETB).`,
        reference_type: 'procurement_request',
        reference_id: request.id,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.PROCUREMENT_CREATE,
        entityType: 'procurement_request',
        entityId: request.id,
        metadata: {
          request_code: request.request_code,
          product_name: productName,
          quantity,
          total_acquisition_cost: totalAcquisitionCost,
          is_new_product: isNewProduct,
        },
        ...meta,
      },
      connection
    );

    return request;
  });
}

/**
 * Owner updates/corrects a PENDING or MISMATCH procurement request and resets it to PENDING.
 */
export async function updateAndResubmitProcurement(id, payload, actor, meta = {}) {
  const existing = await procurementModel.findById(id);
  if (!existing) throw notFound('Procurement request not found');
  if (existing.status === 'CONFIRMED' || existing.status === 'CANCELLED') {
    throw conflict(`Cannot modify a ${existing.status} procurement request`);
  }

  const quantity = payload.quantity !== undefined ? roundQty(payload.quantity) : roundQty(existing.quantity);
  const purchaseCost = payload.purchase_cost !== undefined ? roundMoney(payload.purchase_cost) : roundMoney(existing.purchase_cost);
  const transportExpense = payload.transport_expense !== undefined ? roundMoney(payload.transport_expense) : roundMoney(existing.transport_expense);
  const loadingExpense = payload.loading_expense !== undefined ? roundMoney(payload.loading_expense) : roundMoney(existing.loading_expense);
  const otherExpense = payload.other_expense !== undefined ? roundMoney(payload.other_expense) : roundMoney(existing.other_expense);
  const totalAcquisitionCost = roundMoney(quantity * purchaseCost + transportExpense + loadingExpense + otherExpense);

  const resolvedSupplierId =
    payload.supplier_name !== undefined || payload.supplier_id !== undefined
      ? await resolveSupplierId(payload, actor.id)
      : undefined;

  return withTransaction(async (connection) => {
    const updated = await procurementModel.updateDetails(
      id,
      {
        product_name: payload.product_name !== undefined ? payload.product_name.trim() : undefined,
        category: payload.category !== undefined ? payload.category.trim() : undefined,
        unit: payload.unit !== undefined ? payload.unit.trim() : undefined,
        selling_price: payload.selling_price !== undefined ? roundMoney(payload.selling_price) : undefined,
        reorder_level: payload.reorder_level !== undefined ? roundQty(payload.reorder_level) : undefined,
        description: payload.description !== undefined ? payload.description : undefined,
        supplier_id: resolvedSupplierId,
        quantity,
        purchase_cost: purchaseCost,
        transport_expense: transportExpense,
        loading_expense: loadingExpense,
        other_expense: otherExpense,
        total_acquisition_cost: totalAcquisitionCost,
        purchase_date: payload.purchase_date ? String(payload.purchase_date).slice(0, 10) : undefined,
        status: 'PENDING',
        mismatch_reason: null,
      },
      connection
    );

    await createNotification(
      {
        target_role: ROLES.SUPPLIER_MANAGER,
        type: 'PROCUREMENT_REQUEST',
        title: `Procurement Updated: ${existing.request_code}`,
        message: `Owner updated and resubmitted ${existing.request_code} (${updated.product_name}) for verification.`,
        reference_type: 'procurement_request',
        reference_id: id,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.PROCUREMENT_UPDATE,
        entityType: 'procurement_request',
        entityId: id,
        metadata: { request_code: existing.request_code, reset_to: 'PENDING' },
        ...meta,
      },
      connection
    );

    return updated;
  });
}

/**
 * Supplier Manager reports a mismatch — DOES NOT add stock.
 */
export async function reportMismatch(id, payload, actor, meta = {}) {
  const reason = String(payload.reason || '').trim();
  if (!reason) throw badRequest('Mismatch reason is required');

  return withTransaction(async (connection) => {
    const reqRow = await procurementModel.findByIdForUpdate(id, connection);
    if (!reqRow) throw notFound('Procurement request not found');
    if (reqRow.status === 'CONFIRMED') {
      throw conflict('Cannot report mismatch on an already confirmed procurement');
    }
    if (reqRow.status === 'CANCELLED') {
      throw conflict('Cannot report mismatch on a cancelled procurement');
    }

    const updated = await procurementModel.markMismatch(id, { reason, reportedBy: actor.id }, connection);

    await createNotification(
      {
        target_role: ROLES.OWNER,
        type: 'PROCUREMENT_MISMATCH',
        title: `Procurement Mismatch: ${reqRow.request_code}`,
        message: `${actor.full_name} reported a mismatch for ${reqRow.product_name}: ${reason}. Stock was NOT updated.`,
        reference_type: 'procurement_request',
        reference_id: id,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.PROCUREMENT_MISMATCH,
        entityType: 'procurement_request',
        entityId: id,
        metadata: { request_code: reqRow.request_code, reason },
        ...meta,
      },
      connection
    );

    return updated;
  });
}

/**
 * Supplier Manager confirms Product IN from an Owner procurement request (transactional, once only).
 */
export async function confirmProcurement(id, actor, meta = {}) {
  return withTransaction(async (connection) => {
    const reqRow = await procurementModel.findByIdForUpdate(id, connection);
    if (!reqRow) throw notFound('Procurement request not found');
    if (reqRow.status === 'CONFIRMED') {
      throw conflict('This procurement request has already been confirmed', 'ALREADY_CONFIRMED');
    }
    if (reqRow.status === 'CANCELLED') {
      throw conflict('Cannot confirm a cancelled procurement request');
    }

    const qty = roundQty(reqRow.quantity);
    const purchaseCost = roundMoney(reqRow.purchase_cost);
    const transportExpense = roundMoney(reqRow.transport_expense || 0);
    const loadingExpense = roundMoney(reqRow.loading_expense || 0);
    const otherExpense = roundMoney(reqRow.other_expense || 0);
    const totalAcquisitionCost = roundMoney(reqRow.total_acquisition_cost);
    const movementDate = reqRow.purchase_date
      ? String(reqRow.purchase_date).slice(0, 10)
      : new Date().toISOString().slice(0, 10);

    let product;
    let beforeQty = 0;

    if (reqRow.product_id) {
      product = await productModel.findByIdForUpdate(reqRow.product_id, connection);
      if (!product) throw notFound('Referenced product not found');
      beforeQty = roundQty(product.stock_quantity);
      const afterQty = roundQty(beforeQty + qty);
      product = await productModel.updateStock(product.id, afterQty, purchaseCost, connection);
    } else {
      // Auto-generate unique Product ID for new product
      const sku = generateProductId();
      product = await productModel.create(
        {
          sku,
          barcode: null,
          name: reqRow.product_name,
          category: reqRow.category || 'General',
          unit: reqRow.unit || 'pcs',
          cost_price: purchaseCost,
          selling_price: roundMoney(reqRow.selling_price || purchaseCost),
          stock_quantity: qty,
          reorder_level: roundQty(reqRow.reorder_level ?? 5),
          description: reqRow.description || null,
        },
        connection
      );
    }

    const afterQty = roundQty(product.stock_quantity);

    const movement = await inventoryModel.createMovement(
      {
        product_id: product.id,
        movement_type: 'PRODUCT_IN',
        quantity: qty,
        quantity_before: beforeQty,
        quantity_after: afterQty,
        unit_cost: purchaseCost,
        transport_expense: transportExpense,
        loading_expense: loadingExpense,
        other_expense: otherExpense,
        total_acquisition_cost: totalAcquisitionCost,
        supplier_id: reqRow.supplier_id || null,
        reason: `Confirmed procurement ${reqRow.request_code}`,
        movement_date: movementDate,
        reference_type: 'PROCUREMENT_REQUEST',
        reference_id: reqRow.id,
        performed_by: actor.id,
      },
      connection
    );

    // Record linked acquisition expenses once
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
            title: `${exp.label} expense — ${product.name} (${reqRow.request_code})`,
            amount: exp.amount,
            payment_method: 'CASH',
            expense_date: movementDate,
            reference_type: 'PROCUREMENT_REQUEST',
            reference_id: reqRow.id,
            notes: `Auto-recorded upon confirming procurement ${reqRow.request_code}`,
            recorded_by: actor.id,
          },
          connection
        );
      }
    }

    const updatedRequest = await procurementModel.markConfirmed(
      id,
      { productId: product.id, confirmedBy: actor.id, inventoryMovementId: movement.id },
      connection
    );

    await createNotification(
      {
        target_role: ROLES.OWNER,
        type: 'PROCUREMENT_CONFIRMED',
        title: `Procurement Confirmed: ${reqRow.request_code}`,
        message: `${actor.full_name} confirmed Product IN for ${qty} ${product.unit} of ${product.name} (${product.sku}).`,
        reference_type: 'procurement_request',
        reference_id: id,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.PROCUREMENT_CONFIRM,
        entityType: 'procurement_request',
        entityId: id,
        metadata: {
          request_code: reqRow.request_code,
          product_id: product.id,
          product_sku: product.sku,
          quantity: qty,
          total_acquisition_cost: totalAcquisitionCost,
        },
        ...meta,
      },
      connection
    );

    return { procurement: updatedRequest, product, movement };
  });
}
