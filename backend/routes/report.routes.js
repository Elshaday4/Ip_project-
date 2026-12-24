import { Router } from 'express';
import * as reportController from '../controllers/report.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { validateDateRange } from '../validators/report.validator.js';

const router = Router();

router.use(authenticate);

router.get(
  '/inventory',
  authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER),
  asyncHandler(reportController.inventory)
);

router.use(authorize(ROLES.OWNER));

router.get('/dashboard', validate(validateDateRange, 'query'), asyncHandler(reportController.dashboard));
router.get('/sales', validate(validateDateRange, 'query'), asyncHandler(reportController.sales));
router.get('/profit-loss', validate(validateDateRange, 'query'), asyncHandler(reportController.profitLoss));
router.get('/expenses', validate(validateDateRange, 'query'), asyncHandler(reportController.expenses));
router.get('/debts', asyncHandler(reportController.debts));

export default router;
