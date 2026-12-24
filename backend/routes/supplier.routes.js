import { Router } from 'express';
import * as supplierController from '../controllers/supplier.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors, validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { createSupplierValidator, updateSupplierValidator } from '../validators/supplier.validator.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER));
router.param('id', validateIdParam);

router.get('/', asyncHandler(supplierController.list));
router.get('/:id', asyncHandler(supplierController.getById));
router.post('/', createSupplierValidator, handleValidationErrors, asyncHandler(supplierController.create));
router.put('/:id', updateSupplierValidator, handleValidationErrors, asyncHandler(supplierController.update));

export default router;
