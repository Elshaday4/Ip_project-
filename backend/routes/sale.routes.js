import { Router } from 'express';
import * as saleController from '../controllers/sale.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { validateCancelSale, validateCreateSale } from '../validators/sale.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', authorize(ROLES.OWNER, ROLES.CASHIER), asyncHandler(saleController.list));
router.get(
  '/receipt/:receiptNumber',
  authorize(ROLES.OWNER, ROLES.CASHIER),
  asyncHandler(saleController.getByReceipt)
);
router.get('/:id', authorize(ROLES.OWNER, ROLES.CASHIER), asyncHandler(saleController.getById));
router.post(
  '/',
  authorize(ROLES.OWNER, ROLES.CASHIER),
  validate(validateCreateSale),
  asyncHandler(saleController.create)
);
router.post(
  '/:id/cancel',
  authorize(ROLES.OWNER),
  validate(validateCancelSale),
  asyncHandler(saleController.cancel)
);

export default router;
