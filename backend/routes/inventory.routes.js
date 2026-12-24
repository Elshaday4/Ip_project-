import { Router } from 'express';
import * as inventoryController from '../controllers/inventory.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { validateAdjustInventory, validateRestock } from '../validators/inventory.validator.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER));

router.get('/movements', asyncHandler(inventoryController.movements));
router.get('/low-stock', asyncHandler(inventoryController.lowStock));
router.post('/restock', validate(validateRestock), asyncHandler(inventoryController.restock));
router.post('/adjust', validate(validateAdjustInventory), asyncHandler(inventoryController.adjust));

export default router;
