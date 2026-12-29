import * as borrowIdService from '../services/borrowId.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    search: req.query.search,
    customerId: req.query.customer_id,
    status: req.query.status,
  };
  const { rows, total } = await borrowIdService.listBorrowIds(filters, pagination);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getById(req, res) {
  const record = await borrowIdService.getBorrowIdById(Number(req.params.id));
  return sendSuccess(res, record);
}

export async function validateCode(req, res) {
  const record = await borrowIdService.validateBorrowIdCode(req.params.code);
  return sendSuccess(res, record, 'Borrow ID is valid and active');
}

export async function issue(req, res) {
  const record = await borrowIdService.issueBorrowId(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, record, 'Borrow ID issued successfully');
}

export async function updateStatus(req, res) {
  const record = await borrowIdService.updateBorrowIdStatus(
    Number(req.params.id),
    req.body,
    req.user,
    getRequestMeta(req)
  );
  return sendSuccess(res, record, 'Borrow ID status updated');
}

export async function predictions(req, res) {
  const data = await borrowIdService.getEligibleCandidates({
    min_purchases: req.query.min_purchases,
    min_total_spent: req.query.min_total_spent,
    max_days_since_last: req.query.max_days_since_last,
  });
  return sendSuccess(res, data);
}

export async function autoEvaluate(req, res) {
  const data = await borrowIdService.autoEvaluateAndIssueBorrowIds(req.body || {}, req.user, getRequestMeta(req));
  return sendSuccess(res, data, `Issued ${data.issued_count} new Borrow ID(s)`);
}
