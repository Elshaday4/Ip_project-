import * as creditPurchaseService from '../services/creditPurchase.service.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const { rows, total } = await creditPurchaseService.listCreditPurchases(
    {
      status: req.query.status,
      search: req.query.search,
    },
    pagination
  );
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function lookupByFan(req, res) {
  const result = await creditPurchaseService.lookupCreditByFan(req.params.fan);
  return sendSuccess(res, result);
}

export async function create(req, res) {
  const record = await creditPurchaseService.createCreditPurchase(req.body, req.user);
  return sendCreated(res, record, 'Credit purchase recorded successfully');
}
