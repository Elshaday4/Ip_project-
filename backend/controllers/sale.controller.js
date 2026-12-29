import * as saleService from '../services/sale.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    search: req.query.search,
    cashierId: req.query.cashier_id,
    paymentMode: req.query.payment_mode,
    status: req.query.status,
    startDate: req.query.startDate,
    endDate: req.query.endDate,
  };
  const { rows, total } = await saleService.listSales(filters, pagination, req.user);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function listItems(req, res) {
  const pagination = parsePagination(req.query, { page: 1, limit: 50, maxLimit: 200 });
  const filters = {
    search: req.query.search,
    cashierId: req.query.cashier_id,
    paymentMode: req.query.payment_mode,
    status: req.query.status,
    startDate: req.query.startDate,
    endDate: req.query.endDate,
  };
  const { rows, total } = await saleService.listSaleItemsHistory(filters, pagination, req.user);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getById(req, res) {
  const sale = await saleService.getSaleById(Number(req.params.id), req.user);
  return sendSuccess(res, sale);
}

export async function getByReceipt(req, res) {
  const sale = await saleService.getSaleByReceipt(req.params.receiptNumber, req.user);
  return sendSuccess(res, sale);
}

export async function create(req, res) {
  const sale = await saleService.createSale(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, sale, 'Sale completed successfully');
}

export async function cancel(req, res) {
  const sale = await saleService.cancelSale(Number(req.params.id), req.body, req.user, getRequestMeta(req));
  return sendSuccess(res, sale, 'Sale cancelled and stock restored successfully');
}

export async function cancelItem(req, res) {
  const result = await saleService.cancelSaleItem(
    Number(req.params.id),
    Number(req.params.itemId),
    req.body,
    req.user,
    getRequestMeta(req)
  );
  return sendSuccess(res, result, 'Item cancellation processed and stock restored');
}
