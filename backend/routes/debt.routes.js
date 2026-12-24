import { Router } from 'express';
import * as debtController from '../controllers/debt.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { validateCreateDebt, validateDebtPayment } from '../validators/debt.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', authorize(ROLES.OWNER, ROLES.CASHIER), asyncHandler(debtController.list));
router.get('/:id', authorize(ROLES.OWNER, ROLES.CASHIER), asyncHandler(debtController.getById));
router.post(
  '/',
  authorize(ROLES.OWNER, ROLES.CASHIER),
  validate(validateCreateDebt),
  asyncHandler(debtController.create)
);
router.post(
  '/:id/payments',
  authorize(ROLES.OWNER, ROLES.CASHIER),
  validate(validateDebtPayment),
  asyncHandler(debtController.addPayment)
);
router.post('/:id/cancel', authorize(ROLES.OWNER), asyncHandler(debtController.cancel));

export default router;
