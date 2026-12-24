import { withTransaction } from '../config/db.js';
import * as saleModel from '../models/sale.model.js';
import * as paymentModel from '../models/payment.model.js';
import * as productModel from '../models/product.model.js';
import * as customerModel from '../models/customer.model.js';
import * as inventoryModel from '../models/inventory.model.js';
import * as debtModel from '../models/debt.model.js';
import * as deliveryModel from '../models/delivery.model.js';
import { validateBorrowIdCode } from './borrowId.service.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/AppError.js';
import { roundMoney, roundQty } from '../utils/money.js';
import { generateDebtCode, generateDeliveryCode, generateReceiptNumber } from '../utils/receipt.js';
import { AUDIT_ACTIONS, ROLES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { checkAndNotifyLowStock, createNotification } from './notification.service.js';

export async function listSales(filters, pagination, actor) {
  const effectiveFilters = { ...filters };
  // Cashiers view their own sales history
  if (actor.role === ROLES.CASHIER) {
    effectiveFilters.cashierId = actor.id;
  }
  return saleModel.findAll({ ...effectiveFilters, ...pagination });
}

export async function listSaleItemsHistory(filters, pagination, actor) {
  const effectiveFilters = { ...filters };
  if (actor.role === ROLES.CASHIER) {
    effectiveFilters.cashierId = actor.id;
  }
  return saleModel.findLineItemsHistory({ ...effectiveFilters, ...pagination });
}

export async function getSaleById(id, actor) {
  const sale = await saleModel.findById(id);
  if (!sale) throw notFound('Sale not found');
  if (actor.role === ROLES.CASHIER && sale.cashier_id !== actor.id) {
    throw forbidden('You can only view your own sales');
  }
  return sale;
}

export async function getSaleByReceipt(receiptNumber, actor) {
  const sale = await saleModel.findByReceiptNumber(receiptNumber);
  if (!sale) throw notFound('Sale receipt not found');
  if (actor.role === ROLES.CASHIER && sale.cashier_id !== actor.id) {
    throw forbidden('You can only view your own sales');
  }
  return sale;
}

/**
 * Multi-product sale creation inside a single MySQL transaction:
 * - Ignores any client-supplied prices or totals (strictly server-calculated from DB)
 * - Uses FOR UPDATE row locking to prevent concurrent overselling
 * - Validates dynamic payment allocations (CASH, BANK, BORROW, MULTIPLE)
 * - Supports multiple BORROW allocations linked to DIFFERENT customers in one sale
 * - Deducts stock once, creates inventory movements, creates debt records with unique Borrow IDs,
 *   sends notifications, logs audit trail, and rolls back everything on any failure.
 */
export async function createSale(payload, actor, meta = {}) {
  return withTransaction(async (connection) => {
    // 1. Aggregate requested quantities per product
    const requestedQtyMap = new Map();
    for (const item of payload.items) {
      const pid = Number(item.product_id);
      const q = roundQty(item.quantity);
      requestedQtyMap.set(pid, roundQty((requestedQtyMap.get(pid) || 0) + q));
    }

    // 2. Lock and validate every product with FOR UPDATE
    const lockedProducts = new Map();
    for (const [productId, totalQty] of requestedQtyMap.entries()) {
      const product = await productModel.findByIdForUpdate(productId, connection);
      if (!product || !product.is_active) {
        throw badRequest(`Product ID ${productId} not found or inactive`, null, 'INVALID_PRODUCT');
      }
      if (roundQty(product.stock_quantity) < totalQty) {
        throw badRequest(
          `Insufficient stock for ${product.name}. Available: ${product.stock_quantity}, requested: ${totalQty}`,
          [{ product_id: productId, available: Number(product.stock_quantity), requested: totalQty }],
          'INSUFFICIENT_STOCK'
        );
      }
      lockedProducts.set(productId, product);
    }

    // 3. Server-side subtotal and grand total calculation (NEVER trust client prices/totals)
    const saleItems = [];
    let grandTotal = 0;

    for (const rawItem of payload.items) {
      const product = lockedProducts.get(Number(rawItem.product_id));
      const qty = roundQty(rawItem.quantity);
      const unitPrice = roundMoney(product.selling_price);
      const unitCost = roundMoney(product.cost_price);
      const subtotal = roundMoney(unitPrice * qty);
      grandTotal = roundMoney(grandTotal + subtotal);

      saleItems.push({
        product_id: product.id,
        product_name: product.name,
        unit_price: unitPrice,
        unit_cost: unitCost,
        quantity: qty,
        subtotal,
      });
    }

    // 4. Normalize and validate dynamic payment allocations
    const paymentMode = payload.payment_mode;
    let allocations = [];

    if (Array.isArray(payload.allocations) && payload.allocations.length > 0) {
      allocations = payload.allocations.map((a) => ({
        method: a.method,
        amount: roundMoney(a.amount),
        customer_id: a.customer_id ? Number(a.customer_id) : null,
        borrow_id: a.borrow_id ? String(a.borrow_id).trim().toUpperCase() : null,
        reference_code: a.reference_code ? String(a.reference_code).trim() : null,
        due_date: a.due_date || payload.due_date || null,
        notes: a.notes || null,
      }));
    } else if (paymentMode === 'MULTIPLE') {
      throw badRequest('allocations array is required for MULTIPLE payment_mode', null, 'ALLOCATIONS_REQUIRED');
    } else {
      allocations = [
        {
          method: paymentMode,
          amount: grandTotal,
          customer_id: payload.customer_id ? Number(payload.customer_id) : null,
          borrow_id: payload.borrow_id ? String(payload.borrow_id).trim().toUpperCase() : null,
          reference_code: payload.reference_code ? String(payload.reference_code).trim() : null,
          due_date: payload.due_date || null,
          notes: null,
        },
      ];
    }

    if (paymentMode === 'MULTIPLE' && allocations.length < 2) {
      throw badRequest('MULTIPLE payment_mode requires at least 2 payment allocations', null, 'INVALID_ALLOCATIONS');
    }

    if (paymentMode !== 'MULTIPLE' && allocations.some((a) => a.method !== paymentMode)) {
      throw badRequest(
        `All payment allocations must use method '${paymentMode}' when payment_mode is '${paymentMode}'`,
        null,
        'ALLOCATION_MODE_MISMATCH'
      );
    }

    const allocationsTotal = roundMoney(allocations.reduce((acc, a) => acc + a.amount, 0));
    if (allocationsTotal !== grandTotal) {
      throw badRequest(
        `Payment allocations total (${allocationsTotal}) must equal sale total (${grandTotal})`,
        { sale_total: grandTotal, allocations_total: allocationsTotal },
        'PAYMENT_TOTAL_MISMATCH'
      );
    }

    // Validate Owner-issued Borrow IDs for every BORROW allocation (Feature #6)
    let resolvedCustomerName = payload.customer_name ? String(payload.customer_name).trim() : null;
    for (const alloc of allocations) {
      if (alloc.method === 'BORROW') {
        const borrowRecord = await validateBorrowIdCode(alloc.borrow_id, connection);
        alloc.customer_id = borrowRecord.customer_id;
        alloc.customer_borrow_id_id = borrowRecord.id;
        alloc.issued_borrow_code = borrowRecord.borrow_id;
        if (!resolvedCustomerName) {
          resolvedCustomerName = borrowRecord.customer_name;
        }
      }
    }

    if (!resolvedCustomerName && payload.customer_id) {
      const cust = await customerModel.findById(Number(payload.customer_id), connection);
      if (cust) resolvedCustomerName = cust.full_name;
    }
    if (!resolvedCustomerName) {
      resolvedCustomerName = 'Walk-in Customer';
    }

    // 5. Create sale record
    const receiptNumber = generateReceiptNumber();
    const saleId = await saleModel.createSale(
      {
        receipt_number: receiptNumber,
        cashier_id: actor.id,
        customer_name: resolvedCustomerName,
        subtotal: grandTotal,
        total_amount: grandTotal,
        payment_mode: paymentMode,
        notes: payload.notes || null,
      },
      connection
    );

    // 6. Create sale items
    for (const item of saleItems) {
      await saleModel.createSaleItem({ sale_id: saleId, ...item }, connection);
    }

    // 7. Create payment & payment_allocations + debts for BORROW allocations
    const paymentId = await paymentModel.createPayment(
      {
        sale_id: saleId,
        payment_mode: paymentMode,
        total_amount: grandTotal,
        received_by: actor.id,
      },
      connection
    );

    for (const alloc of allocations) {
      const allocationId = await paymentModel.createAllocation(
        {
          payment_id: paymentId,
          sale_id: saleId,
          method: alloc.method,
          amount: alloc.amount,
          customer_id: alloc.customer_id,
          reference_code: alloc.issued_borrow_code || alloc.reference_code,
          notes: alloc.notes,
        },
        connection
      );

      if (alloc.method === 'BORROW') {
        await debtModel.create(
          {
            borrow_id: generateDebtCode(),
            customer_id: alloc.customer_id,
            sale_id: saleId,
            payment_allocation_id: allocationId,
            customer_borrow_id_id: alloc.customer_borrow_id_id,
            issued_borrow_code: alloc.issued_borrow_code,
            principal_amount: alloc.amount,
            due_date: alloc.due_date || null,
            notes: alloc.notes || `Credit from sale ${receiptNumber} (Borrow ID: ${alloc.issued_borrow_code})`,
            created_by: actor.id,
          },
          connection
        );
      }
    }

    // 8. Deduct stock exactly once & create inventory movements & check low stock
    for (const [productId, totalQty] of requestedQtyMap.entries()) {
      const product = lockedProducts.get(productId);
      const before = roundQty(product.stock_quantity);
      const after = roundQty(before - totalQty);

      const updatedProduct = await productModel.updateStock(productId, after, undefined, connection);

      await inventoryModel.createMovement(
        {
          product_id: productId,
          movement_type: 'SALE',
          quantity: totalQty,
          quantity_before: before,
          quantity_after: after,
          unit_cost: product.cost_price,
          reason: `Sale ${receiptNumber}`,
          reference_type: 'SALE',
          reference_id: saleId,
          performed_by: actor.id,
        },
        connection
      );

      await checkAndNotifyLowStock(updatedProduct, connection);
    }

    // 9. Create Delivery Request for Supplier Manager (Feature #9) & notify
    const delivery = await deliveryModel.create(
      {
        delivery_code: generateDeliveryCode(),
        sale_id: saleId,
        receipt_number: receiptNumber,
        customer_name: resolvedCustomerName,
        cashier_id: actor.id,
      },
      connection
    );

    await createNotification(
      {
        target_role: ROLES.SUPPLIER_MANAGER,
        type: 'DELIVERY_REQUEST',
        title: `Order for ${resolvedCustomerName} (${receiptNumber})`,
        message: `${actor.full_name} completed a sale with ${saleItems.length} item(s). Please prepare and confirm delivery.`,
        reference_type: 'delivery_request',
        reference_id: delivery.id,
      },
      connection
    );

    // 10. Notify Owner of completed sale
    await createNotification(
      {
        target_role: ROLES.OWNER,
        type: 'SALE_COMPLETED',
        title: `Sale Completed: ${receiptNumber}`,
        message: `${actor.full_name} completed a ${paymentMode} sale for ${resolvedCustomerName} totaling ${grandTotal.toFixed(2)} ETB.`,
        reference_type: 'sale',
        reference_id: saleId,
      },
      connection
    );

    // 10. Audit log
    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.SALE_CREATE,
        entityType: 'sale',
        entityId: saleId,
        metadata: {
          receipt_number: receiptNumber,
          total_amount: grandTotal,
          payment_mode: paymentMode,
          item_count: saleItems.length,
          allocation_count: allocations.length,
        },
        ...meta,
      },
      connection
    );

    return saleModel.findById(saleId, connection);
  });
}

