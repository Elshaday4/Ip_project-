import * as productRequestService from '../services/productRequest.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = { status: req.query.status };
  const { rows, total } = await productRequestService.listRequests(filters, pagination, req.user);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getById(req, res) {
  const request = await productRequestService.getRequestById(Number(req.params.id), req.user);
  return sendSuccess(res, request);
}

export async function create(req, res) {
  const request = await productRequestService.createRequest(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, request, 'Product request submitted successfully');
}

export async function updateStatus(req, res) {
  const request = await productRequestService.updateRequestStatus(
    Number(req.params.id),
    req.body,
    req.user,
    getRequestMeta(req)
  );
  return sendSuccess(res, request, 'Product request updated successfully');
}
