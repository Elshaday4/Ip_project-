import * as procurementService from '../services/procurement.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    status: req.query.status,
    supplierId: req.query.supplier_id,
    startDate: req.query.startDate,
    endDate: req.query.endDate,
  };
  const { rows, total } = await procurementService.listProcurements(filters, pagination);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getById(req, res) {
  const record = await procurementService.getProcurementById(Number(req.params.id));
  return sendSuccess(res, record);
}

export async function create(req, res) {
  const record = await procurementService.createProcurement(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, record, 'Procurement request sent to Supplier Manager');
}

export async function update(req, res) {
  const record = await procurementService.updateAndResubmitProcurement(
    Number(req.params.id),
    req.body,
    req.user,
    getRequestMeta(req)
  );
  return sendSuccess(res, record, 'Procurement request updated and resubmitted');
}

export async function confirm(req, res) {
  const result = await procurementService.confirmProcurement(
    Number(req.params.id),
    req.user,
    getRequestMeta(req)
  );
  return sendSuccess(res, result, 'Product IN confirmed and stock updated');
}

export async function mismatch(req, res) {
  const record = await procurementService.reportMismatch(
    Number(req.params.id),
    req.body,
    req.user,
    getRequestMeta(req)
  );
  return sendSuccess(res, record, 'Mismatch reported to Owner. Stock was not updated.');
}

export async function receive(req, res) {
  const result = await procurementService.receiveProcurement(
    Number(req.params.id),
    req.body,
    req.user,
    getRequestMeta(req)
  );
  return sendSuccess(res, result, result.message || 'Receiving status recorded');
}
