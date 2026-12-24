import { Router } from 'express';
import * as productController from '../controllers/product.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { validateCreateProduct, validateUpdateProduct } from '../validators/product.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', asyncHandler(productController.list));
router.get('/low-stock', asyncHandler(productController.lowStock));
router.get('/:id', asyncHandler(productController.getById));
router.post(
  '/',
  authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER),
  validate(validateCreateProduct),
  asyncHandler(productController.create)
);
router.put(
  '/:id',
  authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER),
  validate(validateUpdateProduct),
  asyncHandler(productController.update)
);
router.delete(
  '/:id',
  authorize(ROLES.OWNER),
  asyncHandler(productController.remove)
);

export default router;
