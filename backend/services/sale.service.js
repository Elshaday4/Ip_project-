import { withTransaction } from '../config/db.js';
import * as saleModel from '../models/sale.model.js';
import * as productModel from '../models/product.model.js';
import * as customerModel from '../models/customer.model.js';
import * as inventoryModel from '../models/inventory.model.js';
import * as debtModel from '../models/debt.model.js';
import { badRequest, conflict, notFound } from '../utils/AppError.js';
import { roundMoney, roundQty } from '../utils/money.js';
import { generateReceiptNumber } from '../utils/receipt.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { checkAndNotifyStockLevel, createNotification } from './notification.service.js';

export async function listSales(filters, pagination) {
  return saleModel.findAll({ ...filters, ...pagination });
}

export async function getSaleById(id) {
  const sale = await saleModel.findById(id);
  if (!sale) throw notFound('Sale not found');
  return sale;
}

export async function getSaleByReceipt(receiptNumber) {
  const sale = await saleModel.findByReceiptNumber(receiptNumber);
  if (!sale) throw notFound('Sale receipt not found');
  return sale;
}

/**
 * Creates a multi-product sale inside a single MySQL transaction:
 * - Locks products with FOR UPDATE and verifies stock
 * - Calculates subtotal, discounts, tax, and total
 * - Validates split payments (cash, telebirr, cbe_birr, bank_transfer, card, borrow)
 * - Enforces customer & credit limit when borrow amount > 0
 * - Deducts stock & creates inventory movements
 * - Creates debt record & updates customer.current_debt if borrowed
 * - Triggers low-stock / debt notifications and audit log
 */
