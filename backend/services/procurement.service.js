import { query, withTransaction } from '../config/db.js';
import * as procurementModel from '../models/procurement.model.js';
import * as productModel from '../models/product.model.js';
import * as variantModel from '../models/variant.model.js';
import * as supplierModel from '../models/supplier.model.js';
import * as inventoryModel from '../models/inventory.model.js';
import * as expenseModel from '../models/expense.model.js';
import { badRequest, conflict, notFound } from '../utils/AppError.js';
import { roundMoney, roundQty } from '../utils/money.js';
import { generateBarcode, generateProcurementCode, generateProductId, generateVariantCode } from '../utils/receipt.js';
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
    return { id: supplier.id, name: supplier.name };
  }
  const rawName = String(payload.company_name || payload.supplier_name || '').trim();
  if (!rawName) return { id: null, name: null };

  // Match existing supplier by company name (case-insensitive) or create one cleanly
  const { rows } = await supplierModel.findAll({ search: rawName, limit: 20, offset: 0 });
  const exact = rows.find((s) => String(s.name || '').trim().toLowerCase() === rawName.toLowerCase());
  if (exact) return { id: exact.id, name: exact.name };

  const created = await supplierModel.create({
    name: rawName,
    contact_person: null,
    phone: null,
    email: null,
    address: null,
    notes: 'Added from buy request',
    created_by: actorId,
  });
  return { id: created.id, name: created.name };
}

function computeProcurementCosts(item) {
  const quantity = roundQty(item.quantity);
  if (quantity <= 0) throw badRequest('quantity must be greater than zero');

  const transportExpense = roundMoney(item.transport_expense || 0);
  const loadingExpense = roundMoney(item.loading_expense || 0);
  const otherExpense = roundMoney(item.other_expense || 0);

  // Clear calculation model:
  // If buy_cost_total is provided, use it directly as the total buy cost for the line.
  // Otherwise fall back to quantity * purchase_cost (for backwards compatibility).
  const hasTotalBuy = item.buy_cost_total !== undefined && item.buy_cost_total !== null && item.buy_cost_total !== '';
  const buyCostTotal = hasTotalBuy
    ? roundMoney(item.buy_cost_total)
    : roundMoney(quantity * roundMoney(item.purchase_cost || 0));

  const totalAcquisitionCost = roundMoney(
    buyCostTotal + transportExpense + loadingExpense + otherExpense
  );
  const costPerUnit = roundMoney(totalAcquisitionCost / quantity);
  const unitPurchaseCost = roundMoney(buyCostTotal / quantity);

  return {
    quantity,
    buyCostTotal,
    unitPurchaseCost,
    transportExpense,
    loadingExpense,
    otherExpense,
    totalAcquisitionCost,
    costPerUnit,
  };
}

