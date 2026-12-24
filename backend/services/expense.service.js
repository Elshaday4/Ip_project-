import * as expenseModel from '../models/expense.model.js';
import { notFound } from '../utils/AppError.js';
import { roundMoney } from '../utils/money.js';
import { AUDIT_ACTIONS } from '../config/constants.js';
import { recordAudit } from './auditLog.service.js';

export async function listExpenses(filters, pagination) {
  return expenseModel.findAll({ ...filters, ...pagination });
}

export async function getExpenseById(id) {
  const expense = await expenseModel.findById(id);
  if (!expense) throw notFound('Expense not found');
  return expense;
}

export async function createExpense(payload, actor, meta = {}) {
  const expense = await expenseModel.create({
    category: payload.category,
    title: payload.title.trim(),
    amount: roundMoney(payload.amount),
    payment_method: payload.payment_method || 'cash',
    expense_date: payload.expense_date || new Date().toISOString().slice(0, 10),
    reference_code: payload.reference_code ? String(payload.reference_code).trim() : null,
    notes: payload.notes || null,
    recorded_by: actor.id,
  });

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.EXPENSE_CREATE,
    entityType: 'expense',
    entityId: expense.id,
    details: { category: expense.category, title: expense.title, amount: expense.amount },
    ...meta,
  });

  return expense;
}

export async function updateExpense(id, payload, actor, meta = {}) {
  const existing = await expenseModel.findById(id);
  if (!existing) throw notFound('Expense not found');

  const updates = {};
  if (payload.category !== undefined) updates.category = payload.category;
  if (payload.title !== undefined) updates.title = payload.title.trim();
  if (payload.amount !== undefined) updates.amount = roundMoney(payload.amount);
  if (payload.payment_method !== undefined) updates.payment_method = payload.payment_method;
  if (payload.expense_date !== undefined) updates.expense_date = payload.expense_date;
  if (payload.reference_code !== undefined) {
    updates.reference_code = payload.reference_code ? String(payload.reference_code).trim() : null;
  }
  if (payload.notes !== undefined) updates.notes = payload.notes;

  const updated = await expenseModel.update(id, updates);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.EXPENSE_UPDATE,
    entityType: 'expense',
    entityId: id,
    details: { fields: Object.keys(updates) },
    ...meta,
  });

  return updated;
}

export async function deleteExpense(id, actor, meta = {}) {
  const existing = await expenseModel.findById(id);
  if (!existing) throw notFound('Expense not found');

  await expenseModel.remove(id);

  await recordAudit({
    userId: actor.id,
    action: AUDIT_ACTIONS.EXPENSE_DELETE,
    entityType: 'expense',
    entityId: id,
    details: { title: existing.title, amount: existing.amount },
    ...meta,
  });

  return { deleted: true };
}
