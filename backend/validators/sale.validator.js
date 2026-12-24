import { PAYMENT_METHODS } from '../config/constants.js';
import {
  isNonEmptyString,
  isNonNegativeNumber,
  isPositiveInt,
  isPositiveNumber,
  isValidDateString,
  pushError,
} from './common.validator.js';

export function validateCreateSale(body) {
  const errors = [];

  if (body.customer_id !== undefined && body.customer_id !== null && !isPositiveInt(body.customer_id)) {
    pushError(errors, 'customer_id', 'customer_id must be a positive integer');
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    pushError(errors, 'items', 'At least one sale item is required');
  } else {
    body.items.forEach((item, index) => {
      if (!isPositiveInt(item?.product_id)) {
        pushError(errors, `items[${index}].product_id`, 'product_id must be a positive integer');
      }
      if (!isPositiveNumber(item?.quantity)) {
        pushError(errors, `items[${index}].quantity`, 'quantity must be greater than zero');
      }
      if (item?.unit_price !== undefined && !isNonNegativeNumber(item.unit_price)) {
        pushError(errors, `items[${index}].unit_price`, 'unit_price must be non-negative');
      }
      if (item?.discount_amount !== undefined && !isNonNegativeNumber(item.discount_amount)) {
        pushError(errors, `items[${index}].discount_amount`, 'discount_amount must be non-negative');
      }
    });
  }

  if (body.discount_amount !== undefined && !isNonNegativeNumber(body.discount_amount)) {
    pushError(errors, 'discount_amount', 'discount_amount must be non-negative');
  }
  if (body.tax_amount !== undefined && !isNonNegativeNumber(body.tax_amount)) {
    pushError(errors, 'tax_amount', 'tax_amount must be non-negative');
  }

  if (body.payments !== undefined) {
    if (!Array.isArray(body.payments) || body.payments.length === 0) {
      pushError(errors, 'payments', 'payments must be a non-empty array when provided');
    } else {
      body.payments.forEach((payment, index) => {
        if (!PAYMENT_METHODS.includes(payment?.payment_method)) {
          pushError(
            errors,
            `payments[${index}].payment_method`,
            `payment_method must be one of: ${PAYMENT_METHODS.join(', ')}`
          );
        }
        if (!isPositiveNumber(payment?.amount)) {
          pushError(errors, `payments[${index}].amount`, 'amount must be greater than zero');
        }
      });
    }
  }

  if (body.debt_due_date !== undefined && !isValidDateString(body.debt_due_date)) {
    pushError(errors, 'debt_due_date', 'debt_due_date must be YYYY-MM-DD');
  }

  return errors;
}

export function validateCancelSale(body) {
  const errors = [];
  if (!isNonEmptyString(body.reason)) {
    pushError(errors, 'reason', 'Cancellation reason is required');
  }
  return errors;
}
