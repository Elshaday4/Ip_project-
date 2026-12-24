import * as customerService from '../services/customer.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    search: req.query.search,
    hasDebt: req.query.has_debt,
    isActive: req.query.is_active,
  };
  const { rows, total } = await customerService.listCustomers(filters, pagination);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getById(req, res) {
  const customer = await customerService.getCustomerById(Number(req.params.id));
  return sendSuccess(res, customer);
}

export async function create(req, res) {
  const customer = await customerService.createCustomer(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, customer, 'Customer created successfully');
}

export async function update(req, res) {
  const customer = await customerService.updateCustomer(Number(req.params.id), req.body, req.user, getRequestMeta(req));
  return sendSuccess(res, customer, 'Customer updated successfully');
}

export async function remove(req, res) {
  const customer = await customerService.deactivateCustomer(Number(req.params.id), req.user, getRequestMeta(req));
  return sendSuccess(res, customer, 'Customer deactivated successfully');
}