/**
 * Sale cancellation inside a single MySQL transaction:
 * - Cashiers can cancel THEIR OWN sales without Owner approval
 * - Owner can cancel any sale
 * - Mandatory reason, never physically deletes sale, prevents duplicate cancellation
 * - Restores stock exactly once & creates SALE_CANCELLATION inventory movements
 * - Marks payment and payment_allocations as REVERSED
 * - Reverses all linked debts (status = CANCELLED, outstanding_balance = 0)
 * - Notifies Owner and records audit log
 */
export async function cancelSale(id, payload, actor, meta = {}) {
  const reason = payload.reason.trim();

  return withTransaction(async (connection) => {
    const sale = await saleModel.findByIdForUpdate(id, connection);
    if (!sale) throw notFound('Sale not found');

    if (actor.role === ROLES.CASHIER && sale.cashier_id !== actor.id) {
      throw forbidden('Cashiers can only cancel their own sales', 'CANNOT_CANCEL_OTHERS_SALE');
    }

    if (sale.status === 'CANCELLED') {
      throw conflict('This sale has already been cancelled', 'SALE_ALREADY_CANCELLED');
    }

    const items = await saleModel.findItemsBySaleId(id, connection);

    // Restore stock per product exactly once
    const restoreMap = new Map();
    for (const item of items) {
      const pid = Number(item.product_id);
      restoreMap.set(pid, roundQty((restoreMap.get(pid) || 0) + Number(item.quantity)));
    }

    for (const [productId, qty] of restoreMap.entries()) {
      const product = await productModel.findByIdForUpdate(productId, connection);
      if (!product) continue;

      const before = roundQty(product.stock_quantity);
      const after = roundQty(before + qty);

      await productModel.updateStock(productId, after, undefined, connection);

      await inventoryModel.createMovement(
        {
          product_id: productId,
          movement_type: 'SALE_CANCELLATION',
          quantity: qty,
          quantity_before: before,
          quantity_after: after,
          unit_cost: product.cost_price,
          reason: `Cancelled sale ${sale.receipt_number}: ${reason}`,
          reference_type: 'SALE_CANCELLATION',
          reference_id: id,
          performed_by: actor.id,
        },
        connection
      );
    }

    // Reverse payments & allocations
    await paymentModel.reverseBySaleId(id, connection);

    // Reverse linked Borrow debts
    const linkedDebts = await debtModel.findBySaleId(id, connection);
    for (const debt of linkedDebts) {
      if (debt.status !== 'CANCELLED') {
        await debtModel.markCancelled(debt.id, connection);
      }
    }

    // Cancel active Delivery Request (Feature #9)
    await deliveryModel.cancelBySaleId(id, connection);

    // Mark sale CANCELLED
    const cancelledSale = await saleModel.markCancelled(
      id,
      { cancelledBy: actor.id, reason },
      connection
    );

    await createNotification(
      {
        target_role: ROLES.OWNER,
        type: 'SALE_CANCELLED',
        title: `Sale Cancelled: ${sale.receipt_number}`,
        message: `Sale ${sale.receipt_number} (${Number(sale.total_amount).toFixed(2)} ETB) was cancelled by ${actor.full_name}. Reason: ${reason}`,
        reference_type: 'sale',
        reference_id: id,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.SALE_CANCEL,
        entityType: 'sale',
        entityId: id,
        metadata: {
          receipt_number: sale.receipt_number,
          total_amount: Number(sale.total_amount),
          reason,
        },
        ...meta,
      },
      connection
    );

    return cancelledSale;
  });
}
