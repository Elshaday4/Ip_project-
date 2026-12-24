import * as expenseService from '../services/expense.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    category: req.query.category,
    paymentMethod: req.query.payment_method,
    search: req.query.search,
    startDate: req.query.startDate,
    endDate: req.query.endDate,
  };
  const { rows, total } = await expenseService.listExpenses(filters, pagination);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getById(req, res) {
  const expense = await expenseService.getExpenseById(Number(req.params.id));
  return sendSuccess(res, expense);
}

export async function create(req, res) {
  const expense = await expenseService.createExpense(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, expense, 'Expense recorded successfully');
}

export async function update(req, res) {
  const expense = await expenseService.updateExpense(Number(req.params.id), req.body, req.user, getRequestMeta(req));
  return sendSuccess(res, expense, 'Expense updated successfully');
}

export async function remove(req, res) {
  const result = await expenseService.deleteExpense(Number(req.params.id), req.user, getRequestMeta(req));
  return sendSuccess(res, result, 'Expense deleted successfully');
}
