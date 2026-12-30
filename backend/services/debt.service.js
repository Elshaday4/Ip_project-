import { query, withTransaction } from '../config/db.js';
import * as debtModel from '../models/debt.model.js';
import * as customerModel from '../models/customer.model.js';
import { badRequest, conflict, notFound } from '../utils/AppError.js';
import { roundMoney } from '../utils/money.js';
import { generateBorrowId } from '../utils/receipt.js';
import { AUDIT_ACTIONS, ROLES } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';
import { createNotification } from './notification.service.js';

export async function listDebts(filters, pagination) {
  return debtModel.findAll({ ...filters, ...pagination });
}

export async function getDebtById(id) {
  const debt = await debtModel.findById(id);
  if (!debt) throw notFound('Debt record not found');
  return debt;
}

export async function getDebtByBorrowId(borrowId) {
  const debt = await debtModel.findByBorrowId(borrowId);
  if (!debt) throw notFound('Borrow record not found');
  return debt;
}

export async function createDebt(payload, actor, meta = {}) {
  const principal = roundMoney(payload.principal_amount);

  return withTransaction(async (connection) => {
    const customer = await customerModel.findById(payload.customer_id, connection);
    if (!customer || !customer.is_active) {
      throw badRequest('Customer does not exist or is inactive');
    }

    const debt = await debtModel.create(
      {
        borrow_id: generateBorrowId(),
        customer_id: customer.id,
        principal_amount: principal,
        due_date: payload.due_date || null,
        notes: payload.notes || null,
        created_by: actor.id,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.DEBT_CREATE,
        entityType: 'debt',
        entityId: debt.id,
        metadata: {
          borrow_id: debt.borrow_id,
          customer_id: customer.id,
          principal_amount: principal,
        },
        ...meta,
      },
      connection
    );

    return debt;
  });
}

export async function recordRepayment(debtId, payload, actor, meta = {}) {
  const amount = roundMoney(payload.amount);

  return withTransaction(async (connection) => {
    const debt = await debtModel.findByIdForUpdate(debtId, connection);
    if (!debt) throw notFound('Debt record not found');

    if (debt.status === 'PAID') {
      throw conflict('This debt has already been fully paid', 'DEBT_ALREADY_PAID');
    }
    if (debt.status === 'CANCELLED') {
      throw conflict('Cannot record repayment on a cancelled debt', 'DEBT_CANCELLED');
    }

    const outstandingBefore = roundMoney(debt.outstanding_balance);
    if (amount > outstandingBefore) {
      throw badRequest(
        `Repayment amount (${amount}) exceeds outstanding balance (${outstandingBefore})`,
        { outstanding_balance: outstandingBefore },
        'OVERPAYMENT_NOT_ALLOWED'
      );
    }

    const repayment = await debtModel.createRepayment(
      {
        debt_id: debt.id,
        customer_id: debt.customer_id,
        amount,
        method: payload.method,
        reference_code: payload.reference_code ? String(payload.reference_code).trim() : null,
        notes: payload.notes || null,
        received_by: actor.id,
      },
      connection
    );

    const nextAmountPaid = roundMoney(Number(debt.amount_paid) + amount);
    const nextOutstanding = Math.max(0, roundMoney(outstandingBefore - amount));
    const nextStatus = nextOutstanding === 0 ? 'PAID' : 'PARTIAL';

    const updatedDebt = await debtModel.updateBalance(
      debt.id,
      {
        amountPaid: nextAmountPaid,
        outstandingBalance: nextOutstanding,
        status: nextStatus,
      },
      connection
    );

    // Mirror repayment into linked credit_purchases (FK debt_id / sale_id first, legacy notes fallback)
    // Partial repayment -> PARTIAL; full repayment -> CLOSED
    let receiptNumber = null;
    if (debt.sale_id) {
      const saleRows = await query('SELECT receipt_number FROM sales WHERE id = ? LIMIT 1', [debt.sale_id], connection);
      receiptNumber = saleRows[0]?.receipt_number || null;
    }
    if (!receiptNumber && debt.notes) {
      const m = String(debt.notes).match(/SQF-\d{8}-[A-Z0-9]+/i);
      if (m) receiptNumber = m[0];
    }
    if (debt.id || debt.sale_id || receiptNumber) {
      const cpRows = await query(
        `SELECT id, total_amount, amount_paid, amount_owed, status
         FROM credit_purchases
         WHERE (debt_id = ? OR sale_id = ? OR notes LIKE ?) AND status IN ('OPEN', 'PARTIAL')
         ORDER BY id ASC
         FOR UPDATE`,
        [debt.id || -1, debt.sale_id || -1, receiptNumber ? `%Receipt: ${receiptNumber}%` : '__NONE__'],
        connection
      );
      let remainingPay = amount;
      for (const cp of cpRows) {
        if (remainingPay <= 0) break;
        const rowOwed = roundMoney(cp.amount_owed);
        const apply = Math.min(rowOwed, remainingPay);
        const nextCpPaid = roundMoney(Number(cp.amount_paid || 0) + apply);
        const nextCpOwed = Math.max(0, roundMoney(rowOwed - apply));
        const nextCpStatus = nextCpOwed <= 0 ? 'CLOSED' : 'PARTIAL';
        await query(
          `UPDATE credit_purchases
           SET amount_paid = ?, amount_owed = ?, status = ?
           WHERE id = ?`,
          [nextCpPaid, nextCpOwed, nextCpStatus, cp.id],
          connection
        );
        remainingPay = roundMoney(remainingPay - apply);
      }
    }

    await createNotification(
      {
        target_role: ROLES.OWNER,
        type: 'DEBT_REPAYMENT',
        title: `Debt Repayment: ${debt.borrow_id}`,
        message: `Repayment of ${amount.toFixed(2)} ETB received via ${payload.method}. Outstanding: ${nextOutstanding.toFixed(2)} ETB.`,
        reference_type: 'debt',
        reference_id: debt.id,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.DEBT_REPAYMENT,
        entityType: 'debt',
        entityId: debt.id,
        metadata: {
          borrow_id: debt.borrow_id,
          amount,
          method: payload.method,
          outstanding_after: nextOutstanding,
          status: nextStatus,
        },
        ...meta,
      },
      connection
    );

    return { debt: updatedDebt, repayment };
  });
}
