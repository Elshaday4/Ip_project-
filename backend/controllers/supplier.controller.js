import * as supplierService from '../services/supplier.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    search: req.query.search,
    isActive: req.query.is_active,
  };
  const { rows, total } = await supplierService.listSuppliers(filters, pagination);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getById(req, res) {
  const supplier = await supplierService.getSupplierById(Number(req.params.id));
  return sendSuccess(res, supplier);
}

export async function create(req, res) {
  const supplier = await supplierService.createSupplier(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, supplier, 'Supplier created successfully');
}

export async function update(req, res) {
  const supplier = await supplierService.updateSupplier(Number(req.params.id), req.body, req.user, getRequestMeta(req));
  return sendSuccess(res, supplier, 'Supplier updated successfully');
}

export async function remove(req, res) {
  const supplier = await supplierService.deactivateSupplier(Number(req.params.id), req.user, getRequestMeta(req));
  return sendSuccess(res, supplier, 'Supplier deactivated successfully');
}
