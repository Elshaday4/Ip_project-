import { Router } from 'express';
import * as customerController from '../controllers/customer.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors, validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { createCustomerValidator, updateCustomerValidator } from '../validators/customer.validator.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER, ROLES.CASHIER));
router.param('id', validateIdParam);

router.get('/', asyncHandler(customerController.list));
router.get('/:id', asyncHandler(customerController.getById));
router.post('/', createCustomerValidator, handleValidationErrors, asyncHandler(customerController.create));
router.put('/:id', updateCustomerValidator, handleValidationErrors, asyncHandler(customerController.update));

export default router;
