import {
  isNonEmptyString,
  isNonNegativeNumber,
  isValidEmail,
  pushError,
} from './common.validator.js';

export function validateCreateCustomer(body) {
  const errors = [];
  if (!isNonEmptyString(body.full_name)) {
    pushError(errors, 'full_name', 'Customer full_name is required');
  }
  if (!isValidEmail(body.email)) {
    pushError(errors, 'email', 'Invalid email address');
  }
  if (body.credit_limit !== undefined && !isNonNegativeNumber(body.credit_limit)) {
    pushError(errors, 'credit_limit', 'credit_limit must be a non-negative number');
  }
  return errors;
}

export function validateUpdateCustomer(body) {
  const errors = [];
  if (body.full_name !== undefined && !isNonEmptyString(body.full_name)) {
    pushError(errors, 'full_name', 'Customer full_name cannot be empty');
  }
  if (body.email !== undefined && !isValidEmail(body.email)) {
    pushError(errors, 'email', 'Invalid email address');
  }
  if (body.credit_limit !== undefined && !isNonNegativeNumber(body.credit_limit)) {
    pushError(errors, 'credit_limit', 'credit_limit must be a non-negative number');
  }
  return errors;
}
