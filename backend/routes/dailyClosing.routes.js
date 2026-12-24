import { Router } from 'express';
import * as dailyClosingController from '../controllers/dailyClosing.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { validateIdParam } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ROLES } from '../config/constants.js';

const router = Router();
router.use(authenticate);
router.param('id', validateIdParam);

router.get('/preview', authorize(ROLES.CASHIER, ROLES.SUPPLIER_MANAGER), asyncHandler(dailyClosingController.preview));
router.post('/submit', authorize(ROLES.CASHIER, ROLES.SUPPLIER_MANAGER), asyncHandler(dailyClosingController.submit));
router.get('/', asyncHandler(dailyClosingController.list));
router.get('/:id/download', asyncHandler(dailyClosingController.downloadCsv));
router.get('/:id', asyncHandler(dailyClosingController.getById));

export default router;
