import { ALL_ROLES } from '../config/constants.js';
import { isNonEmptyString, isValidEmail, pushError } from './common.validator.js';

export function validateCreateUser(body) {
  const errors = [];
  if (!isNonEmptyString(body.full_name)) {
    pushError(errors, 'full_name', 'Full name is required');
  }
  if (!isNonEmptyString(body.username) || body.username.trim().length < 3) {
    pushError(errors, 'username', 'Username must be at least 3 characters');
  }
  if (!isValidEmail(body.email)) {
    pushError(errors, 'email', 'Invalid email address');
  }
  if (!isNonEmptyString(body.password) || body.password.length < 6) {
    pushError(errors, 'password', 'Password must be at least 6 characters');
  }
  if (body.role !== undefined && !ALL_ROLES.includes(body.role)) {
    pushError(errors, 'role', `Role must be one of: ${ALL_ROLES.join(', ')}`);
  }
  return errors;
}

export function validateUpdateUser(body) {
  const errors = [];
  if (body.full_name !== undefined && !isNonEmptyString(body.full_name)) {
    pushError(errors, 'full_name', 'Full name cannot be empty');
  }
  if (body.email !== undefined && !isValidEmail(body.email)) {
    pushError(errors, 'email', 'Invalid email address');
  }
  if (body.role !== undefined && !ALL_ROLES.includes(body.role)) {
    pushError(errors, 'role', `Role must be one of: ${ALL_ROLES.join(', ')}`);
  }
  if (body.password !== undefined && (!isNonEmptyString(body.password) || body.password.length < 6)) {
    pushError(errors, 'password', 'Password must be at least 6 characters');
  }
  return errors;
}
