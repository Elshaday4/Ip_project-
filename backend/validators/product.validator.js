import {
  isNonEmptyString,
  isNonNegativeNumber,
  isPositiveInt,
  pushError,
} from './common.validator.js';

export function validateCreateCategory(body) {
  const errors = [];
  if (!isNonEmptyString(body.name)) {
    pushError(errors, 'name', 'Category name is required');
  }
  return errors;
}

export function validateUpdateCategory(body) {
  const errors = [];
  if (body.name !== undefined && !isNonEmptyString(body.name)) {
    pushError(errors, 'name', 'Category name cannot be empty');
  }
  return errors;
}

export function validateCreateProduct(body) {
  const errors = [];
  if (!isNonEmptyString(body.sku)) {
    pushError(errors, 'sku', 'SKU is required');
  }
  if (!isNonEmptyString(body.name)) {
    pushError(errors, 'name', 'Product name is required');
  }
  if (body.category_id !== undefined && body.category_id !== null && !isPositiveInt(body.category_id)) {
    pushError(errors, 'category_id', 'category_id must be a positive integer');
  }
  if (body.supplier_id !== undefined && body.supplier_id !== null && !isPositiveInt(body.supplier_id)) {
    pushError(errors, 'supplier_id', 'supplier_id must be a positive integer');
  }
  if (!isNonNegativeNumber(body.cost_price)) {
    pushError(errors, 'cost_price', 'cost_price must be a non-negative number');
  }
  if (!isNonNegativeNumber(body.selling_price)) {
    pushError(errors, 'selling_price', 'selling_price must be a non-negative number');
  }
  if (body.stock_quantity !== undefined && !isNonNegativeNumber(body.stock_quantity)) {
    pushError(errors, 'stock_quantity', 'stock_quantity must be a non-negative number');
  }
  if (body.reorder_level !== undefined && !isNonNegativeNumber(body.reorder_level)) {
    pushError(errors, 'reorder_level', 'reorder_level must be a non-negative number');
  }
  return errors;
}

export function validateUpdateProduct(body) {
  const errors = [];
  if (body.sku !== undefined && !isNonEmptyString(body.sku)) {
    pushError(errors, 'sku', 'SKU cannot be empty');
  }
  if (body.name !== undefined && !isNonEmptyString(body.name)) {
    pushError(errors, 'name', 'Product name cannot be empty');
  }
  if (body.category_id !== undefined && body.category_id !== null && !isPositiveInt(body.category_id)) {
    pushError(errors, 'category_id', 'category_id must be a positive integer');
  }
  if (body.supplier_id !== undefined && body.supplier_id !== null && !isPositiveInt(body.supplier_id)) {
    pushError(errors, 'supplier_id', 'supplier_id must be a positive integer');
  }
  if (body.cost_price !== undefined && !isNonNegativeNumber(body.cost_price)) {
    pushError(errors, 'cost_price', 'cost_price must be a non-negative number');
  }
  if (body.selling_price !== undefined && !isNonNegativeNumber(body.selling_price)) {
    pushError(errors, 'selling_price', 'selling_price must be a non-negative number');
  }
  if (body.reorder_level !== undefined && !isNonNegativeNumber(body.reorder_level)) {
    pushError(errors, 'reorder_level', 'reorder_level must be a non-negative number');
  }
  return errors;
}
