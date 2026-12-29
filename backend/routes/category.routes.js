import { Router } from 'express';
import { body } from 'express-validator';
import * as categoryService from '../services/category.service.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendCreated, sendSuccess } from '../utils/response.js';
import { ROLES } from '../config/constants.js';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const rows = await categoryService.listCategories(req.query.search);
    return sendSuccess(res, rows);
  })
);

router.post(
  '/',
  authorize(ROLES.OWNER),
  [body('name').isString().trim().notEmpty().withMessage('Category name is required')],
  handleValidationErrors,
  asyncHandler(async (req, res) => {
    const created = await categoryService.createCategory(req.body.name, req.user);
    return sendCreated(res, created, 'Category added');
  })
);

export default router;
