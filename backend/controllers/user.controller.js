import * as userService from '../services/user.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { parsePagination } from '../utils/pagination.js';
import { sendCreated, sendPaginated, sendSuccess } from '../utils/response.js';

export async function list(req, res) {
  const pagination = parsePagination(req.query);
  const filters = {
    search: req.query.search,
    role: req.query.role,
    isActive: req.query.is_active,
  };
  const { rows, total } = await userService.listUsers(filters, pagination);
  return sendPaginated(res, rows, total, pagination.page, pagination.limit);
}

export async function getById(req, res) {
  const user = await userService.getUserById(Number(req.params.id));
  return sendSuccess(res, user);
}

export async function create(req, res) {
  const user = await userService.createUser(req.body, req.user, getRequestMeta(req));
  return sendCreated(res, user, 'User created successfully');
}

export async function update(req, res) {
  const user = await userService.updateUser(Number(req.params.id), req.body, req.user, getRequestMeta(req));
  return sendSuccess(res, user, 'User updated successfully');
}

export async function remove(req, res) {
  const user = await userService.deactivateUser(Number(req.params.id), req.user, getRequestMeta(req));
  return sendSuccess(res, user, 'User deactivated successfully');
}
