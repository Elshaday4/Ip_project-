import { Router } from 'express';
import * as userController from '../controllers/user.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { handleValidationErrors, validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';
import { createUserValidator, updateUserValidator } from '../validators/user.validator.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER));
router.param('id', validateIdParam);

router.get('/', asyncHandler(userController.list));
router.get('/:id', asyncHandler(userController.getById));
router.post('/', createUserValidator, handleValidationErrors, asyncHandler(userController.create));
router.put('/:id', updateUserValidator, handleValidationErrors, asyncHandler(userController.update));
router.delete('/:id', asyncHandler(userController.remove));

export default router;
