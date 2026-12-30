import { Router } from 'express';
import { body } from 'express-validator';
import * as creditPurchaseController from '../controllers/creditPurchase.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER, ROLES.CASHIER));

router.get('/', asyncHandler(creditPurchaseController.list));
router.get('/fan/:fan', asyncHandler(creditPurchaseController.lookupByFan));

router.post(
  '/',
  authorize(ROLES.CASHIER),
  [
    body('buyer_name').isString().trim().notEmpty().withMessage('Buyer name is required'),
    body('buyer_fan')
      .isString()
      .trim()
      .matches(/^\d{16}$/)
      .withMessage('Buyer FAN (National ID) must be exactly 16 digits'),
    body('product_name').isString().trim().notEmpty().withMessage('Item name is required'),
    body('quantity').isFloat({ gt: 0 }).withMessage('Quantity must be greater than zero'),
    body('unit_price').isFloat({ gt: 0 }).withMessage('Price must be greater than zero'),
    body('notes').optional({ nullable: true }).isString().trim(),
  ],
  handleValidationErrors,
  asyncHandler(creditPurchaseController.create)
);

export default router;
