import { Router } from 'express';
import * as reportController from '../controllers/report.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { dateRangeValidator } from '../validators/report.validator.js';

const router = Router();

router.use(authenticate);

router.get('/inventory', authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER), asyncHandler(reportController.inventory));

router.use(authorize(ROLES.OWNER));
router.get('/dashboard', asyncHandler(reportController.dashboard));
router.get('/financial', dateRangeValidator, handleValidationErrors, asyncHandler(reportController.financial));
router.get('/sales', dateRangeValidator, handleValidationErrors, asyncHandler(reportController.sales));

export default router;
