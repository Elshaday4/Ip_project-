import { Router } from 'express';
import * as productController from '../controllers/product.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors, validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { createProductValidator, updateProductValidator } from '../validators/product.validator.js';

const router = Router();

router.use(authenticate);
router.param('id', validateIdParam);

router.get('/', asyncHandler(productController.list));
router.get('/low-stock', asyncHandler(productController.lowStock));
router.get('/:id/availability', asyncHandler(productController.checkAvailability));
router.get('/:id', asyncHandler(productController.getById));
router.post(
  '/',
  authorize(ROLES.OWNER),
  createProductValidator,
  handleValidationErrors,
  asyncHandler(productController.create)
);
router.put(
  '/:id',
  authorize(ROLES.OWNER),
  updateProductValidator,
  handleValidationErrors,
  asyncHandler(productController.update)
);
router.patch('/:id/activate', authorize(ROLES.OWNER), asyncHandler(productController.activate));
router.delete('/:id', authorize(ROLES.OWNER), asyncHandler(productController.remove));

export default router;