async function createSingleProcurementItem(item, batchCode, actor, connection, meta) {
  const isNewProduct = !item.product_id;
  let existingProduct = null;

  if (!isNewProduct) {
    existingProduct = await productModel.findById(Number(item.product_id), connection);
    if (!existingProduct) throw badRequest('Selected product does not exist');
  }

  const supplier = await resolveSupplierId(item, actor.id);
  const costs = computeProcurementCosts(item);
  const purchaseDate = item.purchase_date
    ? String(item.purchase_date).slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const productName = existingProduct ? existingProduct.name : String(item.product_name || '').trim();
  if (!productName) {
    throw badRequest('product_name is required for a new product buy request');
  }

  const sellingPrice = item.selling_price !== undefined && item.selling_price !== '' && item.selling_price !== null
    ? roundMoney(item.selling_price)
    : (existingProduct ? roundMoney(existingProduct.selling_price) : 0);

  if (sellingPrice > 0 && sellingPrice <= costs.costPerUnit && !item.allow_below_cost) {
    throw badRequest(
      `Selling price (${sellingPrice.toFixed(2)} ETB) must be greater than Cost Per Unit (${costs.costPerUnit.toFixed(2)} ETB) for ${productName}`
    );
  }

  const request = await procurementModel.create(
    {
      request_code: generateProcurementCode(),
      batch_code: batchCode || null,
      product_id: existingProduct ? existingProduct.id : null,
      variant_id: item.variant_id ? Number(item.variant_id) : null,
      is_new_product: isNewProduct,
      product_name: productName,
      category: existingProduct ? (item.category || existingProduct.category) : (item.category || 'Solid').trim(),
      unit: existingProduct ? (item.unit || existingProduct.unit) : (item.unit || 'Kilogram (kg)').trim(),
      package_type: item.package_type || (item.unit ? String(item.unit).trim() : null),
      package_label: item.package_label ? String(item.package_label).trim() : null,
      package_size_value: item.package_size_value !== undefined && item.package_size_value !== null && item.package_size_value !== '' ? Number(item.package_size_value) : null,
      package_size_unit: item.package_size_unit ? String(item.package_size_unit).trim() : null,
      units_per_package: item.units_per_package ? Number(item.units_per_package) : 1,
      variant_barcode: item.variant_barcode ? String(item.variant_barcode).trim() : null,
      selling_price: sellingPrice,
      reorder_level: existingProduct ? roundQty(existingProduct.reorder_level) : roundQty(item.reorder_level ?? 5),
      description: existingProduct ? existingProduct.description : (item.description || null),
      supplier_id: supplier.id,
      company_name: supplier.name || (item.company_name ? String(item.company_name).trim() : null),
      quantity: costs.quantity,
      purchase_cost: costs.unitPurchaseCost,
      buy_cost_total: costs.buyCostTotal,
      transport_expense: costs.transportExpense,
      loading_expense: costs.loadingExpense,
      other_expense: costs.otherExpense,
      total_acquisition_cost: costs.totalAcquisitionCost,
      cost_per_unit: costs.costPerUnit,
      purchase_date: purchaseDate,
      requested_by: actor.id,
    },
    connection
  );

  await createNotification(
    {
      target_role: ROLES.SUPPLIER_MANAGER,
      type: 'PROCUREMENT_REQUEST',
      title: `New Buy Request: ${request.request_code}`,
      message: `Owner requested verification for ${costs.quantity} ${request.unit} of ${productName}${request.company_name ? ` from ${request.company_name}` : ''} (Total: ${costs.totalAcquisitionCost.toFixed(2)} ETB).`,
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
        batch_code: batchCode || null,
        product_name: productName,
        company_name: request.company_name,
        quantity: costs.quantity,
        total_acquisition_cost: costs.totalAcquisitionCost,
        cost_per_unit: costs.costPerUnit,
        is_new_product: isNewProduct,
      },
      ...meta,
    },
    connection
  );

  return request;
}

/**
 * Owner creates a single or multiple-item purchase request.
 * Does NOT add stock yet — Stock Manager must check & confirm Stock In.
 */
