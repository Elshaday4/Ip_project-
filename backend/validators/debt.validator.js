import { NON_BORROW_PAYMENT_METHODS } from '../config/constants.js';
import {
  isPositiveInt,
  isPositiveNumber,
  isValidDateString,
  pushError,
} from './common.validator.js';

export function validateCreateDebt(body) {
  const errors = [];
  if (!isPositiveInt(body.customer_id)) {
    pushError(errors, 'customer_id', 'customer_id must be a positive integer');
  }
  if (!isPositiveNumber(body.principal_amount)) {
    pushError(errors, 'principal_amount', 'principal_amount must be greater than zero');
  }
  if (body.due_date !== undefined && !isValidDateString(body.due_date)) {
    pushError(errors, 'due_date', 'due_date must be YYYY-MM-DD');
  }
  return errors;
}

export function validateDebtPayment(body) {
  const errors = [];
  if (!isPositiveNumber(body.amount)) {
    pushError(errors, 'amount', 'amount must be greater than zero');
  }
  if (!NON_BORROW_PAYMENT_METHODS.includes(body.payment_method)) {
    pushError(
      errors,
      'payment_method',
      `payment_method must be one of: ${NON_BORROW_PAYMENT_METHODS.join(', ')}`
    );
  }
  return errors;
}
