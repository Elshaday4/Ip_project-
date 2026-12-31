import * as authService from '../services/auth.service.js';
import { getRequestMeta } from '../middleware/audit.js';
import { sendSuccess } from '../utils/response.js';

export async function login(req, res) {
  const result = await authService.login(req.body, getRequestMeta(req));
  return sendSuccess(res, result, 'Login successful');
}

export async function logout(req, res) {
  const result = await authService.logout(req.user.id, getRequestMeta(req));
  return sendSuccess(res, result, 'Logged out successfully');
}

export async function me(req, res) {
  const user = await authService.getProfile(req.user.id);
  return sendSuccess(res, user, 'Current user profile retrieved');
}

export async function updateProfile(req, res) {
  const user = await authService.updateOwnProfile(req.user.id, req.body, getRequestMeta(req));
  return sendSuccess(res, user, 'Profile updated successfully');
}

export async function changePassword(req, res) {
  const result = await authService.changePassword(req.user.id, req.body, getRequestMeta(req));
  return sendSuccess(res, result, 'Password changed successfully. Please login again.');
}

export async function forgotPassword(req, res) {
  const result = await authService.requestPasswordReset(req.body, getRequestMeta(req));
  return sendSuccess(res, result, result.message);
}

export async function resetPassword(req, res) {
  const result = await authService.resetPasswordWithToken(req.body, getRequestMeta(req));
  return sendSuccess(res, result, result.message);
}
