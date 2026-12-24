import * as authService from '../services/auth.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { sendCreated, sendSuccess } from '../utils/response.js';

export async function register(req, res) {
  const result = await authService.registerBootstrapOwner(req.body, getRequestMeta(req));
  return sendCreated(res, result, 'Owner account registered successfully');
}

export async function login(req, res) {
  const result = await authService.login(req.body, getRequestMeta(req));
  return sendSuccess(res, result, 'Login successful');
}

export async function me(req, res) {
  const user = await authService.getProfile(req.user.id);
  return sendSuccess(res, user, 'Profile retrieved');
}

export async function changePassword(req, res) {
  const result = await authService.changePassword(req.user.id, req.body, getRequestMeta(req));
  return sendSuccess(res, result, 'Password changed successfully');
}
