import { query } from 'express-validator';

export const dateRangeValidator = [
  query('startDate').optional({ checkFalsy: true }).isISO8601().withMessage('startDate must be YYYY-MM-DD'),
  query('endDate').optional({ checkFalsy: true }).isISO8601().withMessage('endDate must be YYYY-MM-DD'),
];
