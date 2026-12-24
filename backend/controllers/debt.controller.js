import * as debtService from '../services/debt.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    customerId: req.query.customer_id,
    status: req.query.status,
    borrowId: req.query.borrow_id,
    overdue: req.query.overdue,
    startDate: req.query.startDate,
    endDate: req.query.endDate,
  };
  const { rows, total } = await debtService.listDebts(filters, pagination);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getById(req, res) {
  const debt = await debtService.getDebtById(Number(req.params.id));
  return sendSuccess(res, debt);
}

export async function getByBorrowId(req, res) {
  const debt = await debtService.getDebtByBorrowId(req.params.borrowId);
  return sendSuccess(res, debt);
}

export async function create(req, res) {
  const debt = await debtService.createDebt(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, debt, 'Borrow record created successfully');
}

export async function addRepayment(req, res) {
  const result = await debtService.recordRepayment(
    Number(req.params.id),
    req.body,
    req.user,
    getRequestMeta(req)
  );
  return sendCreated(res, result, 'Debt repayment recorded successfully');
}
