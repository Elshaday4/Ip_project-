import { Router } from 'express';
import * as productController from '../controllers/product.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { validateCreateCategory, validateUpdateCategory } from '../validators/product.validator.js';

const router = Router();

router.use(authenticate);

router.get('/', asyncHandler(productController.listCategories));
router.get('/:id', asyncHandler(productController.getCategoryById));
router.post(
  '/',
  authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER),
  validate(validateCreateCategory),
  asyncHandler(productController.createCategory)
);
router.put(
  '/:id',
  authorize(ROLES.OWNER, ROLES.SUPPLIER_MANAGER),
  validate(validateUpdateCategory),
  asyncHandler(productController.updateCategory)
);
router.delete(
  '/:id',
  authorize(ROLES.OWNER),
  asyncHandler(productController.deleteCategory)
);

export default router;
