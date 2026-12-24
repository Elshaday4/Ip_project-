import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  validateChangePassword,
  validateLogin,
  validateRegister,
} from '../validators/auth.validator.js';

const router = Router();

router.post('/register', authLimiter, validate(validateRegister), asyncHandler(authController.register));
router.post('/login', authLimiter, validate(validateLogin), asyncHandler(authController.login));
router.get('/me', authenticate, asyncHandler(authController.me));
router.put(
  '/change-password',
  authenticate,
  validate(validateChangePassword),
  asyncHandler(authController.changePassword)
);

export default router;
