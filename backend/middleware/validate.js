import { badRequest } from '../utils/AppError.js';

/**
 * Middleware wrapper around a validator function returning an array of error objects.
 * Each validator receives `req.body` (or `req[source]`) and returns `[{ field, message }]`.
 */
export function validate(validatorFn, source = 'body') {
  return (req, _res, next) => {
    const errors = validatorFn(req[source] || {}, req);
    if (Array.isArray(errors) && errors.length > 0) {
      return next(badRequest('Validation failed', errors, 'VALIDATION_ERROR'));
    }
    return next();
  };
}

export default validate;
