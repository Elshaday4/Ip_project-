import { query, withTransaction } from '../config/db.js';
import * as saleModel from '../models/sale.model.js';
import * as paymentModel from '../models/payment.model.js';
import * as productModel from '../models/product.model.js';
import * as variantModel from '../models/variant.model.js';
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
    // 1. Resolve barcode -> variant_id if supplied, and aggregate requested quantities
    const resolvedItems = [];
    const requestedVariantQty = new Map();
    const requestedProductQty = new Map();

    for (const rawItem of payload.items) {
      let variantId = rawItem.variant_id ? Number(rawItem.variant_id) : null;
      let productId = rawItem.product_id ? Number(rawItem.product_id) : null;
      const qty = roundQty(rawItem.quantity);

      if (!variantId && rawItem.barcode) {
        const scanned = await variantModel.findByBarcode(rawItem.barcode, connection);
        if (!scanned || !scanned.is_active) {
          throw badRequest(`Barcode "${rawItem.barcode}" not found or inactive`, null, 'INVALID_BARCODE');
        }
        variantId = scanned.id;
        productId = scanned.product_id;
      }

      if (variantId) {
        requestedVariantQty.set(variantId, roundQty((requestedVariantQty.get(variantId) || 0) + qty));
        resolvedItems.push({ variant_id: variantId, product_id: productId, quantity: qty });
      } else {
        requestedProductQty.set(productId, roundQty((requestedProductQty.get(productId) || 0) + qty));
        resolvedItems.push({ variant_id: null, product_id: productId, quantity: qty });
      }
    }

    // 2a. Lock and validate every package variant with FOR UPDATE
    const lockedVariants = new Map();
    for (const [variantId, totalQty] of requestedVariantQty.entries()) {
      const variant = await variantModel.findByIdForUpdate(variantId, connection);
      if (!variant || !variant.is_active) {
        throw badRequest(`Package variant ID ${variantId} not found or inactive`, null, 'INVALID_VARIANT');
      }
      if (roundQty(variant.stock_quantity) < totalQty) {
        throw badRequest(
          `Insufficient stock for ${variant.product_name} (${variant.package_label}). Available: ${variant.stock_quantity}, requested: ${totalQty}`,
          [{ variant_id: variantId, available: Number(variant.stock_quantity), requested: totalQty }],
          'INSUFFICIENT_STOCK'
        );
      }
      lockedVariants.set(variantId, variant);
    }

    // 2b. Lock and validate legacy product-only lines (backward compatible)
    const lockedProducts = new Map();
    for (const [productId, totalQty] of requestedProductQty.entries()) {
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

    for (const rawItem of resolvedItems) {
      const qty = rawItem.quantity;
      if (rawItem.variant_id) {
        const variant = lockedVariants.get(rawItem.variant_id);
        const unitPrice = roundMoney(variant.selling_price);
        const unitCost = roundMoney(variant.purchase_price);
        const subtotal = roundMoney(unitPrice * qty);
        grandTotal = roundMoney(grandTotal + subtotal);

        saleItems.push({
          product_id: variant.product_id,
          variant_id: variant.id,
          product_name: variant.product_name,
          variant_label: variant.package_label,
          unit_price: unitPrice,
          unit_cost: unitCost,
          quantity: qty,
          subtotal,
        });
      } else {
        const product = lockedProducts.get(rawItem.product_id);
        const unitPrice = roundMoney(product.selling_price);
        const unitCost = roundMoney(product.cost_price);
        const subtotal = roundMoney(unitPrice * qty);
        grandTotal = roundMoney(grandTotal + subtotal);

        saleItems.push({
          product_id: product.id,
          variant_id: null,
          product_name: product.name,
          variant_label: null,
          unit_price: unitPrice,
          unit_cost: unitCost,
          quantity: qty,
          subtotal,
        });
      }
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

    // Validate Owner-issued Borrow IDs OR Buyer Name + Phone + FAN for every BORROW allocation
    let resolvedCustomerName = payload.customer_name ? String(payload.customer_name).trim() : null;
    const directBuyerName = payload.buyer_name ? String(payload.buyer_name).trim() : null;
    const directBuyerPhone = payload.buyer_phone ? String(payload.buyer_phone).trim() : null;
    const directBuyerAddress = payload.buyer_address ? String(payload.buyer_address).trim() : null;
    const directBuyerFan = payload.buyer_fan ? String(payload.buyer_fan).replace(/[\s-]/g, '') : null;
    let usedDirectFanCredit = false;

    const borrowRunningByCustomer = new Map();
    for (const alloc of allocations) {
      if (alloc.method === 'BORROW') {
        if (!alloc.borrow_id && directBuyerFan && directBuyerName) {
          if (!/^\d{16}$/.test(directBuyerFan)) {
            throw badRequest('FAN (National ID) must be exactly 16 digits', null, 'INVALID_FAN');
          }
          if (!directBuyerPhone) {
            throw badRequest('Buyer phone number is required for credit sales', null, 'BUYER_PHONE_REQUIRED');
          }
          // Find existing customer by phone or create one cleanly
          const existingCust = await customerModel.findAll({ search: directBuyerPhone, limit: 10, offset: 0 }, connection);
          let cust = (existingCust.rows || []).find((c) => String(c.phone || '').trim() === directBuyerPhone);
          if (!cust) {
            cust = await customerModel.create(
              {
                full_name: directBuyerName,
                phone: directBuyerPhone,
                email: null,
                address: directBuyerAddress || null,
                notes: `National ID FAN: ${directBuyerFan}`,
              },
              connection
            );
          } else if (directBuyerAddress && !cust.address) {
            await customerModel.update(cust.id, { address: directBuyerAddress }, connection);
          }
          alloc.customer_id = cust.id;
          alloc.customer_borrow_id_id = null;
          alloc.issued_borrow_code = directBuyerFan;
          resolvedCustomerName = directBuyerName;
          usedDirectFanCredit = true;
          continue;
        }

        const borrowRecord = await validateBorrowIdCode(alloc.borrow_id, connection);
        const currentDebt = roundMoney(borrowRecord.outstanding_debt || 0);
        const addedInSale = roundMoney((borrowRunningByCustomer.get(borrowRecord.customer_id) || 0) + alloc.amount);
        const limit = borrowRecord.credit_limit !== undefined && borrowRecord.credit_limit !== null
          ? roundMoney(borrowRecord.credit_limit)
          : 5000;
        if (limit > 0 && currentDebt + addedInSale > limit) {
          throw badRequest(
            `Credit limit exceeded for ${borrowRecord.customer_name}. Limit: ${limit.toFixed(2)} ETB, current debt: ${currentDebt.toFixed(2)} ETB, requested: ${addedInSale.toFixed(2)} ETB`,
            null,
            'CREDIT_LIMIT_EXCEEDED'
          );
        }
        borrowRunningByCustomer.set(borrowRecord.customer_id, addedInSale);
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

    // 6. Create sale items (+ mirror to credit_purchases when paid on credit via National ID FAN)
    for (let i = 0; i < saleItems.length; i++) {
      const item = saleItems[i];
      const saleItemId = await saleModel.createSaleItem({ sale_id: saleId, ...item }, connection);
      if (usedDirectFanCredit) {
        const cpCode = `CRP-${receiptNumber.replace(/^SQF-/, '')}-${i + 1}`;
        const label = item.variant_label ? `${item.product_name} (${item.variant_label})` : item.product_name;
        await query(
          `INSERT INTO credit_purchases (
            credit_code, sale_id, sale_item_id, product_id, variant_id,
            buyer_name, buyer_fan, product_name, quantity,
            unit_price, total_amount, amount_paid, amount_owed, status, notes, recorded_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'OPEN', ?, ?)`,
          [
            cpCode,
            saleId,
            saleItemId || null,
            item.product_id || null,
            item.variant_id || null,
            directBuyerName,
            directBuyerFan,
            label,
            item.quantity,
            item.unit_price,
            item.subtotal,
            item.subtotal,
            `Phone: ${directBuyerPhone}${directBuyerAddress ? ` | Address: ${directBuyerAddress}` : ''} | Receipt: ${receiptNumber}`,
            actor.id,
          ],
          connection
        );
      }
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

    // 8a. Deduct stock per package variant exactly once
    for (const [variantId, totalQty] of requestedVariantQty.entries()) {
      const variant = lockedVariants.get(variantId);
      const before = roundQty(variant.stock_quantity);
      const after = roundQty(before - totalQty);

      const updatedVariant = await variantModel.updateStock(
        variantId,
        after,
        { addSoldQty: totalQty },
        connection
      );

      await inventoryModel.createMovement(
        {
          product_id: variant.product_id,
          variant_id: variantId,
          variant_label: variant.package_label,
          movement_type: 'SALE',
          quantity: totalQty,
          quantity_before: before,
          quantity_after: after,
          unit_cost: variant.purchase_price,
          reason: `Sale ${receiptNumber} (${variant.package_label})`,
          reference_type: 'SALE',
          reference_id: saleId,
          performed_by: actor.id,
        },
        connection
      );

      if (updatedVariant.is_low_stock || updatedVariant.is_out_of_stock) {
        await createNotification(
          {
            target_role: ROLES.OWNER,
            type: 'LOW_STOCK',
            title: `${updatedVariant.is_out_of_stock ? 'Out of Stock' : 'Low Stock'}: ${updatedVariant.product_name} (${updatedVariant.package_label})`,
            message: `${updatedVariant.product_name} — ${updatedVariant.package_label} has ${updatedVariant.stock_quantity} left (${updatedVariant.percentage_sold}% sold).`,
            reference_type: 'product_variant',
            reference_id: variantId,
          },
          connection
        );
      }
    }

    // 8b. Deduct stock for legacy product-only lines (backward compatible)
    for (const [productId, totalQty] of requestedProductQty.entries()) {
      const product = lockedProducts.get(productId);
      const before = roundQty(product.stock_quantity);
      const after = roundQty(before - totalQty);

      const updatedProduct = await productModel.updateStock(productId, after, undefined, connection);
      await query(
        'UPDATE products SET sold_since_restock = COALESCE(sold_since_restock, 0) + ? WHERE id = ?',
        [totalQty, productId],
        connection
      );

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

    if (actor.role !== ROLES.CASHIER) {
      throw forbidden('Only Cashiers can cancel their own sales. Owners cannot cancel sales.', 'OWNER_CANNOT_CANCEL_SALE');
    }

    if (actor.role === ROLES.CASHIER && sale.cashier_id !== actor.id) {
      throw forbidden('Cashiers can only cancel their own sales', 'CANNOT_CANCEL_OTHERS_SALE');
    }

    if (sale.status === 'CANCELLED') {
      throw conflict('This sale has already been cancelled', 'SALE_ALREADY_CANCELLED');
    }

    const items = await saleModel.findItemsBySaleId(id, connection);

    // Restore stock per exact variant or legacy product exactly once
    const restoreVariantMap = new Map();
    const restoreProductMap = new Map();
    for (const item of items) {
      if (item.variant_id) {
        const vid = Number(item.variant_id);
        restoreVariantMap.set(vid, roundQty((restoreVariantMap.get(vid) || 0) + Number(item.quantity)));
      } else {
        const pid = Number(item.product_id);
        restoreProductMap.set(pid, roundQty((restoreProductMap.get(pid) || 0) + Number(item.quantity)));
      }
    }

    for (const [variantId, qty] of restoreVariantMap.entries()) {
      const variant = await variantModel.findByIdForUpdate(variantId, connection);
      if (!variant) continue;
      const before = roundQty(variant.stock_quantity);
      const after = roundQty(before + qty);
      await variantModel.updateStock(variantId, after, { subSoldQty: qty }, connection);
      await inventoryModel.createMovement(
        {
          product_id: variant.product_id,
          variant_id: variantId,
          variant_label: variant.package_label,
          movement_type: 'SALE_CANCELLATION',
          quantity: qty,
          quantity_before: before,
          quantity_after: after,
          unit_cost: variant.purchase_price,
          reason: `Cancelled sale ${sale.receipt_number} (${variant.package_label}): ${reason}`,
          reference_type: 'SALE_CANCELLATION',
          reference_id: id,
          performed_by: actor.id,
        },
        connection
      );
    }

    for (const [productId, qty] of restoreProductMap.entries()) {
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

    // Close linked Credit Purchases (FK sale_id first, legacy notes fallback)
    await query(
      `UPDATE credit_purchases
       SET status = 'CLOSED', amount_owed = 0
       WHERE (sale_id = ? OR notes LIKE ?) AND status <> 'CLOSED'`,
      [id, `%Receipt: ${sale.receipt_number}%`],
      connection
    );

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

/**
 * Per-item / Partial-quantity sale cancellation for Cashiers (#12).
 * - Supports Cancel All OR Cancel Specific Quantity (0 < qty <= remaining item qty)
 * - No Owner approval required for Cashiers on their own sales
 * - Restores exact stock, decrements sold_since_restock, recalculates sale/payment totals
 *   and allocations (BORROW first -> CASH -> BANK), notifies Owner, logs audit trail.
 */
export async function cancelSaleItem(saleId, itemId, payload, actor, meta = {}) {
  const reason = String(payload.reason || '').trim();
  if (!reason) throw badRequest('Cancellation reason is required');

  const preSale = await saleModel.findById(saleId);
  if (!preSale) throw notFound('Sale not found');
  if (actor.role !== ROLES.CASHIER) {
    throw forbidden('Only Cashiers can cancel items from their own sales.', 'OWNER_CANNOT_CANCEL_SALE');
  }
  if (preSale.cashier_id !== actor.id) {
    throw forbidden('Cashiers can only cancel items from their own sales', 'CANNOT_CANCEL_OTHERS_SALE');
  }
  if (preSale.status === 'CANCELLED') {
    throw conflict('This sale has already been cancelled', 'SALE_ALREADY_CANCELLED');
  }

  const preItems = preSale.items || [];
  const preTarget = preItems.find((i) => Number(i.id) === Number(itemId));
  if (!preTarget) throw notFound('Sale item not found in this transaction');

  const remainingItemQty = roundQty(preTarget.quantity);
  const requestedQty = payload.quantity !== undefined && payload.quantity !== null && payload.quantity !== ''
    ? roundQty(payload.quantity)
    : remainingItemQty;

  if (!(requestedQty > 0)) {
    throw badRequest('Cancel quantity must be greater than zero', null, 'INVALID_CANCEL_QTY');
  }
  if (requestedQty > remainingItemQty) {
    throw badRequest(
      `Cannot cancel ${requestedQty}; only ${remainingItemQty} remaining for ${preTarget.product_name}`,
      null,
      'CANCEL_QTY_EXCEEDS_ITEM'
    );
  }

  const isCancellingAllOfItem = requestedQty === remainingItemQty;
  if (isCancellingAllOfItem && preItems.length <= 1) {
    const cancelled = await cancelSale(saleId, payload, actor, meta);
    return { mode: 'WHOLE_SALE', cancelled_qty: requestedQty, cancelled_item: preTarget, sale: cancelled };
  }

  return withTransaction(async (connection) => {
    const sale = await saleModel.findByIdForUpdate(saleId, connection);
    if (!sale) throw notFound('Sale not found');
    if (sale.status === 'CANCELLED') {
      throw conflict('This sale has already been cancelled', 'SALE_ALREADY_CANCELLED');
    }

    const items = await saleModel.findItemsBySaleId(saleId, connection);
    const targetItem = items.find((i) => Number(i.id) === Number(itemId));
    if (!targetItem) throw notFound('Sale item not found in this transaction');

    const unitPrice = roundMoney(targetItem.unit_price);
    const cancelSubtotal = roundMoney(unitPrice * requestedQty);
    const nextItemQty = roundQty(Number(targetItem.quantity) - requestedQty);
    const nextItemSubtotal = roundMoney(unitPrice * nextItemQty);
    const newTotal = Math.max(0, roundMoney(Number(sale.total_amount) - cancelSubtotal));

    // 1. Restore stock for cancelled quantity & update sold_since_restock (exact variant if present)
    if (targetItem.variant_id) {
      const variant = await variantModel.findByIdForUpdate(Number(targetItem.variant_id), connection);
      if (variant) {
        const before = roundQty(variant.stock_quantity);
        const after = roundQty(before + requestedQty);
        await variantModel.updateStock(variant.id, after, { subSoldQty: requestedQty }, connection);
        await inventoryModel.createMovement(
          {
            product_id: variant.product_id,
            variant_id: variant.id,
            variant_label: variant.package_label,
            movement_type: 'SALE_CANCELLATION',
            quantity: requestedQty,
            quantity_before: before,
            quantity_after: after,
            unit_cost: variant.purchase_price,
            reason: `Cancelled ${requestedQty} of ${targetItem.product_name} (${variant.package_label}) from ${sale.receipt_number}: ${reason}`,
            reference_type: isCancellingAllOfItem ? 'SALE_ITEM_CANCELLATION' : 'SALE_PARTIAL_CANCELLATION',
            reference_id: saleId,
            performed_by: actor.id,
          },
          connection
        );
      }
    } else {
      const product = await productModel.findByIdForUpdate(Number(targetItem.product_id), connection);
      if (product) {
        const before = roundQty(product.stock_quantity);
        const after = roundQty(before + requestedQty);
        await productModel.updateStock(product.id, after, undefined, connection);
        await query(
          'UPDATE products SET sold_since_restock = GREATEST(0, COALESCE(sold_since_restock, 0) - ?) WHERE id = ?',
          [requestedQty, product.id],
          connection
        );
        await inventoryModel.createMovement(
          {
            product_id: product.id,
            movement_type: 'SALE_CANCELLATION',
            quantity: requestedQty,
            quantity_before: before,
            quantity_after: after,
            unit_cost: product.cost_price,
            reason: `Cancelled ${requestedQty} of ${targetItem.product_name} from ${sale.receipt_number}: ${reason}`,
            reference_type: isCancellingAllOfItem ? 'SALE_ITEM_CANCELLATION' : 'SALE_PARTIAL_CANCELLATION',
            reference_id: saleId,
            performed_by: actor.id,
          },
          connection
        );
      }
    }

    // 2. Delete item row (if full item cancelled) or update remaining qty/subtotal (partial)
    if (isCancellingAllOfItem) {
      await query('DELETE FROM sale_items WHERE id = ? AND sale_id = ?', [itemId, saleId], connection);
    } else {
      await query(
        'UPDATE sale_items SET quantity = ?, subtotal = ? WHERE id = ? AND sale_id = ?',
        [nextItemQty, nextItemSubtotal, itemId, saleId],
        connection
      );
    }

    // Mirror item cancellation to credit_purchases (FK sale_item_id first, legacy notes fallback)
    const cpItemLabel = targetItem.variant_label
      ? `${targetItem.product_name} (${targetItem.variant_label})`
      : targetItem.product_name;
    if (isCancellingAllOfItem) {
      await query(
        `UPDATE credit_purchases
         SET status = 'CLOSED', amount_owed = 0
         WHERE (sale_item_id = ? OR ((sale_id = ? OR notes LIKE ?) AND product_name = ?)) AND status <> 'CLOSED'`,
        [itemId, saleId, `%Receipt: ${sale.receipt_number}%`, cpItemLabel],
        connection
      );
    } else {
      await query(
        `UPDATE credit_purchases
         SET quantity = ?,
             total_amount = ?,
             amount_owed = GREATEST(0, ? - amount_paid),
             status = CASE WHEN (? - amount_paid) <= 0 THEN 'CLOSED' ELSE status END
         WHERE (sale_item_id = ? OR ((sale_id = ? OR notes LIKE ?) AND product_name = ?)) AND status <> 'CLOSED'`,
        [
          nextItemQty,
          nextItemSubtotal,
          nextItemSubtotal,
          nextItemSubtotal,
          itemId,
          saleId,
          `%Receipt: ${sale.receipt_number}%`,
          cpItemLabel,
        ],
        connection
      );
    }

    await query(
      'UPDATE sales SET subtotal = ?, total_amount = ? WHERE id = ?',
      [newTotal, newTotal, saleId],
      connection
    );

    // 3. Adjust payment & allocations (BORROW first -> CASH -> BANK)
    await query('UPDATE payments SET total_amount = ? WHERE sale_id = ?', [newTotal, saleId], connection);
    const allocs = await paymentModel.findAllocationsBySaleId(saleId, connection);
    const methodOrder = { BORROW: 1, CASH: 2, BANK: 3 };
    const sortedAllocs = [...allocs]
      .filter((a) => a.status === 'COMPLETED')
      .sort((a, b) => (methodOrder[a.method] || 9) - (methodOrder[b.method] || 9));

    let remainingToReduce = cancelSubtotal;
    for (const alloc of sortedAllocs) {
      if (remainingToReduce <= 0) break;
      const currentAmt = roundMoney(alloc.amount);
      const deduct = Math.min(currentAmt, remainingToReduce);
      const nextAmt = roundMoney(currentAmt - deduct);
      remainingToReduce = roundMoney(remainingToReduce - deduct);

      if (nextAmt <= 0) {
        await query("UPDATE payment_allocations SET amount = 0, status = 'REVERSED' WHERE id = ?", [alloc.id], connection);
      } else {
        await query('UPDATE payment_allocations SET amount = ? WHERE id = ?', [nextAmt, alloc.id], connection);
      }

      if (alloc.method === 'BORROW') {
        const linkedDebts = await debtModel.findBySaleId(saleId, connection);
        const matchDebt = linkedDebts.find((d) => Number(d.payment_allocation_id) === Number(alloc.id));
        if (matchDebt && matchDebt.status !== 'CANCELLED') {
          const nextPrincipal = Math.max(0, roundMoney(Number(matchDebt.principal_amount) - deduct));
          const nextOutstanding = Math.max(0, roundMoney(Number(matchDebt.outstanding_balance) - deduct));
          if (nextPrincipal <= 0) {
            await debtModel.markCancelled(matchDebt.id, connection);
          } else {
            const nextStatus = nextOutstanding <= 0 ? 'PAID' : (Number(matchDebt.amount_paid) > 0 ? 'PARTIAL' : 'OPEN');
            await query(
              'UPDATE debts SET principal_amount = ?, outstanding_balance = ?, status = ? WHERE id = ?',
              [nextPrincipal, nextOutstanding, nextStatus, matchDebt.id],
              connection
            );
          }
        }
      }
    }

    await createNotification(
      {
        target_role: ROLES.OWNER,
        type: 'SALE_CANCELLED',
        title: `${isCancellingAllOfItem ? 'Item' : 'Partial Qty'} Cancelled: ${targetItem.product_name} (${sale.receipt_number})`,
        message: `${actor.full_name} cancelled ${requestedQty} x ${targetItem.product_name} (${cancelSubtotal.toFixed(2)} ETB) from ${sale.receipt_number}. Reason: ${reason}. Remaining total: ${newTotal.toFixed(2)} ETB.`,
        reference_type: 'sale',
        reference_id: saleId,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.SALE_CANCEL,
        entityType: 'sale_item',
        entityId: itemId,
        metadata: {
          sale_id: saleId,
          receipt_number: sale.receipt_number,
          product_name: targetItem.product_name,
          cancelled_qty: requestedQty,
          remaining_qty: nextItemQty,
          cancelled_subtotal: cancelSubtotal,
          remaining_sale_total: newTotal,
          reason,
        },
        ...meta,
      },
      connection
    );

    const updatedSale = await saleModel.findById(saleId, connection);
    return {
      mode: isCancellingAllOfItem ? 'SINGLE_ITEM' : 'PARTIAL_ITEM',
      cancelled_qty: requestedQty,
      remaining_qty: nextItemQty,
      cancelled_item: targetItem,
      sale: updatedSale,
    };
  });
}
