import { body } from 'express-validator';
import { MANUAL_EXPENSE_CATEGORIES, REPAYMENT_METHODS } from '../config/constants.js';

export const createExpenseValidator = [
  body('category')
    .isIn(MANUAL_EXPENSE_CATEGORIES)
    .withMessage(`category must be one of: ${MANUAL_EXPENSE_CATEGORIES.join(', ')} (Transport and Loading are managed inside Buy Requests)`),
  body('title').isString().trim().notEmpty().withMessage('Expense title is required'),
  body('amount').isFloat({ gt: 0 }).withMessage('amount must be greater than zero'),
  body('payment_method')
    .optional()
    .isIn(REPAYMENT_METHODS)
    .withMessage(`payment_method must be one of: ${REPAYMENT_METHODS.join(', ')}`),
  body('expense_date').optional({ nullable: true, checkFalsy: true }).isISO8601().withMessage('expense_date must be YYYY-MM-DD'),
  body('reference_code').optional({ nullable: true }).isString().trim(),
  body('notes').optional({ nullable: true }).isString().trim(),
];

export const updateExpenseValidator = [
  body('category')
    .optional()
    .isIn(MANUAL_EXPENSE_CATEGORIES)
    .withMessage(`category must be one of: ${MANUAL_EXPENSE_CATEGORIES.join(', ')} (Transport and Loading are managed inside Buy Requests)`),
  body('title').optional().isString().trim().notEmpty().withMessage('title cannot be empty'),
  body('amount').optional().isFloat({ gt: 0 }).withMessage('amount must be greater than zero'),
  body('payment_method')
    .optional()
    .isIn(REPAYMENT_METHODS)
    .withMessage(`payment_method must be one of: ${REPAYMENT_METHODS.join(', ')}`),
  body('expense_date').optional({ nullable: true, checkFalsy: true }).isISO8601().withMessage('expense_date must be YYYY-MM-DD'),
  body('reference_code').optional({ nullable: true }).isString().trim(),
  body('notes').optional({ nullable: true }).isString().trim(),
];
