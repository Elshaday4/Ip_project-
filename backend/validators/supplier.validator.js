import { isNonEmptyString, isValidEmail, pushError } from './common.validator.js';

export function validateCreateSupplier(body) {
  const errors = [];
  if (!isNonEmptyString(body.name)) {
    pushError(errors, 'name', 'Supplier name is required');
  }
  if (!isValidEmail(body.email)) {
    pushError(errors, 'email', 'Invalid email address');
  }
  return errors;
}

export function validateUpdateSupplier(body) {
  const errors = [];
  if (body.name !== undefined && !isNonEmptyString(body.name)) {
    pushError(errors, 'name', 'Supplier name cannot be empty');
  }
  if (body.email !== undefined && !isValidEmail(body.email)) {
    pushError(errors, 'email', 'Invalid email address');
  }
  return errors;
}
