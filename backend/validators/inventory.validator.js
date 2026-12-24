import {
  isNonEmptyString,
  isNonNegativeNumber,
  isPositiveInt,
  isPositiveNumber,
  pushError,
} from './common.validator.js';

const ADJUST_TYPES = ['adjustment_in', 'adjustment_out', 'return', 'damage'];

export function validateRestock(body) {
  const errors = [];
  if (!isPositiveInt(body.product_id)) {
    pushError(errors, 'product_id', 'product_id must be a positive integer');
  }
  if (!isPositiveNumber(body.quantity)) {
    pushError(errors, 'quantity', 'quantity must be a positive number');
  }
  if (body.supplier_id !== undefined && body.supplier_id !== null && !isPositiveInt(body.supplier_id)) {
    pushError(errors, 'supplier_id', 'supplier_id must be a positive integer');
  }
  if (body.unit_cost !== undefined && body.unit_cost !== null && !isNonNegativeNumber(body.unit_cost)) {
    pushError(errors, 'unit_cost', 'unit_cost must be a non-negative number');
  }
  return errors;
}

export function validateAdjustInventory(body) {
  const errors = [];
  if (!isPositiveInt(body.product_id)) {
    pushError(errors, 'product_id', 'product_id must be a positive integer');
  }
  if (!ADJUST_TYPES.includes(body.movement_type)) {
    pushError(errors, 'movement_type', `movement_type must be one of: ${ADJUST_TYPES.join(', ')}`);
  }
  if (!isPositiveNumber(body.quantity)) {
    pushError(errors, 'quantity', 'quantity must be a positive number');
  }
  if (!isNonEmptyString(body.reason)) {
    pushError(errors, 'reason', 'Reason is required for inventory adjustments');
  }
  return errors;
}
