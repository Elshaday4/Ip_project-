import { body } from 'express-validator';
import { ROLES } from '../config/constants.js';

const STAFF_ROLES = [ROLES.CASHIER, ROLES.SUPPLIER_MANAGER];

export const createUserValidator = [
  body('full_name').isString().trim().notEmpty().withMessage('Full name is required'),
  body('username')
    .isString()
    .trim()
    .isLength({ min: 3, max: 60 })
    .withMessage('Username must be 3–60 characters')
    .matches(/[A-Za-z]/)
    .withMessage('Username must contain at least one letter'),
  body('email').optional({ nullable: true, checkFalsy: true }).isEmail().withMessage('Invalid email address'),
  body('phone').optional({ nullable: true }).isString().trim(),
  body('password').isString().isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('role')
    .isIn(STAFF_ROLES)
    .withMessage(`Role must be one of: ${STAFF_ROLES.join(', ')}`),
];

export const updateUserValidator = [
  body('full_name').optional().isString().trim().notEmpty().withMessage('Full name cannot be empty'),
  body('email').optional({ nullable: true, checkFalsy: true }).isEmail().withMessage('Invalid email address'),
  body('phone').optional({ nullable: true }).isString().trim(),
  body('role')
    .optional()
    .isIn(STAFF_ROLES)
    .withMessage(`Role must be one of: ${STAFF_ROLES.join(', ')}`),
  body('password').optional().isString().isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('is_active').optional().isBoolean().withMessage('is_active must be boolean'),
];
