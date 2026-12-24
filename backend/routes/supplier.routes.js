import { Router } from 'express';
import * as supplierController from '../controllers/supplier.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { validateCreateSupplier, validateUpdateSupplier } from '../validators/supplier.validator.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER));

router.get('/', asyncHandler(supplierController.list));
router.get('/:id', asyncHandler(supplierController.getById));
router.post('/', validate(validateCreateSupplier), asyncHandler(supplierController.create));
router.put('/:id', validate(validateUpdateSupplier), asyncHandler(supplierController.update));
router.delete('/:id', authorize(ROLES.OWNER), asyncHandler(supplierController.remove));

export default router;
