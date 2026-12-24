import { isValidDateString, pushError } from './common.validator.js';

export function validateDateRange(query) {
  const errors = [];
  if (query.startDate !== undefined && !isValidDateString(query.startDate)) {
    pushError(errors, 'startDate', 'startDate must be YYYY-MM-DD');
  }
  if (query.endDate !== undefined && !isValidDateString(query.endDate)) {
    pushError(errors, 'endDate', 'endDate must be YYYY-MM-DD');
  }
  if (query.startDate && query.endDate && query.startDate > query.endDate) {
    pushError(errors, 'endDate', 'endDate must be on or after startDate');
  }
  return errors;
}
