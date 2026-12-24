import { validationResult } from 'express-validator';
import { badRequest } from '../utils/AppError.js';

/**
 * express-validator result handler middleware.
 * Returns structured 400 validation errors when any rule fails.
 */
export function handleValidationErrors(req, _res, next) {
  const result = validationResult(req);
  if (!result.isEmpty()) {
    const details = result.array({ onlyFirstError: true }).map((err) => ({
      field: err.path || err.param || 'unknown',
      message: err.msg,
    }));
    return next(badRequest('Validation failed', details, 'VALIDATION_ERROR'));
  }
  return next();
}

/**
 * Validates that route parameter `id` is a positive integer.
 */
export function validateIdParam(_req, _res, next, value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0 || String(num) !== String(value).trim()) {
    return next(badRequest('Invalid ID parameter. Must be a positive integer.', null, 'INVALID_ID'));
  }
  return next();
}

export default handleValidationErrors;
