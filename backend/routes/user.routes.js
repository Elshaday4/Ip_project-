import { Router } from 'express';
import * as userController from '../controllers/user.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { validateCreateUser, validateUpdateUser } from '../validators/user.validator.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER));

router.get('/', asyncHandler(userController.list));
router.get('/:id', asyncHandler(userController.getById));
router.post('/', validate(validateCreateUser), asyncHandler(userController.create));
router.put('/:id', validate(validateUpdateUser), asyncHandler(userController.update));
router.delete('/:id', asyncHandler(userController.remove));

export default router;
