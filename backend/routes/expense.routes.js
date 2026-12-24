import { Router } from 'express';
import * as expenseController from '../controllers/expense.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors, validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { createExpenseValidator, updateExpenseValidator } from '../validators/expense.validator.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER));
router.param('id', validateIdParam);

router.get('/', asyncHandler(expenseController.list));
router.get('/:id', asyncHandler(expenseController.getById));
router.post('/', createExpenseValidator, handleValidationErrors, asyncHandler(expenseController.create));
router.put('/:id', updateExpenseValidator, handleValidationErrors, asyncHandler(expenseController.update));

export default router;
