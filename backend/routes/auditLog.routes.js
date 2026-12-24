import { Router } from 'express';
import * as auditLogController from '../controllers/auditLog.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';

const router = Router();

router.use(authenticate, authorize(ROLES.OWNER));

router.get('/', asyncHandler(auditLogController.list));

export default router;
