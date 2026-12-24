import { body } from 'express-validator';

export const createProductValidator = [
  body('sku').isString().trim().notEmpty().withMessage('SKU is required'),
  body('barcode').optional({ nullable: true }).isString().trim(),
  body('name').isString().trim().notEmpty().withMessage('Product name is required'),
  body('category').optional().isString().trim().notEmpty().withMessage('Category cannot be empty'),
  body('unit').optional().isString().trim().notEmpty(),
  body('cost_price').isFloat({ min: 0 }).withMessage('cost_price must be a non-negative number'),
  body('selling_price').isFloat({ min: 0 }).withMessage('selling_price must be a non-negative number'),
  body('stock_quantity').optional().isFloat({ min: 0 }).withMessage('stock_quantity must be non-negative'),
  body('reorder_level').optional().isFloat({ min: 0 }).withMessage('reorder_level must be non-negative'),
  body('description').optional({ nullable: true }).isString(),
];

export const updateProductValidator = [
  body('sku').optional().isString().trim().notEmpty().withMessage('SKU cannot be empty'),
  body('barcode').optional({ nullable: true }).isString().trim(),
  body('name').optional().isString().trim().notEmpty().withMessage('Product name cannot be empty'),
  body('category').optional().isString().trim().notEmpty().withMessage('Category cannot be empty'),
  body('unit').optional().isString().trim().notEmpty(),
  body('cost_price').optional().isFloat({ min: 0 }).withMessage('cost_price must be non-negative'),
  body('selling_price').optional().isFloat({ min: 0 }).withMessage('selling_price must be non-negative'),
  body('reorder_level').optional().isFloat({ min: 0 }).withMessage('reorder_level must be non-negative'),
  body('description').optional({ nullable: true }).isString(),
  body('is_active').optional().isBoolean(),
];
