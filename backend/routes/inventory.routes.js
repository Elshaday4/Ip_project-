import { Router } from 'express';
import * as inventoryController from '../controllers/inventory.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { productInValidator, productOutValidator } from '../validators/inventory.validator.js';

const router = Router();

router.get('/movements', authenticate, authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER), asyncHandler(inventoryController.movements));
router.get('/low-stock', authenticate, authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER), asyncHandler(inventoryController.lowStock));
router.post('/low-stock/notify', authenticate, authorize(ROLES.SUPPLIER_MANAGER, ROLES.OWNER), asyncHandler(inventoryController.notifyLowStock));
// Owner does NOT have permission to record Product IN directly — Supplier Manager confirms stock in.
router.post('/in', authenticate, authorize(ROLES.SUPPLIER_MANAGER), productInValidator, handleValidationErrors, asyncHandler(inventoryController.productIn));
router.post('/out', authenticate, authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER), productOutValidator, handleValidationErrors, asyncHandler(inventoryController.productOut));

export default router;
