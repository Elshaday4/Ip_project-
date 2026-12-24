import { Router } from 'express';
import { body } from 'express-validator';
import * as deliveryController from '../controllers/delivery.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors, validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';

const router = Router();
router.use(authenticate);
router.param('id', validateIdParam);

router.get('/', asyncHandler(deliveryController.list));
router.get('/:id', asyncHandler(deliveryController.getById));
router.patch(
  '/:id/status',
  authorize(ROLES.SUPPLIER_MANAGER),
  [
    body('status').isIn(['PREPARING', 'READY_FOR_CUSTOMER', 'DELIVERED']).withMessage('Invalid status'),
    body('notes').optional({ nullable: true }).isString().trim(),
  ],
  handleValidationErrors,
  asyncHandler(deliveryController.updateStatus)
);

export default router;
