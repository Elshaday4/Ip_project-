import * as deliveryService from '../services/delivery.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendPaginated, sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    status: req.query.status,
    search: req.query.search,
  };
  const { rows, total } = await deliveryService.listDeliveries(filters, pagination, req.user);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getById(req, res) {
  const record = await deliveryService.getDeliveryById(Number(req.params.id));
  return sendSuccess(res, record);
}

export async function updateStatus(req, res) {
  const record = await deliveryService.updateDeliveryStatus(
    Number(req.params.id),
    req.body,
    req.user,
    getRequestMeta(req)
  );
  return sendSuccess(res, record, 'Delivery status updated');
}
