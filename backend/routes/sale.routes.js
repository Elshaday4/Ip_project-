import { Router } from 'express';
import * as saleController from '../controllers/sale.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors, validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { cancelSaleValidator, createSaleValidator } from '../validators/sale.validator.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER, ROLES.CASHIER));
router.param('id', validateIdParam);

router.get('/', asyncHandler(saleController.list));
router.get('/items', asyncHandler(saleController.listItems));
router.get('/receipt/:receiptNumber', asyncHandler(saleController.getByReceipt));
router.get('/:id', asyncHandler(saleController.getById));
router.post('/', createSaleValidator, handleValidationErrors, asyncHandler(saleController.create));
// Owner CANNOT cancel sales — only Cashiers can cancel their own sales or partial/full items
router.post('/:id/cancel', authorize(ROLES.CASHIER), cancelSaleValidator, handleValidationErrors, asyncHandler(saleController.cancel));
router.post('/:id/items/:itemId/cancel', authorize(ROLES.CASHIER), cancelSaleValidator, handleValidationErrors, asyncHandler(saleController.cancelItem));

export default router;
