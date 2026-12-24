import { Router } from 'express';
import * as expenseController from '../controllers/expense.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { validateCreateExpense, validateUpdateExpense } from '../validators/expense.validator.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER));

router.get('/', asyncHandler(expenseController.list));
router.get('/:id', asyncHandler(expenseController.getById));
router.post('/', validate(validateCreateExpense), asyncHandler(expenseController.create));
router.put('/:id', validate(validateUpdateExpense), asyncHandler(expenseController.update));
router.delete('/:id', asyncHandler(expenseController.remove));

export default router;
