import { Router } from 'express';
import * as productRequestController from '../controllers/productRequest.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors, validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import {
  createProductRequestValidator,
  updateProductRequestValidator,
} from '../validators/productRequest.validator.js';

const router = Router();

router.use(authenticate);
router.param('id', validateIdParam);

router.get('/', asyncHandler(productRequestController.list));
router.get('/:id', asyncHandler(productRequestController.getById));
router.post(
  '/',
  authorize(ROLES.CASHIER, ROLES.SUPPLIER_MANAGER, ROLES.OWNER),
  createProductRequestValidator,
  handleValidationErrors,
  asyncHandler(productRequestController.create)
);
router.patch(
  '/:id/status',
  authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER),
  updateProductRequestValidator,
  handleValidationErrors,
  asyncHandler(productRequestController.updateStatus)
);

export default router;
