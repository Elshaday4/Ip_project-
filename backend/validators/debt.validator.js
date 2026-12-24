import { body } from 'express-validator';
import { REPAYMENT_METHODS } from '../config/constants.js';

export const createDebtValidator = [
  body('customer_id').isInt({ min: 1 }).withMessage('customer_id must be a positive integer'),
  body('principal_amount').isFloat({ gt: 0 }).withMessage('principal_amount must be greater than zero'),
  body('due_date').optional({ nullable: true, checkFalsy: true }).isISO8601().withMessage('due_date must be YYYY-MM-DD'),
  body('notes').optional({ nullable: true }).isString().trim(),
];

export const debtRepaymentValidator = [
  body('amount').isFloat({ gt: 0 }).withMessage('Repayment amount must be greater than zero'),
  body('method')
    .isIn(REPAYMENT_METHODS)
    .withMessage(`method must be one of: ${REPAYMENT_METHODS.join(', ')}`),
  body('reference_code').optional({ nullable: true }).isString().trim(),
  body('notes').optional({ nullable: true }).isString().trim(),
];
