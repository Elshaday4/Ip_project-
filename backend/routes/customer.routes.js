import { Router } from 'express';
import * as customerController from '../controllers/customer.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { validateCreateCustomer, validateUpdateCustomer } from '../validators/customer.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', authorize(ROLES.OWNER, ROLES.CASHIER), asyncHandler(customerController.list));
router.get('/:id', authorize(ROLES.OWNER, ROLES.CASHIER), asyncHandler(customerController.getById));
router.post(
  '/',
  authorize(ROLES.OWNER, ROLES.CASHIER),
  validate(validateCreateCustomer),
  asyncHandler(customerController.create)
);
router.put(
  '/:id',
  authorize(ROLES.OWNER, ROLES.CASHIER),
  validate(validateUpdateCustomer),
  asyncHandler(customerController.update)
);
router.delete('/:id', authorize(ROLES.OWNER), asyncHandler(customerController.remove));

export default router;
