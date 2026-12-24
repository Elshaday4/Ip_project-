import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.js';
import { handleValidationErrors } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { changePasswordValidator, loginValidator } from '../validators/auth.validator.js';

const router = Router();

// Public registration is intentionally disabled. Only OWNER creates staff accounts via /api/v1/users.
router.post('/login', authLimiter, loginValidator, handleValidationErrors, asyncHandler(authController.login));
router.post('/logout', authenticate, asyncHandler(authController.logout));
router.get('/me', authenticate, asyncHandler(authController.me));
router.put(
  '/change-password',
  authenticate,
  changePasswordValidator,
  handleValidationErrors,
  asyncHandler(authController.changePassword)
);

export default router;
