import { body } from 'express-validator';
import { ALLOCATION_METHODS, PAYMENT_MODES } from '../config/constants.js';

export const createSaleValidator = [
  body('items').isArray({ min: 1 }).withMessage('At least one sale item is required'),
  body('items.*.product_id').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Each item must have a valid product_id'),
  body('items.*.variant_id').optional({ nullable: true }).isInt({ min: 1 }).withMessage('Each item must have a valid variant_id'),
  body('items.*.barcode').optional({ nullable: true }).isString().trim(),
  body('items.*.quantity').isFloat({ gt: 0 }).withMessage('Each item quantity must be greater than zero'),
  body('payment_mode')
    .isIn(PAYMENT_MODES)
    .withMessage(`payment_mode must be one of: ${PAYMENT_MODES.join(', ')}`),
  body('customer_id').optional({ nullable: true }).isInt({ min: 1 }),
  body('customer_name').optional({ nullable: true }).isString().trim(),
  body('borrow_id').optional({ nullable: true }).isString().trim(),
  body('buyer_name').optional({ nullable: true }).isString().trim(),
  body('buyer_phone').optional({ nullable: true }).isString().trim(),
  body('buyer_address').optional({ nullable: true }).isString().trim(),
  body('buyer_fan')
    .optional({ nullable: true, checkFalsy: true })
    .isString()
    .trim()
    .matches(/^\d{16}$/)
    .withMessage('FAN (National ID) must be exactly 16 digits'),
  body('reference_code').optional({ nullable: true }).isString().trim(),
  body('due_date').optional({ nullable: true, checkFalsy: true }).isISO8601().withMessage('due_date must be YYYY-MM-DD'),
  body('notes').optional({ nullable: true }).isString().trim(),
  body('allocations')
    .optional()
    .isArray({ min: 1 })
    .withMessage('allocations must be a non-empty array when provided'),
  body('allocations.*.method')
    .if(body('allocations').exists())
    .isIn(ALLOCATION_METHODS)
    .withMessage(`Allocation method must be one of: ${ALLOCATION_METHODS.join(', ')}`),
  body('allocations.*.amount')
    .if(body('allocations').exists())
    .isFloat({ gt: 0 })
    .withMessage('Each allocation amount must be greater than zero'),
  body('allocations.*.customer_id')
    .optional({ nullable: true })
    .isInt({ min: 1 })
    .withMessage('Allocation customer_id must be a positive integer'),
  body('allocations.*.borrow_id')
    .optional({ nullable: true })
    .isString()
    .trim(),
  body('allocations.*.due_date')
    .optional({ nullable: true, checkFalsy: true })
    .isISO8601()
    .withMessage('Allocation due_date must be YYYY-MM-DD'),
  body('allocations.*.reference_code').optional({ nullable: true }).isString().trim(),
  body('allocations.*.notes').optional({ nullable: true }).isString().trim(),
];

export const cancelSaleValidator = [
  body('reason').isString().trim().notEmpty().withMessage('Cancellation reason is required'),
];
