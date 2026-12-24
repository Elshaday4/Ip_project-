import { withTransaction } from '../config/db.js';
import * as debtModel from '../models/debt.model.js';
import * as customerModel from '../models/customer.model.js';
import { badRequest, conflict, notFound } from '../utils/AppError.js';
import { roundMoney } from '../utils/money.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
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

export async function createDebt(payload, actor, meta = {}) {
  const principal = roundMoney(payload.principal_amount);
  if (principal <= 0) throw badRequest('Principal amount must be greater than zero');

  return withTransaction(async (connection) => {
    const customer = await customerModel.findByIdForUpdate(payload.customer_id, connection);
    if (!customer || !customer.is_active) {
      throw badRequest('Customer does not exist or is inactive');
    }

    const creditLimit = roundMoney(customer.credit_limit);
    const currentDebt = roundMoney(customer.current_debt);
    if (creditLimit > 0 && roundMoney(currentDebt + principal) > creditLimit) {
      throw badRequest(
        `Credit limit exceeded for ${customer.full_name}. Limit: ${creditLimit}, current debt: ${currentDebt}, requested: ${principal}`,
        null,
        'CREDIT_LIMIT_EXCEEDED'
      );
    }

    const debt = await debtModel.create(
      {
        customer_id: customer.id,
        sale_id: payload.sale_id || null,
        principal_amount: principal,
        due_date: payload.due_date || null,
        notes: payload.notes || null,
        created_by: actor.id,
      },
      connection
    );

    await customerModel.updateDebt(customer.id, roundMoney(currentDebt + principal), connection);

    await createNotification(
      {
        target_role: 'owner',
        type: 'debt_created',
        title: `New Debt Recorded: ${customer.full_name}`,
        message: `Debt of ${principal.toFixed(2)} ETB recorded for ${customer.full_name}.`,
        reference_type: 'debt',
        reference_id: debt.id,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.DEBT_CREATE,
        entityType: 'debt',
        entityId: debt.id,
        details: { customer_id: customer.id, principal_amount: principal, due_date: payload.due_date || null },
        ...meta,
      },
      connection
    );

    return debt;
  });
}

export async function recordDebtPayment(debtId, payload, actor, meta = {}) {
  const amount = roundMoney(payload.amount);
  if (amount <= 0) throw badRequest('Payment amount must be greater than zero');

  return withTransaction(async (connection) => {
    const debt = await debtModel.findByIdForUpdate(debtId, connection);
    if (!debt) throw notFound('Debt record not found');

    if (debt.status === 'paid') {
      throw conflict('This debt has already been fully paid', 'DEBT_ALREADY_PAID');
    }
    if (debt.status === 'cancelled') {
      throw conflict('Cannot record payment on a cancelled debt', 'DEBT_CANCELLED');
    }

    const remainingBefore = roundMoney(debt.remaining_balance);
    if (amount > remainingBefore) {
      throw badRequest(
        `Payment amount (${amount}) exceeds remaining balance (${remainingBefore})`,
        { remaining_balance: remainingBefore },
        'OVERPAYMENT_NOT_ALLOWED'
      );
    }

    const payment = await debtModel.createPayment(
      {
        debt_id: debt.id,
        customer_id: debt.customer_id,
        amount,
        payment_method: payload.payment_method,
        reference_code: payload.reference_code ? String(payload.reference_code).trim() : null,
        notes: payload.notes || null,
        received_by: actor.id,
      },
      connection
    );

    const nextAmountPaid = roundMoney(Number(debt.amount_paid) + amount);
    const nextRemaining = Math.max(0, roundMoney(remainingBefore - amount));
    const nextStatus = nextRemaining === 0 ? 'paid' : 'partial';

    const updatedDebt = await debtModel.updateBalance(
      debt.id,
      {
        amountPaid: nextAmountPaid,
        remainingBalance: nextRemaining,
        status: nextStatus,
      },
      connection
    );

    const customer = await customerModel.findByIdForUpdate(debt.customer_id, connection);
    if (customer) {
      const nextCustomerDebt = Math.max(0, roundMoney(Number(customer.current_debt) - amount));
      await customerModel.updateDebt(customer.id, nextCustomerDebt, connection);
    }

    await createNotification(
      {
        target_role: 'owner',
        type: 'debt_payment',
        title: `Debt Payment Received`,
        message: `${customer ? customer.full_name : 'Customer'} paid ${amount.toFixed(2)} ETB via ${payload.payment_method}. Remaining balance: ${nextRemaining.toFixed(2)} ETB.`,
        reference_type: 'debt',
        reference_id: debt.id,
      },
      connection
    );

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.DEBT_PAYMENT,
        entityType: 'debt',
        entityId: debt.id,
        details: {
          amount,
          payment_method: payload.payment_method,
          remaining_after: nextRemaining,
          status: nextStatus,
        },
        ...meta,
      },
      connection
    );

    return { debt: updatedDebt, payment };
  });
}

export async function cancelDebt(debtId, actor, meta = {}) {
  return withTransaction(async (connection) => {
    const debt = await debtModel.findByIdForUpdate(debtId, connection);
    if (!debt) throw notFound('Debt record not found');
    if (debt.status === 'cancelled') throw conflict('Debt is already cancelled');
    if (debt.status === 'paid') throw conflict('Cannot cancel a fully paid debt');

    const remaining = roundMoney(debt.remaining_balance);
    const updatedDebt = await debtModel.markCancelled(debtId, connection);

    if (remaining > 0) {
      const customer = await customerModel.findByIdForUpdate(debt.customer_id, connection);
      if (customer) {
        const nextDebt = Math.max(0, roundMoney(Number(customer.current_debt) - remaining));
        await customerModel.updateDebt(customer.id, nextDebt, connection);
      }
    }

    await recordAudit(
      {
        userId: actor.id,
        action: AUDIT_ACTIONS.DEBT_CANCEL,
        entityType: 'debt',
        entityId: debtId,
        details: { reversed_balance: remaining },
        ...meta,
      },
      connection
    );

    return updatedDebt;
  });
}
