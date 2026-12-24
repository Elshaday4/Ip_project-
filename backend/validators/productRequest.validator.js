import { body } from 'express-validator';
import { PRODUCT_REQUEST_STATUSES } from '../config/constants.js';

export const createProductRequestValidator = [
  body('product_name').isString().trim().notEmpty().withMessage('product_name is required'),
  body('category').optional({ nullable: true }).isString().trim(),
  body('requested_quantity').optional().isFloat({ gt: 0 }).withMessage('requested_quantity must be greater than zero'),
  body('unit').optional().isString().trim().notEmpty(),
  body('notes').optional({ nullable: true }).isString().trim(),
];

export const updateProductRequestValidator = [
  body('status')
    .isIn(PRODUCT_REQUEST_STATUSES)
    .withMessage(`status must be one of: ${PRODUCT_REQUEST_STATUSES.join(', ')}`),
  body('handler_notes').optional({ nullable: true }).isString().trim(),
];
