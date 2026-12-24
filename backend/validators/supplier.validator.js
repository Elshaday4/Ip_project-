import { body } from 'express-validator';

export const createSupplierValidator = [
  body('name').isString().trim().notEmpty().withMessage('Supplier name is required'),
  body('contact_person').optional({ nullable: true }).isString().trim(),
  body('phone').optional({ nullable: true }).isString().trim(),
  body('email').optional({ nullable: true, checkFalsy: true }).isEmail().withMessage('Invalid email address'),
  body('address').optional({ nullable: true }).isString().trim(),
  body('notes').optional({ nullable: true }).isString(),
];

export const updateSupplierValidator = [
  body('name').optional().isString().trim().notEmpty().withMessage('Supplier name cannot be empty'),
  body('contact_person').optional({ nullable: true }).isString().trim(),
  body('phone').optional({ nullable: true }).isString().trim(),
  body('email').optional({ nullable: true, checkFalsy: true }).isEmail().withMessage('Invalid email address'),
  body('address').optional({ nullable: true }).isString().trim(),
  body('notes').optional({ nullable: true }).isString(),
  body('is_active').optional().isBoolean(),
];
