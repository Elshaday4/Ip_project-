import { body } from 'express-validator';

export const productInValidator = [
  body('product_id').isInt({ min: 1 }).withMessage('product_id must be a positive integer'),
  body('variant_id').optional({ nullable: true }).isInt({ min: 1 }).withMessage('variant_id must be a positive integer'),
  body('quantity').isFloat({ gt: 0 }).withMessage('quantity must be greater than zero'),
  body('purchase_cost').isFloat({ min: 0 }).withMessage('purchase_cost must be non-negative'),
  body('supplier_id').optional({ nullable: true }).isInt({ min: 1 }).withMessage('supplier_id must be a positive integer'),
  body('transport_expense').optional().isFloat({ min: 0 }).withMessage('transport_expense must be non-negative'),
  body('loading_expense').optional().isFloat({ min: 0 }).withMessage('loading_expense must be non-negative'),
  body('other_expense').optional().isFloat({ min: 0 }).withMessage('other_expense must be non-negative'),
  body('movement_date').optional({ nullable: true, checkFalsy: true }).isISO8601().withMessage('movement_date must be YYYY-MM-DD'),
  body('reason').optional({ nullable: true }).isString().trim(),
];

export const productOutValidator = [
  body('product_id').isInt({ min: 1 }).withMessage('product_id must be a positive integer'),
  body('variant_id').optional({ nullable: true }).isInt({ min: 1 }).withMessage('variant_id must be a positive integer'),
  body('quantity').isFloat({ gt: 0 }).withMessage('quantity must be greater than zero'),
  body('reason').isString().trim().notEmpty().withMessage('reason is required for Product OUT'),
  body('damage_or_expiry_details').optional({ nullable: true }).isString().trim(),
  body('movement_date').optional({ nullable: true, checkFalsy: true }).isISO8601().withMessage('movement_date must be YYYY-MM-DD'),
];
