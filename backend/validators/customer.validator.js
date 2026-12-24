import { body } from 'express-validator';

export const createCustomerValidator = [
  body('full_name').isString().trim().notEmpty().withMessage('Customer full_name is required'),
  body('phone').optional({ nullable: true }).isString().trim(),
  body('email').optional({ nullable: true, checkFalsy: true }).isEmail().withMessage('Invalid email address'),
  body('address').optional({ nullable: true }).isString().trim(),
  body('notes').optional({ nullable: true }).isString(),
];

export const updateCustomerValidator = [
  body('full_name').optional().isString().trim().notEmpty().withMessage('full_name cannot be empty'),
  body('phone').optional({ nullable: true }).isString().trim(),
  body('email').optional({ nullable: true, checkFalsy: true }).isEmail().withMessage('Invalid email address'),
  body('address').optional({ nullable: true }).isString().trim(),
  body('notes').optional({ nullable: true }).isString(),
  body('is_active').optional().isBoolean(),
];
