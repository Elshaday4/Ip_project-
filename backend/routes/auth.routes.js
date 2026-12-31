import { Router } from 'express';
import { body } from 'express-validator';
import * as authController from '../controllers/auth.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { ROLES } from '../config/constants.js';
import { handleValidationErrors } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { changePasswordValidator, loginValidator } from '../validators/auth.validator.js';

const router = Router();

// Public registration is intentionally disabled. Only OWNER creates staff accounts via /api/v1/users.
router.post('/login', authLimiter, loginValidator, handleValidationErrors, asyncHandler(authController.login));
router.post(
  '/forgot-password',
  authLimiter,
  [body('email').isEmail().withMessage('Valid registered email address is required').normalizeEmail()],
  handleValidationErrors,
  asyncHandler(authController.forgotPassword)
);
router.post(
  '/reset-password',
  authLimiter,
  [
    body('token').isString().trim().notEmpty().withMessage('Reset token is required'),
    body('new_password').isString().isLength({ min: 8 }).withMessage('new_password must be at least 8 characters'),
    body('confirm_password').isString().notEmpty().withMessage('confirm_password is required'),
  ],
  handleValidationErrors,
  asyncHandler(authController.resetPassword)
);
router.post('/logout', authenticate, asyncHandler(authController.logout));
router.get('/me', authenticate, asyncHandler(authController.me));
router.put(
  '/profile',
  authenticate,
  authorize(ROLES.OWNER),
  [
    body('full_name').optional().isString().trim().notEmpty().withMessage('Full name cannot be empty'),
    body('username')
      .optional()
      .isString()
      .trim()
      .isLength({ min: 3 })
      .withMessage('Username must be at least 3 characters'),
    body('email').optional({ nullable: true, checkFalsy: true }).isEmail().withMessage('Valid email is required'),
    body('phone').optional({ nullable: true }).isString().trim(),
  ],
  handleValidationErrors,
  asyncHandler(authController.updateProfile)
);
router.put(
  '/change-password',
  authenticate,
  changePasswordValidator,
  handleValidationErrors,
  asyncHandler(authController.changePassword)
);

export default router;
