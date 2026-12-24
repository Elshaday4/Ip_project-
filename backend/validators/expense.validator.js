import { EXPENSE_CATEGORIES, NON_BORROW_PAYMENT_METHODS } from '../config/constants.js';
import {
  isNonEmptyString,
  isPositiveNumber,
  isValidDateString,
  pushError,
} from './common.validator.js';

export function validateCreateExpense(body) {
  const errors = [];
  if (!EXPENSE_CATEGORIES.includes(body.category)) {
    pushError(errors, 'category', `category must be one of: ${EXPENSE_CATEGORIES.join(', ')}`);
  }
  if (!isNonEmptyString(body.title)) {
    pushError(errors, 'title', 'Expense title is required');
  }
  if (!isPositiveNumber(body.amount)) {
    pushError(errors, 'amount', 'amount must be greater than zero');
  }
  if (body.payment_method !== undefined && !NON_BORROW_PAYMENT_METHODS.includes(body.payment_method)) {
    pushError(
      errors,
      'payment_method',
      `payment_method must be one of: ${NON_BORROW_PAYMENT_METHODS.join(', ')}`
    );
  }
  if (body.expense_date !== undefined && !isValidDateString(body.expense_date)) {
    pushError(errors, 'expense_date', 'expense_date must be YYYY-MM-DD');
  }
  return errors;
}

export function validateUpdateExpense(body) {
  const errors = [];
  if (body.category !== undefined && !EXPENSE_CATEGORIES.includes(body.category)) {
    pushError(errors, 'category', `category must be one of: ${EXPENSE_CATEGORIES.join(', ')}`);
  }
  if (body.title !== undefined && !isNonEmptyString(body.title)) {
    pushError(errors, 'title', 'Expense title cannot be empty');
  }
  if (body.amount !== undefined && !isPositiveNumber(body.amount)) {
    pushError(errors, 'amount', 'amount must be greater than zero');
  }
  if (body.payment_method !== undefined && !NON_BORROW_PAYMENT_METHODS.includes(body.payment_method)) {
    pushError(
      errors,
      'payment_method',
      `payment_method must be one of: ${NON_BORROW_PAYMENT_METHODS.join(', ')}`
    );
  }
  if (body.expense_date !== undefined && !isValidDateString(body.expense_date)) {
    pushError(errors, 'expense_date', 'expense_date must be YYYY-MM-DD');
  }
  return errors;
}