export async function createSale(payload, actor, meta = {}) {
  return withTransaction(async (connection) => {
    let customer = null;
    if (payload.customer_id) {
      customer = await customerModel.findByIdForUpdate(payload.customer_id, connection);
      if (!customer || !customer.is_active) {
        throw badRequest('Selected customer does not exist or is inactive');
      }
    }

    // Aggregate quantities per product_id in case same product appears multiple times
    const requestedQtyMap = new Map();
    for (const item of payload.items) {
      const pid = Number(item.product_id);
      const q = roundQty(item.quantity);
      requestedQtyMap.set(pid, roundQty((requestedQtyMap.get(pid) || 0) + q));
    }

    // Lock and load each product
    const lockedProducts = new Map();
    for (const [productId, totalQty] of requestedQtyMap.entries()) {
      const product = await productModel.findByIdForUpdate(productId, connection);
      if (!product || !product.is_active) {
        throw badRequest(`Product ID ${productId} not found or inactive`);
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

    // Calculate line items and subtotal
    const saleItems = [];
    let subtotal = 0;

    for (const rawItem of payload.items) {
      const product = lockedProducts.get(Number(rawItem.product_id));
      const qty = roundQty(rawItem.quantity);
      const unitPrice = rawItem.unit_price !== undefined ? roundMoney(rawItem.unit_price) : roundMoney(product.selling_price);
      const unitCost = roundMoney(product.cost_price);
      const lineDiscount = roundMoney(rawItem.discount_amount || 0);
      const grossLine = roundMoney(unitPrice * qty);

      if (lineDiscount > grossLine) {
        throw badRequest(`Line discount for ${product.name} cannot exceed line total`);
      }

      const lineTotal = roundMoney(grossLine - lineDiscount);
      subtotal = roundMoney(subtotal + lineTotal);

      saleItems.push({
        product_id: product.id,
        product_name: product.name,
        unit_price: unitPrice,
        unit_cost: unitCost,
        quantity: qty,
        discount_amount: lineDiscount,
        line_total: lineTotal,
      });
    }

    const discountAmount = roundMoney(payload.discount_amount || 0);
    if (discountAmount > subtotal) {
      throw badRequest('Sale discount cannot exceed subtotal');
    }

    const taxAmount = roundMoney(payload.tax_amount || 0);
    const totalAmount = roundMoney(subtotal - discountAmount + taxAmount);

    // Process split payments (default to single full cash payment if omitted)
    const rawPayments =
      Array.isArray(payload.payments) && payload.payments.length > 0
        ? payload.payments
        : [{ payment_method: 'cash', amount: totalAmount }];

    const payments = rawPayments.map((p) => ({
      payment_method: p.payment_method,
      amount: roundMoney(p.amount),
      reference_code: p.reference_code ? String(p.reference_code).trim() : null,
    }));

    let paidTotal = 0;
    let borrowTotal = 0;
    let cashTotal = 0;

    for (const p of payments) {
      if (p.payment_method === 'borrow') {
        borrowTotal = roundMoney(borrowTotal + p.amount);
      } else {
        paidTotal = roundMoney(paidTotal + p.amount);
        if (p.payment_method === 'cash') {
          cashTotal = roundMoney(cashTotal + p.amount);
        }
      }
    }

    const coveredTotal = roundMoney(paidTotal + borrowTotal);
    if (coveredTotal < totalAmount) {
      throw badRequest(
        `Insufficient payment amount. Total: ${totalAmount}, provided: ${coveredTotal}`,
        { total_amount: totalAmount, provided_amount: coveredTotal },
        'INSUFFICIENT_PAYMENT'
      );
    }

    const overpaid = roundMoney(coveredTotal - totalAmount);
    if (overpaid > cashTotal) {
      throw badRequest(
        'Overpayment is only allowed when paying with cash (for change return).'
      );
    }

    const changeAmount = overpaid;
    const netAmountPaid = roundMoney(paidTotal - changeAmount);

    // Validate customer and credit limit for borrow sales
    if (borrowTotal > 0) {
      if (!customer) {
        throw badRequest(
          'A customer must be selected for borrow/credit sales',
          null,
          'CUSTOMER_REQUIRED_FOR_BORROW'
        );
      }
      const creditLimit = roundMoney(customer.credit_limit);
      const currentDebt = roundMoney(customer.current_debt);
      if (creditLimit > 0 && roundMoney(currentDebt + borrowTotal) > creditLimit) {
        throw badRequest(
          `Credit limit exceeded for ${customer.full_name}. Limit: ${creditLimit}, current debt: ${currentDebt}, requested borrow: ${borrowTotal}`,
          {
            credit_limit: creditLimit,
            current_debt: currentDebt,
            requested_borrow: borrowTotal,
          },
          'CREDIT_LIMIT_EXCEEDED'
        );
      }
    }

    let paymentStatus = 'paid';
    if (borrowTotal >= totalAmount && netAmountPaid === 0) {
      paymentStatus = 'unpaid';
    } else if (borrowTotal > 0) {
      paymentStatus = 'partial';
    }

    const receiptNumber = generateReceiptNumber();

    const saleId = await saleModel.createSale(
      {
        receipt_number: receiptNumber,
        customer_id: customer ? customer.id : null,
        cashier_id: actor.id,
        subtotal,
        discount_amount: discountAmount,
        tax_amount: taxAmount,
        total_amount: totalAmount,
        amount_paid: netAmountPaid,
        debt_amount: borrowTotal,
        change_amount: changeAmount,
        payment_status: paymentStatus,
        notes: payload.notes || null,
      },
      connection
    );

    // Insert sale items
    for (const item of saleItems) {
      await saleModel.createSaleItem({ sale_id: saleId, ...item }, connection);
    }

    // Deduct stock per product and record inventory movements
    for (const [productId, totalQty] of requestedQtyMap.entries()) {
      const product = lockedProducts.get(productId);
      const before = roundQty(product.stock_quantity);
      const after = roundQty(before - totalQty);

      const updatedProduct = await productModel.updateStock(productId, after, undefined, connection);

      await inventoryModel.createMovement(
        {
          product_id: productId,
          supplier_id: product.supplier_id || null,
          movement_type: 'sale',
          quantity_change: -totalQty,
          quantity_before: before,
          quantity_after: after,
          unit_cost: product.cost_price,
          reference_type: 'sale',
          reference_id: saleId,
          reason: `Sale ${receiptNumber}`,
          performed_by: actor.id,
        },
        connection
      );

      await checkAndNotifyStockLevel(updatedProduct, connection);
    }

    // Insert split payments
    for (const p of payments) {
      await saleModel.createSalePayment(
        {
          sale_id: saleId,
          payment_method: p.payment_method,
          amount: p.amount,
          reference_code: p.reference_code,
          received_by: actor.id,
        },
        connection
      );
    }

    // Create debt record if borrow amount > 0
    let debtRecord = null;
    if (borrowTotal > 0 && customer) {
      debtRecord = await debtModel.create(
        {
          customer_id: customer.id,
          sale_id: saleId,
          principal_amount: borrowTotal,
          due_date: payload.debt_due_date || null,
          notes: `Credit from sale ${receiptNumber}`,
          created_by: actor.id,
        },
        connection
      );

      const newDebt = roundMoney(Number(customer.current_debt) + borrowTotal);
      await customerModel.updateDebt(customer.id, newDebt, connection);

      await createNotification(
        {
          target_role: 'owner',
          type: 'debt_created',
          title: `New Credit Sale: ${customer.full_name}`,
          message: `${customer.full_name} borrowed ${borrowTotal.toFixed(2)} ETB on receipt ${receiptNumber}.`,
          reference_type: 'debt',
          reference_id: debtRecord.id,
        },
        connection
      );
    }

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.SALE_CREATE,
        entityType: 'sale',
        entityId: saleId,
        details: {
          receipt_number: receiptNumber,
          total_amount: totalAmount,
          amount_paid: netAmountPaid,
          debt_amount: borrowTotal,
          payment_status: paymentStatus,
          item_count: saleItems.length,
        },
        ...meta,
      },
      connection
    );

    const createdSale = await saleModel.findById(saleId, connection);
    return { ...createdSale, debt: debtRecord };
  });
}

