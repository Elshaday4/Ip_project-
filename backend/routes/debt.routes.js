import { Router } from 'express';
import * as debtController from '../controllers/debt.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors, validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { createDebtValidator, debtRepaymentValidator } from '../validators/debt.validator.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER, ROLES.CASHIER));
router.param('id', validateIdParam);

router.get('/', asyncHandler(debtController.list));
router.get('/borrow/:borrowId', asyncHandler(debtController.getByBorrowId));
router.get('/:id', asyncHandler(debtController.getById));
router.post('/', createDebtValidator, handleValidationErrors, asyncHandler(debtController.create));
router.post(
  '/:id/repayments',
  debtRepaymentValidator,
  handleValidationErrors,
  asyncHandler(debtController.addRepayment)
);

export default router;
