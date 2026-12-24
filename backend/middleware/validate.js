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

export default handleValidationErrors;