/**
 * Cancels a completed sale:
 * - Restores stock for all sale items & records 'sale_cancellation' movements
 * - Cancels linked debt (if any) and reduces customer.current_debt by remaining balance
 * - Marks sale as cancelled
 * - Creates notification & audit log
 */
export async function cancelSale(id, payload, actor, meta = {}) {
  const reason = payload.reason.trim();

  return withTransaction(async (connection) => {
    const sale = await saleModel.findByIdForUpdate(id, connection);
    if (!sale) throw notFound('Sale not found');
    if (sale.status === 'cancelled') {
      throw conflict('This sale has already been cancelled', 'SALE_ALREADY_CANCELLED');
    }

    const items = await saleModel.findItemsBySaleId(id, connection);

    // Group restoration by product_id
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
          supplier_id: product.supplier_id || null,
          movement_type: 'sale_cancellation',
          quantity_change: qty,
          quantity_before: before,
          quantity_after: after,
          unit_cost: product.cost_price,
          reference_type: 'sale',
          reference_id: id,
          reason: `Cancelled sale ${sale.receipt_number}: ${reason}`,
          performed_by: actor.id,
        },
        connection
      );
    }

    // Reverse linked debt if exists
    const linkedDebt = await debtModel.findBySaleId(id, connection);
    if (linkedDebt && linkedDebt.status !== 'cancelled') {
      const remaining = roundMoney(linkedDebt.remaining_balance);
      await debtModel.markCancelled(linkedDebt.id, connection);

      if (remaining > 0) {
        const customer = await customerModel.findByIdForUpdate(linkedDebt.customer_id, connection);
        if (customer) {
          const nextDebt = Math.max(0, roundMoney(Number(customer.current_debt) - remaining));
          await customerModel.updateDebt(customer.id, nextDebt, connection);
        }
      }
    }

    const cancelledSale = await saleModel.markCancelled(
      id,
      { cancelledBy: actor.id, reason },
      connection
    );

    await createNotification(
      {
        target_role: 'owner',
        type: 'sale_cancelled',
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
        details: {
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
