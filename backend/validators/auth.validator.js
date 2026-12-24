import { isNonEmptyString, isValidEmail, pushError } from './common.validator.js';

export function validateRegister(body) {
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
  return errors;
}

export function validateLogin(body) {
  const errors = [];
  if (!isNonEmptyString(body.username) && !isNonEmptyString(body.email)) {
    pushError(errors, 'username', 'Username or email is required');
  }
  if (!isNonEmptyString(body.password)) {
    pushError(errors, 'password', 'Password is required');
  }
  return errors;
}

export function validateChangePassword(body) {
  const errors = [];
  if (!isNonEmptyString(body.current_password)) {
    pushError(errors, 'current_password', 'Current password is required');
  }
  if (!isNonEmptyString(body.new_password) || body.new_password.length < 6) {
    pushError(errors, 'new_password', 'New password must be at least 6 characters');
  }
  if (body.current_password && body.new_password && body.current_password === body.new_password) {
    pushError(errors, 'new_password', 'New password must differ from current password');
  }
  return errors;
}