export async function createProcurement(payload, actor, meta = {}) {
  if (Array.isArray(payload.items) && payload.items.length > 0) {
    const batchCode = `BCH-${Date.now().toString(36).toUpperCase()}`;
    return withTransaction(async (connection) => {
      const created = [];
      for (const rawItem of payload.items) {
        const merged = {
          company_name: payload.company_name || payload.supplier_name || rawItem.company_name || rawItem.supplier_name,
          purchase_date: payload.purchase_date || rawItem.purchase_date,
          ...rawItem,
        };
        created.push(await createSingleProcurementItem(merged, batchCode, actor, connection, meta));
      }
      return { batch_code: batchCode, items: created, count: created.length };
    });
  }

  return withTransaction(async (connection) => {
    return createSingleProcurementItem(payload, null, actor, connection, meta);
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

  const resolvedSupplier =
    payload.company_name !== undefined || payload.supplier_name !== undefined || payload.supplier_id !== undefined
      ? await resolveSupplierId(payload, actor.id)
      : undefined;

  const costs = computeProcurementCosts({
    quantity: payload.quantity !== undefined ? payload.quantity : existing.quantity,
    buy_cost_total: payload.buy_cost_total !== undefined ? payload.buy_cost_total : existing.buy_cost_total,
    purchase_cost: payload.purchase_cost !== undefined ? payload.purchase_cost : existing.purchase_cost,
    transport_expense: payload.transport_expense !== undefined ? payload.transport_expense : existing.transport_expense,
    loading_expense: payload.loading_expense !== undefined ? payload.loading_expense : existing.loading_expense,
    other_expense: payload.other_expense !== undefined ? payload.other_expense : existing.other_expense,
  });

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
        supplier_id: resolvedSupplier ? resolvedSupplier.id : undefined,
        company_name: resolvedSupplier ? resolvedSupplier.name : undefined,
        quantity: costs.quantity,
        purchase_cost: costs.unitPurchaseCost,
        buy_cost_total: costs.buyCostTotal,
        transport_expense: costs.transportExpense,
        loading_expense: costs.loadingExpense,
        other_expense: costs.otherExpense,
        total_acquisition_cost: costs.totalAcquisitionCost,
        cost_per_unit: costs.costPerUnit,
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

async function upsertProcurementVariant(reqRow, product, addedQty, purchaseCost, connection) {
  let targetVariant = null;
  if (reqRow.variant_id) {
    targetVariant = await variantModel.findByIdForUpdate(Number(reqRow.variant_id), connection);
    if (targetVariant) {
      const vAfter = roundQty(Number(targetVariant.stock_quantity) + addedQty);
      targetVariant = await variantModel.updateStock(
        targetVariant.id,
        vAfter,
        { purchasePrice: purchaseCost, resetRestockBaseline: true },
        connection
      );
      return targetVariant;
    }
  }

  const label = variantModel.buildPackageLabel({
    package_type: reqRow.package_type || reqRow.unit || 'Unit',
    package_size_value: reqRow.package_size_value || 1,
    package_size_unit: reqRow.package_size_unit || reqRow.unit || 'units',
    units_per_package: reqRow.units_per_package || 1,
    package_label: reqRow.package_label,
  });
  const existingVars = await variantModel.findByProductId(product.id, { includeInactive: true }, connection);
  const matchVar = existingVars.find(
    (v) => String(v.package_label || '').trim().toLowerCase() === label.toLowerCase()
  );
  if (matchVar) {
    const vAfter = roundQty(Number(matchVar.stock_quantity) + addedQty);
    return variantModel.updateStock(
      matchVar.id,
      vAfter,
      { purchasePrice: purchaseCost, resetRestockBaseline: true },
      connection
    );
  }
  return variantModel.create(
    {
      product_id: product.id,
      variant_code: generateVariantCode(),
      barcode: reqRow.variant_barcode || generateBarcode(),
      package_type: reqRow.package_type || reqRow.unit || 'Unit',
      package_label: label,
      package_size_value: Number(reqRow.package_size_value || 1),
      package_size_unit: reqRow.package_size_unit || reqRow.unit || 'units',
      units_per_package: Number(reqRow.units_per_package || 1),
      stock_quantity: addedQty,
      purchase_price: purchaseCost,
      selling_price: roundMoney(reqRow.selling_price || product.selling_price || purchaseCost),
      reorder_level: roundQty(reqRow.reorder_level ?? product.reorder_level ?? 5),
    },
    connection
  );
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

    const totalExpected = roundQty(reqRow.base_quantity || reqRow.quantity);
    const prevDelivered = roundQty(reqRow.delivered_quantity || 0);
    const qty = roundQty(
      prevDelivered > 0
        ? Math.max(0, totalExpected - prevDelivered)
        : (Number(reqRow.remaining_quantity) > 0 ? Number(reqRow.remaining_quantity) : reqRow.quantity)
    );
    const purchaseCost = roundMoney(reqRow.cost_per_unit > 0 ? reqRow.cost_per_unit : reqRow.purchase_cost);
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
    await query(
      'UPDATE products SET starting_stock = ?, sold_since_restock = 0 WHERE id = ?',
      [afterQty, product.id],
      connection
    );

    // Package-size variant handling: always find or create exact variant WITHOUT merging different sizes
    const targetVariant = await upsertProcurementVariant(reqRow, product, qty, purchaseCost, connection);

    const movement = await inventoryModel.createMovement(
      {
        product_id: product.id,
        variant_id: targetVariant?.id || null,
        variant_label: targetVariant?.package_label || reqRow.package_label || null,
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
        reason: prevDelivered > 0
          ? `Confirmed remaining delivery (${qty} of ${totalExpected}) for ${reqRow.request_code}${targetVariant ? ` (${targetVariant.package_label})` : ''}`
          : `Confirmed procurement ${reqRow.request_code}${targetVariant ? ` (${targetVariant.package_label})` : ''}`,
        movement_date: movementDate,
        reference_type: 'PROCUREMENT_REQUEST',
        reference_id: reqRow.id,
        performed_by: actor.id,
      },
      connection
    );

    await query(
      "UPDATE procurement_requests SET variant_id = ?, delivered_quantity = ?, remaining_quantity = 0, receiving_status = 'DELIVERED' WHERE id = ?",
      [targetVariant?.id || null, totalExpected, id],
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

/**
 * Product-by-product receiving handler for Stock Manager (#15):
 * - DELIVERED: confirms remaining quantity via confirmProcurement
 * - PARTIALLY_DELIVERED: adds ONLY delivered_quantity, keeps remaining_quantity open
 * - NOT_DELIVERED: records problem, adds NO stock, notifies Owner
 * - WRONG_ITEM: records wrong item problem, adds NO stock, notifies Owner
 */
export async function receiveProcurement(id, payload, actor, meta = {}) {
  const status = payload.receiving_status;
  const notes = payload.notes ? String(payload.notes).trim() : null;

  if (status === 'DELIVERED') {
    const res = await confirmProcurement(id, actor, meta);
    await query(
      "UPDATE procurement_requests SET receiving_status = 'DELIVERED', delivered_quantity = COALESCE(base_quantity, quantity), remaining_quantity = 0, receiving_notes = ? WHERE id = ?",
      [notes, id]
    );
    return { ...res, receiving_status: 'DELIVERED', message: 'Full delivery confirmed and stock updated' };
  }

  return withTransaction(async (connection) => {
    const reqRow = await procurementModel.findByIdForUpdate(id, connection);
    if (!reqRow) throw notFound('Procurement request not found');
    if (reqRow.status === 'CONFIRMED') {
      throw conflict('This request has already been fully received', 'ALREADY_CONFIRMED');
    }

    const totalExpected = roundQty(reqRow.base_quantity || reqRow.quantity);
    const prevDelivered = roundQty(reqRow.delivered_quantity || 0);
    const openRemaining = Math.max(0, roundQty(totalExpected - prevDelivered));

    if (status === 'NOT_DELIVERED' || status === 'WRONG_ITEM') {
      await query(
        `UPDATE procurement_requests
         SET status = ?, receiving_status = ?, receiving_notes = ?, mismatch_reason = ?, mismatch_reported_by = ?, mismatch_reported_at = NOW()
         WHERE id = ?`,
        [status, status, notes, notes || (status === 'WRONG_ITEM' ? 'Wrong item delivered' : 'Not delivered'), actor.id, id],
        connection
      );

      await createNotification(
        {
          target_role: ROLES.OWNER,
          type: 'PROCUREMENT_MISMATCH',
          title: `${status === 'WRONG_ITEM' ? 'Wrong Item' : 'Not Delivered'}: ${reqRow.request_code}`,
          message: `${actor.full_name} marked ${reqRow.product_name} (${openRemaining} ${reqRow.unit}) as ${status.replace(/_/g, ' ')}.${notes ? ` Note: ${notes}` : ''} Stock was NOT increased.`,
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
          metadata: { request_code: reqRow.request_code, receiving_status: status, undelivered_qty: openRemaining, notes },
          ...meta,
        },
        connection
      );

      const updated = await procurementModel.findById(id, connection);
      return { procurement: updated, receiving_status: status, stock_added: 0, message: `Marked as ${status.replace(/_/g, ' ')}. Stock was not increased.` };
    }

    // PARTIALLY_DELIVERED
    const deliveredNow = roundQty(payload.delivered_quantity);
    if (!(deliveredNow > 0)) {
      throw badRequest('Delivered quantity must be greater than zero for partial delivery');
    }
    if (deliveredNow > openRemaining) {
      throw badRequest(`Delivered quantity (${deliveredNow}) exceeds remaining quantity (${openRemaining})`);
    }

    const purchaseCost = roundMoney(reqRow.cost_per_unit > 0 ? reqRow.cost_per_unit : reqRow.purchase_cost);
    let product;
    let beforeQty = 0;

    if (reqRow.product_id) {
      product = await productModel.findByIdForUpdate(reqRow.product_id, connection);
      if (!product) throw notFound('Referenced product not found');
      beforeQty = roundQty(product.stock_quantity);
      const afterQty = roundQty(beforeQty + deliveredNow);
      product = await productModel.updateStock(product.id, afterQty, purchaseCost, connection);
      await query(
        'UPDATE products SET starting_stock = ?, sold_since_restock = 0 WHERE id = ?',
        [afterQty, product.id],
        connection
      );
    } else {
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
          stock_quantity: deliveredNow,
          reorder_level: roundQty(reqRow.reorder_level ?? 5),
          description: reqRow.description || null,
        },
        connection
      );
    }

    // Always sync/create the exact package variant so partial deliveries appear immediately in All Stocks
    const targetVariant = await upsertProcurementVariant(reqRow, product, deliveredNow, purchaseCost, connection);

    const afterQty = roundQty(product.stock_quantity);
    const totalDelivered = roundQty(prevDelivered + deliveredNow);
    const nextRemaining = Math.max(0, roundQty(totalExpected - totalDelivered));
    const isNowComplete = nextRemaining === 0;

    const movement = await inventoryModel.createMovement(
      {
        product_id: product.id,
        variant_id: targetVariant?.id || null,
        variant_label: targetVariant?.package_label || reqRow.package_label || null,
        movement_type: 'PRODUCT_IN',
        quantity: deliveredNow,
        quantity_before: beforeQty,
        quantity_after: afterQty,
        unit_cost: purchaseCost,
        total_acquisition_cost: roundMoney(deliveredNow * purchaseCost),
        supplier_id: reqRow.supplier_id || null,
        reason: `Partial delivery (${deliveredNow}/${totalExpected}) for ${reqRow.request_code}${targetVariant ? ` (${targetVariant.package_label})` : ''}`,
        movement_date: new Date().toISOString().slice(0, 10),
        reference_type: 'PROCUREMENT_REQUEST',
        reference_id: reqRow.id,
        performed_by: actor.id,
      },
      connection
    );

    await query(
      `UPDATE procurement_requests
       SET product_id = ?, variant_id = ?, delivered_quantity = ?, remaining_quantity = ?,
           status = ?, receiving_status = ?, receiving_notes = ?,
           inventory_movement_id = ?, confirmed_by = ?, confirmed_at = NOW()
       WHERE id = ?`,
      [
        product.id,
        targetVariant?.id || null,
        totalDelivered,
        nextRemaining,
        isNowComplete ? 'CONFIRMED' : 'PARTIALLY_DELIVERED',
        isNowComplete ? 'DELIVERED' : 'PARTIALLY_DELIVERED',
        notes,
        movement.id,
        actor.id,
        id,
      ],
      connection
    );

    await createNotification(
      {
        target_role: ROLES.OWNER,
        type: isNowComplete ? 'PROCUREMENT_CONFIRMED' : 'PROCUREMENT_MISMATCH',
        title: `${isNowComplete ? 'Delivery Completed' : 'Partial Delivery'}: ${reqRow.request_code}`,
        message: `${actor.full_name} received ${deliveredNow} of ${totalExpected} ${reqRow.unit} for ${reqRow.product_name}. Remaining: ${nextRemaining}.`,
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
        metadata: { request_code: reqRow.request_code, delivered_now: deliveredNow, total_delivered: totalDelivered, remaining: nextRemaining },
        ...meta,
      },
      connection
    );

    const updated = await procurementModel.findById(id, connection);
    return {
      procurement: updated,
      product,
      movement,
      stock_added: deliveredNow,
      remaining_quantity: nextRemaining,
      message: isNowComplete
        ? 'Final delivery confirmed — full stock received'
        : `Partial delivery confirmed (+${deliveredNow}). Remaining outstanding: ${nextRemaining}.`,
    };
  });
}
